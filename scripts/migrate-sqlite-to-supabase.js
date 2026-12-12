"use strict";

require("dotenv").config();

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const Database = require("better-sqlite3");
const supabase = require("../Backend/config/supabase");

const apply = process.argv.includes("--apply");
const databasePath = path.resolve(process.env.DATABASE_PATH || path.join(__dirname, "..", "Backend", "data", "blogging-platform.sqlite"));
if (!fs.existsSync(databasePath)) {
  console.log(JSON.stringify({ mode: apply ? "apply" : "dry-run", databasePath, status: "blocked", reason: "SQLite database file was not found." }, null, 2));
  process.exit(apply ? 1 : 0);
}
const db = new Database(databasePath, { readonly: true });
const preservedTables = [
  "users", "blogs", "comments", "likes", "newsletter_subscribers", "contact_messages",
  "membership_plans", "membership_features", "plan_features", "user_memberships",
  "payment_transactions", "payment_webhook_events", "membership_audit_logs", "sessions",
  "legacy_imports", "legacy_import_records"
];

function rowCounts(database) {
  return Object.fromEntries(preservedTables.map((table) => [
    table,
    database.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get().count
  ]));
}

function verifyBackup() {
  if (process.env.MIGRATION_APPROVED !== "true") {
    throw new Error("Apply stopped: set MIGRATION_APPROVED=true only after explicit migration approval.");
  }
  const backupPath = process.env.MIGRATION_BACKUP_PATH;
  if (!backupPath) throw new Error("Apply stopped: set MIGRATION_BACKUP_PATH to a verified SQLite backup.");
  const resolvedBackupPath = path.resolve(backupPath);
  if (!fs.existsSync(resolvedBackupPath)) {
    throw new Error("Apply stopped: the verified backup must exist and be separate from the source database.");
  }
  if (fs.realpathSync(resolvedBackupPath) === fs.realpathSync(databasePath)) {
    throw new Error("Apply stopped: the verified backup must exist and be separate from the source database.");
  }

  const backup = new Database(resolvedBackupPath, { readonly: true, fileMustExist: true });
  try {
    if (backup.pragma("integrity_check", { simple: true }) !== "ok") {
      throw new Error("Apply stopped: the SQLite backup failed integrity_check.");
    }
    const sourceCounts = rowCounts(db);
    const backupCounts = rowCounts(backup);
    if (JSON.stringify(sourceCounts) !== JSON.stringify(backupCounts)) {
      throw new Error("Apply stopped: source and backup row counts differ.");
    }
  } finally {
    backup.close();
  }
}

