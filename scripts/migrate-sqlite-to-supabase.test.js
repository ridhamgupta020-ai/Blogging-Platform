"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

test("Supabase migration dry run needs no credentials and inventories SQLite-owned data", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "draftly-migration-test-"));
  const databasePath = path.join(directory, "source.sqlite");
  const environment = { ...process.env, DATABASE_PATH: databasePath };
  delete environment.SUPABASE_URL;
  delete environment.SUPABASE_PUBLISHABLE_KEY;
  delete environment.SUPABASE_SECRET_KEY;

  try {
    const initialize = spawnSync(process.execPath, ["-e", `
      const db = require('./Backend/config/database');
      db.prepare('INSERT INTO users (email, password_hash, display_name) VALUES (?, ?, ?)').run('writer@example.test', 'not-used', 'Writer');
      db.prepare('INSERT INTO contact_messages (name, email, message) VALUES (?, ?, ?)').run('Reader', 'reader@example.test', 'Hello');
      db.close();
    `], {
      cwd: path.join(__dirname, ".."),
      env: environment,
      encoding: "utf8"
    });
    assert.equal(initialize.status, 0, initialize.stderr);

    const result = spawnSync(process.execPath, ["scripts/migrate-sqlite-to-supabase.js"], {
      cwd: path.join(__dirname, ".."),
      env: environment,
      encoding: "utf8"
    });
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.mode, "dry-run");
    assert.equal(report.sourceCounts.users, 1);
    assert.equal(report.sourceCounts.contact_messages, 1);
    assert.ok(report.sourceCounts.membership_plans > 0);
    assert.equal(report.unmappedUsers, 1);
    assert.ok(report.migrationGaps.some((gap) => gap.includes("verified Supabase Auth UUID mappings")));
    assert.equal(report.sessionsExcluded, 0);
    assert.ok(report.migrationGaps.some((gap) => gap.includes("Browser-local drafts")));
    assert.ok(!report.migrationGaps.some((gap) => gap.includes("Contact messages")));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("Supabase migration dry run fails clearly when the source database is missing", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "draftly-migration-test-"));
  const environment = { ...process.env, DATABASE_PATH: path.join(directory, "missing.sqlite") };
  try {
    const result = spawnSync(process.execPath, ["scripts/migrate-sqlite-to-supabase.js"], {
      cwd: path.join(__dirname, ".."),
      env: environment,
      encoding: "utf8"
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /source database was not found/i);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("Supabase migration treats absent optional legacy tables as empty but rejects missing required tables", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "draftly-migration-test-"));
  const databasePath = path.join(directory, "source.sqlite");
  const environment = { ...process.env, DATABASE_PATH: databasePath };

  try {
    const initialize = spawnSync(process.execPath, ["-e", `
      const db = require('./Backend/config/database');
      db.exec('DROP TABLE contact_messages; DROP TABLE legacy_import_records;');
      db.close();
    `], {
      cwd: path.join(__dirname, ".."),
      env: environment,
      encoding: "utf8"
    });
    assert.equal(initialize.status, 0, initialize.stderr);

    const result = spawnSync(process.execPath, ["scripts/migrate-sqlite-to-supabase.js"], {
      cwd: path.join(__dirname, ".."),
      env: environment,
      encoding: "utf8"
    });
    assert.equal(result.status, 0, result.stderr);
    const report = JSON.parse(result.stdout);
    assert.equal(report.sourceCounts.contact_messages, 0);
    assert.equal(report.sourceCounts.legacy_import_records, 0);
    assert.deepEqual(report.missingOptionalSourceTables.sort(), ["contact_messages", "legacy_import_records"]);

    const removeRequiredTable = spawnSync(process.execPath, ["-e", `
      const Database = require('better-sqlite3');
      const db = new Database(process.env.DATABASE_PATH);
      db.exec('DROP TABLE blogs');
      db.close();
    `], {
      cwd: path.join(__dirname, ".."),
      env: environment,
      encoding: "utf8"
    });
    assert.equal(removeRequiredTable.status, 0, removeRequiredTable.stderr);

    const invalidSchema = spawnSync(process.execPath, ["scripts/migrate-sqlite-to-supabase.js"], {
      cwd: path.join(__dirname, ".."),
      env: environment,
      encoding: "utf8"
    });
    assert.equal(invalidSchema.status, 1);
    assert.match(invalidSchema.stderr, /required SQLite source tables are missing: blogs/i);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("Supabase migration apply refuses to run without explicit approval", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "draftly-migration-test-"));
  const databasePath = path.join(directory, "source.sqlite");
  const environment = { ...process.env, DATABASE_PATH: databasePath };
  delete environment.MIGRATION_APPROVED;
  delete environment.MIGRATION_BACKUP_PATH;

  try {
    const initialize = spawnSync(process.execPath, ["-e", "require('./Backend/config/database').close()"], {
      cwd: path.join(__dirname, ".."),
      env: environment,
      encoding: "utf8"
    });
    assert.equal(initialize.status, 0, initialize.stderr);

    const result = spawnSync(process.execPath, ["scripts/migrate-sqlite-to-supabase.js", "--apply"], {
      cwd: path.join(__dirname, ".."),
      env: environment,
      encoding: "utf8"
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /explicit migration approval/i);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("Supabase migration apply rejects a backup path that resolves to the source file", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "draftly-migration-test-"));
  const databasePath = path.join(directory, "source.sqlite");
  const backupPath = path.join(directory, "source-backup.sqlite");
  const environment = {
    ...process.env,
    DATABASE_PATH: databasePath,
    MIGRATION_APPROVED: "true",
    MIGRATION_BACKUP_PATH: backupPath
  };

  try {
    const initialize = spawnSync(process.execPath, ["-e", "require('./Backend/config/database').close()"], {
      cwd: path.join(__dirname, ".."),
      env: environment,
      encoding: "utf8"
    });
    assert.equal(initialize.status, 0, initialize.stderr);
    fs.symlinkSync(databasePath, backupPath);

    const result = spawnSync(process.execPath, ["scripts/migrate-sqlite-to-supabase.js", "--apply"], {
      cwd: path.join(__dirname, ".."),
      env: environment,
      encoding: "utf8"
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /separate from the source database/i);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test("Supabase migration apply rejects a backup with different records despite matching row counts", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "draftly-migration-test-"));
  const databasePath = path.join(directory, "source.sqlite");
  const backupPath = path.join(directory, "source-backup.sqlite");
  const environment = {
    ...process.env,
    DATABASE_PATH: databasePath,
    MIGRATION_APPROVED: "true",
    MIGRATION_BACKUP_PATH: backupPath
  };

  try {
    const initialize = spawnSync(process.execPath, ["-e", `
      const db = require('./Backend/config/database');
      db.prepare('INSERT INTO users (email, password_hash, display_name) VALUES (?, ?, ?)').run('writer@example.test', 'not-used', 'Writer');
      db.close();
    `], {
      cwd: path.join(__dirname, ".."),
      env: environment,
      encoding: "utf8"
    });
    assert.equal(initialize.status, 0, initialize.stderr);
    fs.copyFileSync(databasePath, backupPath);

    const alterBackup = spawnSync(process.execPath, ["-e", `
      const Database = require('better-sqlite3');
      const db = new Database(process.env.MIGRATION_BACKUP_PATH);
      db.prepare('UPDATE users SET display_name = ?').run('Different backup');
      db.close();
    `], {
      cwd: path.join(__dirname, ".."),
      env: environment,
      encoding: "utf8"
    });
    assert.equal(alterBackup.status, 0, alterBackup.stderr);

    const result = spawnSync(process.execPath, ["scripts/migrate-sqlite-to-supabase.js", "--apply"], {
      cwd: path.join(__dirname, ".."),
      env: environment,
      encoding: "utf8"
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /source and backup records differ in users/i);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});
