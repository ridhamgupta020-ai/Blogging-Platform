"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");

test("Supabase migration dry run needs no credentials and reports unmigrated records", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "draftly-migration-test-"));
  const databasePath = path.join(directory, "source.sqlite");
  const environment = { ...process.env, DATABASE_PATH: databasePath };
  delete environment.SUPABASE_URL;
  delete environment.SUPABASE_PUBLISHABLE_KEY;
  delete environment.SUPABASE_SECRET_KEY;

  try {
    const initialize = spawnSync(process.execPath, ["-e", "require('./Backend/config/database').close()"], {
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
    assert.ok(report.migrationGaps.some((gap) => gap.includes("Contact messages")));
    assert.ok(report.migrationGaps.some((gap) => gap.includes("Membership")));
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