function stableUuid(namespace, value) {
  const digest = crypto.createHash("sha256").update(`${namespace}:${value}`).digest("hex").slice(0, 32).split("");
  digest[12] = "5";
  digest[16] = (parseInt(digest[16], 16) & 3 | 8).toString(16);
  const hex = digest.join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

async function run() {
  const users = db.prepare("SELECT id, email, display_name, avatar_path, created_at, supabase_user_id FROM users").all();
  const blogs = db.prepare("SELECT * FROM blogs").all();
  const comments = db.prepare("SELECT * FROM comments").all();
  const likes = db.prepare("SELECT * FROM likes").all();
  const subscribers = db.prepare("SELECT * FROM newsletter_subscribers").all();

  const unmappedUsers = users.filter((user) => !/^[0-9a-f-]{36}$/i.test(user.supabase_user_id || ""));
  const counts = {
    users: users.length,
    unmappedUsers: unmappedUsers.length,
    blogs: blogs.length,
    comments: comments.length,
    likes: likes.length,
    subscribers: subscribers.length
  };

  if (!apply) {
    console.log(JSON.stringify({
      mode: "dry-run",
      databasePath,
      counts,
      migrationGaps: [
        "Local uploads and Supabase Storage objects",
        "Contact messages",
        "Membership plans, memberships, payment transactions and webhook/audit records",
        "Sessions and browser-local drafts"
      ]
    }, null, 2));
    db.close();
    return;
  }

  verifyBackup();
  if (!supabase.configured) throw new Error("Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, and SUPABASE_SECRET_KEY before migration.");
  if (unmappedUsers.length) {
    throw new Error(`Migration stopped: ${unmappedUsers.length} user(s) have no verified Supabase UUID. Map these users before applying.`);
  }

  const client = supabase.adminClient;
  const userById = new Map(users.map((user) => [user.id, user]));
  const blogById = new Map(blogs.map((blog) => [blog.id, blog]));

  for (const user of users) {
    const { error } = await client.from("profiles").upsert({
      id: user.supabase_user_id,
      full_name: user.display_name || user.email.split("@")[0],
      email: user.email.toLowerCase(),
      avatar_url: /^https:\/\//i.test(user.avatar_path || "") ? user.avatar_path : null,
      created_at: user.created_at,
      updated_at: user.created_at
    }, { onConflict: "id" });
    if (error) throw new Error(`Profile migration failed for ${user.email}: ${error.message}`);
  }

  const categories = new Map();
  for (const name of [...new Set(blogs.map((blog) => String(blog.category || "").trim()).filter(Boolean))]) {
    const slug = name.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "uncategorized";
    const { data, error } = await client.from("categories").upsert({ id: stableUuid("category", slug), name: name.slice(0, 80), slug }, { onConflict: "slug" }).select("id").single();
    if (error) throw new Error(`Category migration failed for ${name}: ${error.message}`);
    categories.set(name.toLowerCase(), data.id);
  }

  for (const blog of blogs) {
    const author = userById.get(blog.user_id);
    if (!author) throw new Error(`Article ${blog.id} references missing author ${blog.user_id}.`);
    let tags = [];
    try { tags = JSON.parse(blog.tags || "[]"); } catch { tags = []; }
    if (!Array.isArray(tags)) tags = [];
    const categoryId = blog.category ? categories.get(String(blog.category).trim().toLowerCase()) || null : null;
    const { error } = await client.from("blogs").upsert({
      id: stableUuid("blog", blog.slug || blog.id),
      author_id: author.supabase_user_id,
      title: blog.title,
      slug: blog.slug,
      content: blog.content || "",
      excerpt: blog.description || "",
      featured_image: /^https?:\/\//i.test(blog.cover_image || "") ? blog.cover_image : null,
      category_id: categoryId,
      tags: tags.map((tag) => String(tag).toLowerCase()).slice(0, 12),
      status: blog.status,
      created_at: blog.created_at,
      updated_at: blog.updated_at,
      published_at: blog.status === "published" ? blog.published_at || blog.created_at : null
    }, { onConflict: "id" });
    if (error) throw new Error(`Article migration failed for ${blog.title}: ${error.message}`);
  }

  for (const comment of comments) {
    const blog = blogById.get(comment.blog_id);
    const user = userById.get(comment.user_id);
    if (!blog || !user) throw new Error(`Comment ${comment.id} has a missing blog or author.`);
    const { error } = await client.from("comments").upsert({
      id: stableUuid("comment", comment.id),
      blog_id: stableUuid("blog", blog.slug || blog.id),
      user_id: user.supabase_user_id,
      content: comment.body,
      created_at: comment.created_at,
      updated_at: comment.updated_at
    }, { onConflict: "id" });
    if (error) throw new Error(`Comment migration failed for ${comment.id}: ${error.message}`);
  }

  for (const like of likes) {
    const blog = blogById.get(like.blog_id);
    const user = userById.get(like.user_id);
    if (!blog || !user) throw new Error(`Like has a missing blog or user.`);
    const { error } = await client.from("likes").upsert({
      id: stableUuid("like", `${like.blog_id}:${like.user_id}`),
      blog_id: stableUuid("blog", blog.slug || blog.id),
      user_id: user.supabase_user_id,
      created_at: like.created_at
    }, { onConflict: "blog_id,user_id" });
    if (error) throw new Error(`Like migration failed: ${error.message}`);
  }

  for (const subscriber of subscribers) {
    const { error } = await client.from("newsletter_subscribers").upsert({
      id: stableUuid("subscriber", subscriber.email),
      email: subscriber.email.toLowerCase(),
      name: subscriber.name || "",
      subscribed_at: subscriber.created_at,
      is_active: true
    }, { onConflict: "email" });
    if (error) throw new Error(`Subscriber migration failed for ${subscriber.email}: ${error.message}`);
  }

  console.log(JSON.stringify({ mode: "apply", databasePath, counts, status: "completed" }, null, 2));
  db.close();
}

run().catch((error) => {
  console.error(error.message);
  db.close();
  process.exitCode = 1;
});
