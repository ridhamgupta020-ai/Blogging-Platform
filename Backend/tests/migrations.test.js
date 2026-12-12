"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const migrationPath = path.join(__dirname, "..", "..", "supabase", "migrations", "20261104000100_restrict_direct_blog_writes.sql");

test("Supabase migration reserves article writes for the trusted backend without deleting data", () => {
  const migration = fs.readFileSync(migrationPath, "utf8").toLowerCase();

  assert.match(migration, /revoke insert, update, delete on table public\.blogs from anon, authenticated/);
  assert.match(migration, /grant insert, update, delete on table public\.blogs to service_role/);
  assert.doesNotMatch(migration, /\bdrop table\b|\bdelete from public\.blogs\b/);
});
