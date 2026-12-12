"use strict";

const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const Database = require("better-sqlite3");
const test = require("node:test");
const {
  imageExtension,
  readDataImage,
  runMigration,
  safeLocalUploadPath
} = require("../services/sqlite-supabase-migration");

const authUserId = "f5cf2fc6-a9c2-42d2-bf93-18304a0d1920";
const imageBytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

class FakeQuery {
  constructor(client, table) {
    this.client = client;
    this.table = table;
    this.filters = [];
    this.action = "select";
    this.options = {};
    this.payload = null;
    this.conflict = "id";
  }

  select(_columns, options = {}) {
    this.options = options;
    return this;
  }

  eq(column, value) {
    this.filters.push((row) => row[column] === value);
    return this;
  }

  in(column, values) {
    this.filters.push((row) => values.includes(row[column]));
    return this;
  }

  range(start, end) {
    this.options.range = [start, end];
    return this;
  }

  maybeSingle() {
    return this.execute().then((result) => ({ ...result, data: result.data?.[0] || null }));
  }

  single() {
    return this.execute().then((result) => ({ ...result, data: result.data?.[0] || null }));
  }

  upsert(payload, options = {}) {
    this.action = "upsert";
    this.payload = payload;
    this.conflict = options.onConflict || "id";
    return this;
  }

  insert(payload) {
    this.action = "insert";
    this.payload = payload;
    return this;
  }

  async execute() {
    const records = this.client.tables.get(this.table) || [];
    if (this.action === "select") {
      const selected = records.filter((row) => this.filters.every((filter) => filter(row)));
      const count = selected.length;
      const [start, end] = this.options.range || [0, selected.length - 1];
      const data = this.options.head ? null : selected.slice(start, end + 1);
      return { data, count: this.options.count ? count : null, error: null };
    }

    this.client.writeCount += 1;
    const payload = JSON.parse(JSON.stringify(this.payload));
    const columns = this.conflict.split(",");
    const existing = records.find((row) => columns.every((column) => row[column] === payload[column]));
    if (existing) Object.assign(existing, payload);
    else records.push(payload);
    this.client.tables.set(this.table, records);
    return { data: payload, error: null };
  }

  then(resolve, reject) {
    return this.execute().then(resolve, reject);
  }
}

class FakeSupabase {
  constructor({ verified = true } = {}) {
    this.tables = new Map();
    this.writeCount = 0;
    this.auth = {
      admin: {
        getUserById: async (id) => ({
          data: { user: {
            id,
            email: "writer@example.test",
            email_confirmed_at: verified ? "2025-01-01T00:00:00.000Z" : null,
            identities: []
          } },
          error: null
        })
      }
    };
    this.storageObjects = new Map();
    this.storage = {
      from: () => ({
        upload: async (objectPath, buffer) => {
          this.storageObjects.set(objectPath, Buffer.from(buffer));
          this.writeCount += 1;
          return { error: null };
        },
        download: async (objectPath) => {
          const buffer = this.storageObjects.get(objectPath);
          return buffer ? { data: new Blob([buffer]), error: null } : { data: null, error: new Error("Missing") };
        },
        getPublicUrl: (objectPath) => ({
          data: { publicUrl: `https://project.supabase.co/storage/v1/object/public/blog-images/${objectPath}` }
        })
      })
    };
  }

  from(table) {
    return new FakeQuery(this, table);
  }
}

function createFixture() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "draftly-full-migration-test-"));
  const databasePath = path.join(directory, "source.sqlite");
  const uploadsDirectory = path.join(directory, "uploads");
  fs.mkdirSync(uploadsDirectory);
  fs.writeFileSync(path.join(uploadsDirectory, "image.png"), imageBytes);

  const initialize = spawnSync(process.execPath, ["-e", `
    const db = require('./Backend/config/database');
    const user = db.prepare('INSERT INTO users (email, password_hash, display_name, avatar_path, supabase_user_id) VALUES (?, ?, ?, ?, ?)').run('writer@example.test', 'never-migrated', 'Writer', '/uploads/image.png', '${authUserId}');
    const plan = db.prepare(\"SELECT id FROM membership_plans WHERE slug = 'premium'\").get();
    const blog = db.prepare(\"INSERT INTO blogs (user_id, title, slug, description, content, cover_image, category, tags, status, created_at, updated_at, published_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?)\").run(user.lastInsertRowid, 'A story', 'a-story', 'An excerpt', '<p>Safe content</p><script>window.bad = true</script><img src=\"/uploads/image.png\">', '/uploads/image.png', 'Writing', '[\\\"clear\\\"]', '2025-01-01 10:00:00', '2025-01-02 10:00:00', '2025-01-02 10:00:00');
    db.prepare('INSERT INTO comments (blog_id, user_id, body, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(blog.lastInsertRowid, user.lastInsertRowid, 'Helpful', '2025-01-03 10:00:00', '2025-01-03 10:00:00');
    db.prepare('INSERT INTO likes (user_id, blog_id, created_at) VALUES (?, ?, ?)').run(user.lastInsertRowid, blog.lastInsertRowid, '2025-01-04 10:00:00');
    db.prepare('INSERT INTO newsletter_subscribers (email, name, created_at) VALUES (?, ?, ?)').run('Reader@example.test', 'Reader', '2025-01-05 10:00:00');
    db.prepare('INSERT INTO contact_messages (name, email, message, created_at) VALUES (?, ?, ?, ?)').run('Reader', 'reader@example.test', 'Hello', '2025-01-06 10:00:00');
    db.prepare('INSERT INTO user_memberships (user_id, plan_id, payment_id, order_id, activation_date, expiry_date, membership_status, amount_paid, currency) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(user.lastInsertRowid, plan.id, 'pay_1', 'order_1', '2025-01-07 10:00:00', '2026-01-07 10:00:00', 'active', 500, 'INR');
    db.prepare('INSERT INTO payment_transactions (user_id, plan_id, payment_id, order_id, payment_status, provider, amount, currency, metadata) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(user.lastInsertRowid, plan.id, 'pay_1', 'order_1', 'paid', 'razorpay', 500, 'INR', '{\\\"plan\\\":\\\"premium\\\"}');
    db.prepare('INSERT INTO payment_webhook_events (event_id, provider, event_type, payload) VALUES (?, ?, ?, ?)').run('evt_1', 'razorpay', 'payment.captured', '{\\\"payment\\\":\\\"pay_1\\\"}');
    db.prepare('INSERT INTO membership_audit_logs (user_id, plan_id, action, reason, details) VALUES (?, ?, ?, ?, ?)').run(user.lastInsertRowid, plan.id, 'activate_membership', 'verified_payment', '{\\\"orderId\\\":\\\"order_1\\\"}');
    db.prepare('INSERT INTO sessions (sid, sess, expires_at) VALUES (?, ?, ?)').run('session-secret', '{\\\"accessToken\\\":\\\"do-not-copy\\\"}', Date.now() + 100000);
    db.prepare('INSERT INTO legacy_imports (user_id, source_id, blog_id) VALUES (?, ?, ?)').run(user.lastInsertRowid, 'browser-story', blog.lastInsertRowid);
    const migratedBlogId = require('./Backend/services/sqlite-supabase-migration').stableUuid('blog', 'a-story');
    db.prepare('INSERT INTO legacy_import_records (user_id, source_id, blog_id) VALUES (?, ?, ?)').run(user.lastInsertRowid, 'remote-story', migratedBlogId);
    db.close();
  `], {
    cwd: path.join(__dirname, "..", ".."),
    env: { ...process.env, DATABASE_PATH: databasePath },
    encoding: "utf8"
  });
  assert.equal(initialize.status, 0, initialize.stderr);
  return { directory, databasePath, uploadsDirectory };
}

