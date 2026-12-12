"use strict";

require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const supabase = require("../Backend/config/supabase");
const { inventory, runMigration, verifyBackup } = require("../Backend/services/sqlite-supabase-migration");

const apply = process.argv.includes("--apply");
const databasePath = path.resolve(process.env.DATABASE_PATH || path.join(__dirname, "..", "Backend", "data", "blogging-platform.sqlite"));
const uploadsDirectory = path.resolve(process.env.UPLOADS_PATH || path.join(__dirname, "..", "Backend", "uploads"));

function migrationGaps(data) {
  const gaps = [];
  if (data.unmappedUsers) gaps.push(`${data.unmappedUsers} local user(s) need verified Supabase Auth UUID mappings`);
  if (data.media.missing) gaps.push(`${data.media.missing} local image reference(s) are missing`);
  if (data.media.invalid) gaps.push(`${data.media.invalid} image reference(s) are invalid or unsupported`);
  if (data.media.external) gaps.push(`${data.media.external} third-party HTTPS image reference(s) are preserved but not copied`);
  if (data.sessionsExcluded) gaps.push(`${data.sessionsExcluded} old session(s) are intentionally not migrated`);
  gaps.push("Browser-local drafts are migrated by the separate user-confirmed import flow");
  return gaps;
}

async function main() {
  if (!fs.existsSync(databasePath)) {
    throw new Error(`SQLite source database was not found: ${path.basename(databasePath)}.`);
  }
  const sourceDb = new Database(databasePath, { readonly: true, fileMustExist: true });
  try {
    if (!apply) {
      const data = inventory(sourceDb, {
        uploadsDirectory,
        supabaseUrl: supabase.url
      });
      console.log(JSON.stringify({
        mode: "dry-run",
        sourceDatabase: path.basename(databasePath),
        sourceCounts: data.counts,
        missingOptionalSourceTables: data.missingSourceTables,
        unmappedUsers: data.unmappedUsers,
        media: data.media,
        sessionsExcluded: data.sessionsExcluded,
        migrationGaps: migrationGaps(data)
      }, null, 2));
      return;
    }

    if (process.env.MIGRATION_APPROVED !== "true") {
      throw new Error("Apply stopped: set MIGRATION_APPROVED=true only after explicit migration approval.");
    }
    if (!process.env.MIGRATION_BACKUP_PATH) {
      throw new Error("Apply stopped: set MIGRATION_BACKUP_PATH to a verified SQLite backup.");
    }
    verifyBackup(sourceDb, path.resolve(process.env.MIGRATION_BACKUP_PATH), databasePath);
    if (!supabase.configured) {
      throw new Error("Apply stopped: configure Supabase server credentials after approval and backup verification.");
    }

    const backupPath = path.resolve(process.env.MIGRATION_BACKUP_PATH);
    const backupDb = new Database(backupPath, { readonly: true, fileMustExist: true });
    try {
      const result = await runMigration(backupDb, supabase.adminClient, {
        uploadsDirectory,
        supabaseUrl: supabase.url
      });
      console.log(JSON.stringify({
        ...result,
        sourceDatabase: path.basename(backupPath),
        migrationGaps: migrationGaps({
          unmappedUsers: 0,
          media: result.media,
          sessionsExcluded: result.sessions.sourceRows
        })
      }, null, 2));
    } finally {
      backupDb.close();
    }
  } finally {
    sourceDb.close();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