test("SQLite migration transfers every application record class, verifies media, and replays idempotently", async () => {
  const fixture = createFixture();
  const db = new Database(fixture.databasePath, { readonly: true });
  const client = new FakeSupabase();
  try {
    const result = await runMigration(db, client, {
      uploadsDirectory: fixture.uploadsDirectory,
      supabaseUrl: "https://project.supabase.co"
    });
    assert.equal(result.status, "completed");
    assert.equal(result.sessions.migrated, false);
    assert.equal(result.sessions.sourceRows, 1);
    assert.equal(result.media.uploadedImages, 3);
    assert.equal(result.reconciled.sourceCounts.blogs, 1);
    assert.equal(result.reconciled.sourceCounts.payment_transactions, 1);
    assert.equal(client.tables.get("membership_plans").length, 4);
    assert.equal(client.tables.get("payment_transactions")[0].payment_status, "paid");
    assert.equal(client.tables.get("user_memberships")[0].membership_status, "active");
    assert.equal(client.tables.get("blogs")[0].slug, "a-story");
    assert.doesNotMatch(client.tables.get("blogs")[0].content, /<script/i);
    assert.match(client.tables.get("blogs")[0].content, /storage\/v1\/object\/public\/blog-images/);
    assert.equal(client.tables.get("sqlite_migration_records").some((row) => row.source_table === "sessions"), false);

    const tableCountsAfterFirstRun = Object.fromEntries([...client.tables].map(([table, rows]) => [table, rows.length]));
    const storageCountAfterFirstRun = client.storageObjects.size;
    const replay = await runMigration(db, client, {
      uploadsDirectory: fixture.uploadsDirectory,
      supabaseUrl: "https://project.supabase.co"
    });
    assert.equal(replay.status, "completed");
    assert.deepEqual(Object.fromEntries([...client.tables].map(([table, rows]) => [table, rows.length])), tableCountsAfterFirstRun);
    assert.equal(client.storageObjects.size, storageCountAfterFirstRun);
  } finally {
    db.close();
    fs.rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test("SQLite migration stops before writing when a mapped Auth identity is unverified", async () => {
  const fixture = createFixture();
  const db = new Database(fixture.databasePath, { readonly: true });
  const client = new FakeSupabase({ verified: false });
  try {
    await assert.rejects(
      runMigration(db, client, {
        uploadsDirectory: fixture.uploadsDirectory,
        supabaseUrl: "https://project.supabase.co"
      }),
      /unverified or has a different email/i
    );
    assert.equal(client.writeCount, 0);
  } finally {
    db.close();
    fs.rmSync(fixture.directory, { recursive: true, force: true });
  }
});

test("migration image helpers reject traversal and verify image signatures", () => {
  const fixture = createFixture();
  try {
    assert.equal(imageExtension(imageBytes), ".png");
    assert.equal(readDataImage(`data:image/png;base64,${imageBytes.toString("base64")}`).extension, ".png");
    assert.equal(safeLocalUploadPath("/uploads/image.png", fixture.uploadsDirectory), path.join(fixture.uploadsDirectory, "image.png"));
    assert.throws(() => safeLocalUploadPath("/uploads/%2e%2e%2fsecret.png", fixture.uploadsDirectory), /supported local upload path/i);
    assert.throws(() => readDataImage("data:image/png;base64,YWJj"), /invalid or larger/i);
  } finally {
    fs.rmSync(fixture.directory, { recursive: true, force: true });
  }
});
