"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { sanitizeArticleHtml } = require("./content-sanitizer");

const SOURCE_KEY = "draftly-sqlite-v1";
const SOURCE_TABLES = [
  "users", "blogs", "comments", "likes", "newsletter_subscribers", "contact_messages",
  "membership_plans", "membership_features", "plan_features", "user_memberships",
  "payment_transactions", "payment_webhook_events", "membership_audit_logs",
  "sessions", "legacy_imports", "legacy_import_records"
];
const OPTIONAL_SOURCE_TABLES = new Set(["contact_messages", "legacy_import_records"]);
const TARGET_TABLES = new Set([
  "profiles", "categories", "blogs", "comments", "likes", "newsletter_subscribers",
  "contact_messages", "membership_plans", "membership_features", "plan_features",
  "user_memberships", "payment_transactions", "payment_webhook_events",
  "membership_audit_logs", "legacy_imports"
]);
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IMAGE_SIZE_LIMIT = 5 * 1024 * 1024;
const IMAGE_SOURCE_PATTERN = /<img\b[^>]*?\bsrc\s*=\s*(["'])(.*?)\1[^>]*>/gis;

function stableUuid(namespace, value) {
  const digest = crypto.createHash("sha256").update(`${namespace}:${value}`).digest("hex").slice(0, 32).split("");
  digest[12] = "5";
  digest[16] = (parseInt(digest[16], 16) & 3 | 8).toString(16);
  const hex = digest.join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function imageExtension(buffer) {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return ".png";
  if (buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return ".jpg";
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return ".webp";
  return null;
}

function safeLocalUploadPath(value, uploadsDirectory) {
  let decoded;
  try {
    decoded = decodeURIComponent(String(value));
  } catch {
    throw new Error("An image reference has invalid URL encoding.");
  }
  const match = decoded.match(/^\/?uploads\/([A-Za-z0-9._-]+)$/);
  if (!match || match[1] === "." || match[1] === "..") {
    throw new Error("An image reference is not a supported local upload path.");
  }
  const root = path.resolve(uploadsDirectory);
  const filePath = path.resolve(root, match[1]);
  if (!filePath.startsWith(`${root}${path.sep}`)) {
    throw new Error("An image reference resolves outside the uploads directory.");
  }
  return filePath;
}

function storageObjectPath(value, supabaseUrl) {
  if (!supabaseUrl) return null;
  let base;
  let image;
  try {
    base = new URL(supabaseUrl);
    image = new URL(value);
  } catch {
    return null;
  }
  const prefix = "/storage/v1/object/public/blog-images/";
  if (image.origin !== base.origin || !image.pathname.startsWith(prefix)) return null;
  let objectPath;
  try {
    objectPath = decodeURIComponent(image.pathname.slice(prefix.length));
  } catch {
    throw new Error("A Supabase Storage image reference has invalid URL encoding.");
  }
  if (!objectPath || objectPath.split("/").some((part) => !part || part === "." || part === "..")) {
    throw new Error("A Supabase Storage image reference has an invalid object path.");
  }
  return objectPath;
}

function readDataImage(value) {
  const match = String(value).match(/^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/i);
  if (!match) throw new Error("An inline image has an unsupported data URL.");
  if (match[2].length > Math.ceil(IMAGE_SIZE_LIMIT * 4 / 3) + 4) {
    throw new Error("An inline image is invalid or larger than 5 MB.");
  }
  const buffer = Buffer.from(match[2], "base64");
  const extension = imageExtension(buffer);
  const expected = match[1].toLowerCase() === "png" ? ".png" : match[1].toLowerCase() === "webp" ? ".webp" : ".jpg";
  if (buffer.length > IMAGE_SIZE_LIMIT || extension !== expected) {
    throw new Error("An inline image is invalid or larger than 5 MB.");
  }
  return { buffer, extension };
}

function readImageReference(value, { uploadsDirectory, supabaseUrl }) {
  if (value === null || value === undefined || value === "") return { kind: "empty" };
  if (typeof value !== "string") throw new Error("An image reference must be text.");
  if (value.startsWith("data:image/")) return { kind: "local", ...readDataImage(value) };

  if (/^\/?uploads\//i.test(value)) {
    const filePath = safeLocalUploadPath(value, uploadsDirectory);
    if (!fs.existsSync(filePath)) return { kind: "missing", filePath };
    if (fs.statSync(filePath).size > IMAGE_SIZE_LIMIT) {
      throw new Error("A local image is invalid or larger than 5 MB.");
    }
    const buffer = fs.readFileSync(filePath);
    const extension = imageExtension(buffer);
    if (!extension || buffer.length > IMAGE_SIZE_LIMIT) {
      throw new Error("A local image is invalid or larger than 5 MB.");
    }
    return { kind: "local", buffer, extension, filePath };
  }

  if (/^https:\/\//i.test(value)) {
    const objectPath = storageObjectPath(value, supabaseUrl);
    return objectPath ? { kind: "storage", objectPath } : { kind: "external" };
  }
  throw new Error("An image reference uses an unsupported URL scheme.");
}

function extractImageSources(content) {
  return [...String(content || "").matchAll(IMAGE_SOURCE_PATTERN)].map((match) => match[2]);
}

function sourceTableExists(db, table) {
  return Boolean(db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(table));
}

function missingSourceTables(db) {
  return SOURCE_TABLES.filter((table) => !sourceTableExists(db, table));
}

function assertSourceSchema(db) {
  const missingRequired = missingSourceTables(db).filter((table) => !OPTIONAL_SOURCE_TABLES.has(table));
  if (missingRequired.length) {
    throw new Error(`Migration stopped: required SQLite source tables are missing: ${missingRequired.join(", ")}.`);
  }
}

function loadSourceRows(db) {
  assertSourceSchema(db);
  const read = (table, sql) => db.prepare(sql || `SELECT * FROM "${table}"`).all();
  const readIfPresent = (table) => sourceTableExists(db, table) ? read(table) : [];
  return {
    users: read("users", "SELECT id, email, display_name, avatar_path, created_at, supabase_user_id FROM users"),
    blogs: read("blogs"),
    comments: read("comments"),
    likes: read("likes"),
    newsletter_subscribers: read("newsletter_subscribers"),
    contact_messages: readIfPresent("contact_messages"),
    membership_plans: read("membership_plans"),
    membership_features: read("membership_features"),
    plan_features: read("plan_features"),
    user_memberships: read("user_memberships"),
    payment_transactions: read("payment_transactions"),
    payment_webhook_events: read("payment_webhook_events"),
    membership_audit_logs: read("membership_audit_logs"),
    legacy_imports: read("legacy_imports"),
    legacy_import_records: readIfPresent("legacy_import_records")
  };
}

function sourceCounts(db) {
  assertSourceSchema(db);
  return Object.fromEntries(SOURCE_TABLES.map((table) => [
    table,
    sourceTableExists(db, table) ? db.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get().count : 0
  ]));
}

function tableChecksum(db, table) {
  const hash = crypto.createHash("sha256");
  if (!sourceTableExists(db, table)) return hash.digest("hex");
  for (const row of db.prepare(`SELECT * FROM "${table}" ORDER BY rowid`).iterate()) {
    hash.update(JSON.stringify(row));
    hash.update("\n");
  }
  return hash.digest("hex");
}

function verifyBackup(sourceDb, backupPath, sourcePath) {
  if (!backupPath) throw new Error("Apply stopped: set MIGRATION_BACKUP_PATH to a verified SQLite backup.");
  if (!fs.existsSync(backupPath)) throw new Error("Apply stopped: the verified backup file does not exist.");
  if (fs.realpathSync(backupPath) === fs.realpathSync(sourcePath)) {
    throw new Error("Apply stopped: the verified backup must be separate from the source database.");
  }

  const Database = require("better-sqlite3");
  const backup = new Database(backupPath, { readonly: true, fileMustExist: true });
  try {
    for (const database of [sourceDb, backup]) {
      if (database.pragma("integrity_check", { simple: true }) !== "ok") {
        throw new Error("Apply stopped: a SQLite database failed integrity_check.");
      }
      if (database.pragma("foreign_key_check").length) {
        throw new Error("Apply stopped: a SQLite database has foreign-key violations.");
      }
    }
    const sourceCounts = sourceCountsFor(sourceDb);
    const backupCounts = sourceCountsFor(backup);
    if (JSON.stringify(sourceCounts) !== JSON.stringify(backupCounts)) {
      throw new Error("Apply stopped: source and backup row counts differ.");
    }
    for (const table of SOURCE_TABLES) {
      if (tableChecksum(sourceDb, table) !== tableChecksum(backup, table)) {
        throw new Error(`Apply stopped: source and backup records differ in ${table}.`);
      }
    }
  } finally {
    backup.close();
  }
}

function sourceCountsFor(db) {
  return Object.fromEntries(SOURCE_TABLES.map((table) => [
    table,
    db.prepare(`SELECT COUNT(*) AS count FROM "${table}"`).get().count
  ]));
}

function inspectMedia(rows, options) {
  const refs = [];
  for (const user of rows.users) {
    if (user.avatar_path) refs.push(user.avatar_path);
  }
  for (const blog of rows.blogs) {
    if (blog.cover_image) refs.push(blog.cover_image);
    refs.push(...extractImageSources(blog.content));
  }
  const summary = { references: refs.length, local: 0, existingStorage: 0, external: 0, missing: 0, invalid: 0 };
  for (const value of refs) {
    try {
      const reference = readImageReference(value, options);
      if (reference.kind === "local") summary.local += 1;
      else if (reference.kind === "storage") summary.existingStorage += 1;
      else if (reference.kind === "external") summary.external += 1;
      else if (reference.kind === "missing") summary.missing += 1;
    } catch {
      summary.invalid += 1;
    }
  }
  return summary;
}

function inventory(db, options) {
  const absentOptionalTables = missingSourceTables(db);
  const rows = loadSourceRows(db);
  const unmappedUsers = rows.users.filter((user) => !UUID_PATTERN.test(user.supabase_user_id || ""));
  const counts = sourceCounts(db);
  return {
    rows,
    counts,
    missingSourceTables: absentOptionalTables,
    unmappedUsers: unmappedUsers.length,
    media: inspectMedia(rows, options),
    sessionsExcluded: counts.sessions
  };
}

function slugPart(value) {
  return String(value || "uncategorized")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80) || "uncategorized";
}

function asIsoTimestamp(value, field) {
  if (value === null || value === undefined || value === "") return null;
  const text = String(value);
  const normalized = /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d(?:\.\d+)?$/.test(text)
    ? `${text.replace(" ", "T")}Z`
    : text;
  const date = new Date(normalized);
  if (!Number.isFinite(date.getTime())) throw new Error(`Migration stopped: ${field} contains an invalid timestamp.`);
  return date.toISOString();
}

function parseJson(value, fallback, field) {
  if (value === null || value === undefined || value === "") return fallback;
  try {
    return JSON.parse(value);
  } catch {
    throw new Error(`Migration stopped: ${field} contains invalid JSON.`);
  }
}

async function getMapping(client, sourceTable, sourceId) {
  const { data, error } = await client.from("sqlite_migration_records")
    .select("target_table,target_id")
    .eq("source_key", SOURCE_KEY)
    .eq("source_table", sourceTable)
    .eq("source_id", String(sourceId))
    .maybeSingle();
  if (error) throw new Error(`Migration mapping lookup failed for ${sourceTable}/${sourceId}: ${error.message}`);
  return data;
}

async function saveMapping(client, sourceTable, sourceId, targetTable, targetId) {
  const existing = await getMapping(client, sourceTable, sourceId);
  if (existing && (existing.target_table !== targetTable || existing.target_id !== targetId)) {
    throw new Error(`Migration mapping conflict for ${sourceTable}/${sourceId}; manual reconciliation is required.`);
  }
  const { error } = await client.from("sqlite_migration_records").upsert({
    source_key: SOURCE_KEY,
    source_table: sourceTable,
    source_id: String(sourceId),
    target_table: targetTable,
    target_id: targetId
  }, { onConflict: "source_key,source_table,source_id" });
  if (error) throw new Error(`Migration mapping write failed for ${sourceTable}/${sourceId}: ${error.message}`);
}

async function assertUpsert(client, table, payload, label, onConflict = "id") {
  if (!TARGET_TABLES.has(table)) throw new Error(`Migration stopped: unsupported destination table ${table}.`);
  const { error } = await client.from(table).upsert(payload, { onConflict });
  if (error) throw new Error(`${label} failed: ${error.message}`);
}

async function queryOne(client, table, columns, filters, label) {
  let query = client.from(table).select(columns);
  for (const [column, value] of filters) query = query.eq(column, value);
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(`${label} failed: ${error.message}`);
  return data;
}

function attribute(value) {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

async function validateAuthUsers(client, users) {
  for (const user of users) {
    const result = await client.auth.admin.getUserById(user.supabase_user_id);
    if (result.error || !result.data?.user) {
      throw new Error(`Migration stopped: no verified Supabase Auth identity exists for local user ${user.id}.`);
    }
    const identity = result.data.user;
    const verified = identity.email_confirmed_at || identity.confirmed_at ||
      identity.identities?.some((item) => item.provider === "google" && item.identity_data?.email_verified === true);
    if (!verified || String(identity.email || "").toLowerCase() !== user.email.toLowerCase()) {
      throw new Error(`Migration stopped: Supabase Auth identity for local user ${user.id} is unverified or has a different email.`);
    }
  }
}

async function downloadStorageImage(client, objectPath) {
  const { data, error } = await client.storage.from("blog-images").download(objectPath);
  if (error || !data) throw new Error(`Migration stopped: existing Storage image could not be verified.`);
  const buffer = Buffer.isBuffer(data) ? data : Buffer.from(await data.arrayBuffer());
  if (!imageExtension(buffer) || buffer.length > IMAGE_SIZE_LIMIT) {
    throw new Error("Migration stopped: an existing Storage image failed integrity validation.");
  }
  return buffer;
}

async function uploadImage(client, source, options, context, metrics) {
  const reference = typeof source === "object" && source.buffer
    ? source
    : readImageReference(source, options);
  if (reference.kind === "empty") return null;
  if (reference.kind === "external") {
    metrics.externalMediaReferences += 1;
    return source;
  }
  if (reference.kind === "storage") {
    await downloadStorageImage(client, reference.objectPath);
    metrics.verifiedExistingStorageImages += 1;
    return client.storage.from("blog-images").getPublicUrl(reference.objectPath).data.publicUrl;
  }
  if (reference.kind !== "local" || !reference.buffer || !reference.extension) {
    throw new Error("Migration stopped: an image could not be read from its source.");
  }
  const digest = crypto.createHash("sha256").update(reference.buffer).digest("hex");
  const objectPath = `migration/${stableUuid("media", `${context.sourceTable}:${context.sourceId}:${context.field}:${digest}`)}${reference.extension}`;
  const contentType = reference.extension === ".png" ? "image/png" : reference.extension === ".webp" ? "image/webp" : "image/jpeg";
  const { error } = await client.storage.from("blog-images").upload(objectPath, reference.buffer, {
    contentType,
    cacheControl: "3600",
    upsert: true
  });
  if (error) throw new Error(`Image upload failed for ${context.sourceTable}/${context.sourceId}: ${error.message}`);
  const uploaded = await downloadStorageImage(client, objectPath);
  if (crypto.createHash("sha256").update(uploaded).digest("hex") !== digest) {
    throw new Error(`Image integrity check failed for ${context.sourceTable}/${context.sourceId}.`);
  }
  metrics.uploadedImages += 1;
  return client.storage.from("blog-images").getPublicUrl(objectPath).data.publicUrl;
}

async function migrateContentImages(content, client, options, context, metrics) {
  const dataUrls = new Map();
  let prepared = String(content || "").replace(
    /(<img\b[^>]*?\bsrc\s*=\s*)(["'])(data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/]+={0,2})\2/gi,
    (match, prefix, quote, dataUrl, index) => {
      const marker = `https://migration.invalid/${stableUuid("inline-image", `${context.sourceId}:${index}`)}`;
      dataUrls.set(marker, dataUrl);
      return `${prefix}${quote}${marker}${quote}`;
    }
  );
  prepared = sanitizeArticleHtml(prepared);
  const replaceImage = async (match, prefix, quote, source, suffix) => {
    const dataUrl = dataUrls.get(source);
    const imageSource = dataUrl || source;
    const url = await uploadImage(client, imageSource, options, {
      sourceTable: "blogs",
      sourceId: context.sourceId,
      field: `inline-${crypto.createHash("sha256").update(imageSource).digest("hex").slice(0, 16)}`
    }, metrics);
    return `${prefix}${quote}${attribute(url || source)}${quote}${suffix}`;
  };
  const imagePattern = /(<img\b[^>]*?\bsrc\s*=\s*)(["'])(.*?)\2([^>]*>)/gis;
  const matches = [...prepared.matchAll(imagePattern)];
  for (const match of matches) {
    const replacement = await replaceImage(...match);
    prepared = prepared.replace(match[0], replacement);
  }
  return sanitizeArticleHtml(prepared);
}

function expectedSourceIds(rows) {
  const categories = [...new Set(rows.blogs.map((blog) => String(blog.category || "").trim()).filter(Boolean))]
    .map((name) => slugPart(name));
  return {
    users: rows.users.map((row) => String(row.id)),
    categories: [...new Set(categories)],
    blogs: rows.blogs.map((row) => String(row.id)),
    comments: rows.comments.map((row) => String(row.id)),
    likes: rows.likes.map((row) => `${row.user_id}:${row.blog_id}`),
    newsletter_subscribers: rows.newsletter_subscribers.map((row) => String(row.id)),
    contact_messages: rows.contact_messages.map((row) => String(row.id)),
    membership_plans: rows.membership_plans.map((row) => String(row.id)),
    membership_features: rows.membership_features.map((row) => String(row.id)),
    plan_features: rows.plan_features.map((row) => String(row.id)),
    user_memberships: rows.user_memberships.map((row) => String(row.id)),
    payment_transactions: rows.payment_transactions.map((row) => String(row.id)),
    payment_webhook_events: rows.payment_webhook_events.map((row) => String(row.id)),
    membership_audit_logs: rows.membership_audit_logs.map((row) => String(row.id)),
    legacy_imports: rows.legacy_imports.map((row) => `${row.user_id}:${row.source_id}`),
    legacy_import_records: rows.legacy_import_records.map((row) => `${row.user_id}:${row.source_id}`)
  };
}

async function fetchMappings(client, sourceTable) {
  const records = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const { data, error } = await client.from("sqlite_migration_records")
      .select("source_id,target_table,target_id")
      .eq("source_key", SOURCE_KEY)
      .eq("source_table", sourceTable)
      .range(offset, offset + pageSize - 1);
    if (error) throw new Error(`Migration reconciliation failed for ${sourceTable}: ${error.message}`);
    records.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return records;
}

async function verifyMappings(client, rows) {
  const expected = expectedSourceIds(rows);
  const destinationCounts = {};
  const mismatches = [];
  for (const [sourceTable, ids] of Object.entries(expected)) {
    const records = await fetchMappings(client, sourceTable);
    const actual = records.map((record) => record.source_id).sort();
    const wanted = ids.slice().sort();
    if (JSON.stringify(actual) !== JSON.stringify(wanted)) {
      mismatches.push({ sourceTable, expected: wanted.length, mapped: actual.length });
      continue;
    }
    const grouped = new Map();
    for (const record of records) {
      if (!TARGET_TABLES.has(record.target_table)) {
        mismatches.push({ sourceTable, reason: "unsupported destination table" });
        continue;
      }
      if (!grouped.has(record.target_table)) grouped.set(record.target_table, []);
      grouped.get(record.target_table).push(record.target_id);
    }
    for (const [targetTable, targetIds] of grouped) {
      let found = 0;
      for (let offset = 0; offset < targetIds.length; offset += 100) {
        const batch = targetIds.slice(offset, offset + 100);
        const { count, error } = await client.from(targetTable)
          .select("id", { count: "exact", head: true })
          .in("id", batch);
        if (error) throw new Error(`Destination reconciliation failed for ${targetTable}: ${error.message}`);
        found += Number(count || 0);
      }
      destinationCounts[`${sourceTable}:${targetTable}`] = found;
      if (found !== targetIds.length) mismatches.push({ sourceTable, targetTable, expected: targetIds.length, found });
    }
  }
  if (mismatches.length) {
    throw new Error(`Migration reconciliation failed: ${JSON.stringify(mismatches)}`);
  }
  return { sourceCounts: Object.fromEntries(Object.entries(expected).map(([table, ids]) => [table, ids.length])), destinationCounts };
}

async function runMigration(db, client, { uploadsDirectory, supabaseUrl }) {
  if (!client) throw new Error("Migration stopped: Supabase service-role client is not configured.");
  const options = { uploadsDirectory, supabaseUrl };
  const data = inventory(db, options);
  if (db.pragma("integrity_check", { simple: true }) !== "ok") throw new Error("Migration stopped: the SQLite source failed integrity_check.");
  if (db.pragma("foreign_key_check").length) throw new Error("Migration stopped: the SQLite source has foreign-key violations.");
  if (data.unmappedUsers) {
    throw new Error(`Migration stopped: ${data.unmappedUsers} local user(s) have no Supabase Auth UUID mapping.`);
  }
  if (data.media.missing || data.media.invalid) {
    throw new Error(`Migration stopped: media preflight found ${data.media.missing} missing and ${data.media.invalid} invalid image reference(s).`);
  }
  await validateAuthUsers(client, data.rows.users);

  const metrics = { uploadedImages: 0, verifiedExistingStorageImages: 0, externalMediaReferences: 0 };
  const mappings = new Map();
  for (const user of data.rows.users) mappings.set(`user:${user.id}`, user.supabase_user_id);

  for (const user of data.rows.users) {
    const avatar = await uploadImage(client, user.avatar_path, options, {
      sourceTable: "users", sourceId: user.id, field: "avatar"
    }, metrics);
    const profile = await queryOne(client, "profiles", "id,full_name,email,avatar_url,created_at,updated_at", [["id", user.supabase_user_id]], "Profile lookup");
    if (profile && String(profile.email).toLowerCase() !== user.email.toLowerCase()) {
      throw new Error(`Profile migration conflict for local user ${user.id}: the verified identity email differs.`);
    }
    const profilePayload = {
      id: user.supabase_user_id,
      full_name: profile?.full_name || user.display_name || user.email.split("@")[0],
      email: user.email.toLowerCase(),
      avatar_url: profile?.avatar_url || avatar,
      created_at: profile?.created_at || asIsoTimestamp(user.created_at, "user.created_at"),
      updated_at: profile?.updated_at || asIsoTimestamp(user.created_at, "user.created_at")
    };
    await assertUpsert(client, "profiles", profilePayload, `Profile migration for user ${user.id}`);
    await saveMapping(client, "users", user.id, "profiles", user.supabase_user_id);
  }

  const categories = new Map();
  const categoryNames = new Map();
  for (const name of [...new Set(data.rows.blogs.map((blog) => String(blog.category || "").trim()).filter(Boolean))]) {
    const slug = slugPart(name);
    if (categoryNames.has(slug) && categoryNames.get(slug) !== name) {
      throw new Error(`Category migration conflict: multiple source names normalize to ${slug}.`);
    }
    categoryNames.set(slug, name);
    const mapped = await getMapping(client, "categories", slug);
    const existing = mapped
      ? await queryOne(client, "categories", "id,name", [["id", mapped.target_id]], "Category lookup")
      : await queryOne(client, "categories", "id,name", [["slug", slug]], "Category lookup");
    if (existing && existing.name !== name.slice(0, 80)) {
      throw new Error(`Category migration conflict for slug ${slug}; manual reconciliation is required.`);
    }
    const id = existing?.id || stableUuid("category", slug);
    await assertUpsert(client, "categories", {
      id, name: name.slice(0, 80), slug, description: ""
    }, `Category migration for ${slug}`);
    await saveMapping(client, "categories", slug, "categories", id);
    categories.set(name.toLowerCase(), id);
  }

  const blogs = new Map();
  for (const blog of data.rows.blogs) {
    const authorId = mappings.get(`user:${blog.user_id}`);
    if (!authorId) throw new Error(`Article ${blog.id} references a missing local author.`);
    const tags = parseJson(blog.tags, [], `article ${blog.id} tags`);
    if (!Array.isArray(tags) || tags.some((tag) => typeof tag !== "string")) {
      throw new Error(`Migration stopped: article ${blog.id} tags are not a string array.`);
    }
    const category = String(blog.category || "").trim();
    const categoryId = category ? categories.get(category.toLowerCase()) || null : null;
    const coverImage = await uploadImage(client, blog.cover_image, options, {
      sourceTable: "blogs", sourceId: blog.id, field: "cover"
    }, metrics);
    const content = await migrateContentImages(blog.content, client, options, {
      sourceId: blog.id
    }, metrics);
    const id = stableUuid("blog", blog.slug || blog.id);
    const mapped = await getMapping(client, "blogs", blog.id);
    const existingById = await queryOne(client, "blogs", "id,slug", [["id", mapped?.target_id || id]], "Article lookup");
    const existingBySlug = await queryOne(client, "blogs", "id,slug", [["slug", blog.slug]], "Article slug lookup");
    if (!mapped && existingBySlug && existingBySlug.id !== id) {
      throw new Error(`Article slug ${blog.slug} already exists in Supabase; manual duplicate reconciliation is required.`);
    }
    const targetId = mapped?.target_id || existingById?.id || existingBySlug?.id || id;
    if (mapped && (!existingById || existingById.slug !== blog.slug)) {
      throw new Error(`Article mapping for ${blog.id} points to a missing or changed slug.`);
    }
    const payload = {
      id: targetId,
      author_id: authorId,
      title: blog.title,
      slug: blog.slug,
      content,
      excerpt: blog.description || "",
      featured_image: coverImage,
      category_id: categoryId,
      tags,
      status: blog.status,
      created_at: asIsoTimestamp(blog.created_at, `article ${blog.id}.created_at`),
      updated_at: asIsoTimestamp(blog.updated_at, `article ${blog.id}.updated_at`),
      published_at: blog.status === "published"
        ? asIsoTimestamp(blog.published_at || blog.created_at, `article ${blog.id}.published_at`)
        : null
    };
    await assertUpsert(client, "blogs", payload, `Article migration for ${blog.id}`);
    await saveMapping(client, "blogs", blog.id, "blogs", targetId);
    blogs.set(String(blog.id), targetId);
  }

  for (const comment of data.rows.comments) {
    const blogId = blogs.get(String(comment.blog_id));
    const userId = mappings.get(`user:${comment.user_id}`);
    if (!blogId || !userId) throw new Error(`Comment ${comment.id} references a missing article or user.`);
    const id = stableUuid("comment", comment.id);
    await assertUpsert(client, "comments", {
      id, blog_id: blogId, user_id: userId, content: comment.body,
      created_at: asIsoTimestamp(comment.created_at, `comment ${comment.id}.created_at`),
      updated_at: asIsoTimestamp(comment.updated_at, `comment ${comment.id}.updated_at`)
    }, `Comment migration for ${comment.id}`);
    await saveMapping(client, "comments", comment.id, "comments", id);
  }

  for (const like of data.rows.likes) {
    const blogId = blogs.get(String(like.blog_id));
    const userId = mappings.get(`user:${like.user_id}`);
    if (!blogId || !userId) throw new Error("A like references a missing article or user.");
    const existing = await queryOne(client, "likes", "id", [["blog_id", blogId], ["user_id", userId]], "Like lookup");
    const id = existing?.id || stableUuid("like", `${like.blog_id}:${like.user_id}`);
    await assertUpsert(client, "likes", {
      id, blog_id: blogId, user_id: userId,
      created_at: asIsoTimestamp(like.created_at, "like.created_at")
    }, "Like migration");
    await saveMapping(client, "likes", `${like.user_id}:${like.blog_id}`, "likes", id);
  }

  for (const subscriber of data.rows.newsletter_subscribers) {
    const email = subscriber.email.toLowerCase();
    const existing = await queryOne(client, "newsletter_subscribers", "id,email", [["email", email]], "Subscriber lookup");
    const id = existing?.id || stableUuid("subscriber", email);
    await assertUpsert(client, "newsletter_subscribers", {
      id, email, name: subscriber.name || "",
      subscribed_at: asIsoTimestamp(subscriber.created_at, "subscriber.created_at"),
      is_active: true
    }, `Subscriber migration for ${email}`);
    await saveMapping(client, "newsletter_subscribers", subscriber.id, "newsletter_subscribers", id);
  }

  for (const message of data.rows.contact_messages) {
    const id = stableUuid("contact-message", message.id);
    const existing = await queryOne(client, "contact_messages", "id", [["source_message_id", String(message.id)]], "Contact message lookup");
    const targetId = existing?.id || id;
    const { error } = await client.from("contact_messages").upsert({
      id: targetId,
      source_message_id: String(message.id),
      name: message.name,
      email: message.email,
      message: message.message,
      created_at: asIsoTimestamp(message.created_at, `contact message ${message.id}.created_at`)
    }, { onConflict: "id" });
    if (error) throw new Error(`Contact message migration for ${message.id} failed: ${error.message}`);
    await saveMapping(client, "contact_messages", message.id, "contact_messages", targetId);
  }

  const plans = new Map();
  for (const plan of data.rows.membership_plans) {
    const existing = await queryOne(client, "membership_plans", "id,slug", [["slug", plan.slug]], "Membership plan lookup");
    const id = existing?.id || stableUuid("membership-plan", plan.slug);
    await assertUpsert(client, "membership_plans", {
      id, slug: plan.slug, name: plan.name, price_inr: Number(plan.price_inr),
      currency: plan.currency, description: plan.description, annual_days: plan.annual_days,
      is_active: Boolean(plan.is_active), recommended: Boolean(plan.recommended),
      created_at: asIsoTimestamp(plan.created_at, `plan ${plan.slug}.created_at`)
    }, `Membership plan migration for ${plan.slug}`);
    await saveMapping(client, "membership_plans", plan.id, "membership_plans", id);
    plans.set(plan.id, id);
  }

  const features = new Map();
  for (const feature of data.rows.membership_features) {
    const existing = await queryOne(client, "membership_features", "id,slug", [["slug", feature.slug]], "Membership feature lookup");
    const id = existing?.id || stableUuid("membership-feature", feature.slug);
    await assertUpsert(client, "membership_features", {
      id, slug: feature.slug, name: feature.name, description: feature.description,
      minimum_plan: feature.minimum_plan, active: Boolean(feature.active),
      usage_limit: feature.usage_limit, reset_period: feature.reset_period,
      created_at: asIsoTimestamp(feature.created_at, `feature ${feature.slug}.created_at`)
    }, `Membership feature migration for ${feature.slug}`);
    await saveMapping(client, "membership_features", feature.id, "membership_features", id);
    features.set(feature.id, id);
  }

  for (const relation of data.rows.plan_features) {
    const planId = plans.get(relation.plan_id);
    const featureId = features.get(relation.feature_id);
    if (!planId || !featureId) throw new Error(`Plan feature ${relation.id} references a missing plan or feature.`);
    const existing = await queryOne(client, "plan_features", "id", [["plan_id", planId], ["feature_id", featureId]], "Plan feature lookup");
    const id = existing?.id || stableUuid("plan-feature", relation.id);
    await assertUpsert(client, "plan_features", { id, plan_id: planId, feature_id: featureId }, `Plan feature migration for ${relation.id}`, "plan_id,feature_id");
    await saveMapping(client, "plan_features", relation.id, "plan_features", id);
  }

  for (const membership of data.rows.user_memberships) {
    const userId = mappings.get(`user:${membership.user_id}`);
    const planId = plans.get(membership.plan_id);
    if (!userId || !planId) throw new Error(`Membership ${membership.id} references a missing user or plan.`);
    const id = stableUuid("user-membership", membership.id);
    await assertUpsert(client, "user_memberships", {
      id, user_id: userId, plan_id: planId, payment_id: membership.payment_id,
      order_id: membership.order_id,
      activation_date: asIsoTimestamp(membership.activation_date, `membership ${membership.id}.activation_date`),
      expiry_date: asIsoTimestamp(membership.expiry_date, `membership ${membership.id}.expiry_date`),
      membership_status: membership.membership_status, amount_paid: Number(membership.amount_paid),
      currency: membership.currency,
      created_at: asIsoTimestamp(membership.created_at, `membership ${membership.id}.created_at`),
      updated_at: asIsoTimestamp(membership.updated_at, `membership ${membership.id}.updated_at`)
    }, `Membership migration for ${membership.id}`);
    await saveMapping(client, "user_memberships", membership.id, "user_memberships", id);
  }

  for (const transaction of data.rows.payment_transactions) {
    const userId = mappings.get(`user:${transaction.user_id}`);
    const planId = plans.get(transaction.plan_id);
    if (!userId || !planId) throw new Error(`Payment transaction ${transaction.id} references a missing user or plan.`);
    const id = stableUuid("payment-transaction", transaction.id);
    const existing = await queryOne(client, "payment_transactions", "id,user_id,plan_id,amount", [["order_id", transaction.order_id]], "Payment transaction lookup");
    if (existing && (existing.user_id !== userId || existing.plan_id !== planId || Number(existing.amount) !== Number(transaction.amount))) {
      throw new Error(`Payment order ${transaction.order_id} conflicts with an existing transaction.`);
    }
    const targetId = existing?.id || id;
    await assertUpsert(client, "payment_transactions", {
      id: targetId, user_id: userId, plan_id: planId, payment_id: transaction.payment_id,
      order_id: transaction.order_id, payment_status: transaction.payment_status,
      provider: transaction.provider, amount: Number(transaction.amount),
      currency: transaction.currency, metadata: parseJson(transaction.metadata, {}, `payment ${transaction.id}.metadata`),
      created_at: asIsoTimestamp(transaction.created_at, `payment ${transaction.id}.created_at`),
      updated_at: asIsoTimestamp(transaction.updated_at, `payment ${transaction.id}.updated_at`)
    }, `Payment transaction migration for ${transaction.id}`);
    await saveMapping(client, "payment_transactions", transaction.id, "payment_transactions", targetId);
  }

  for (const event of data.rows.payment_webhook_events) {
    const existing = await queryOne(client, "payment_webhook_events", "id,event_id", [["event_id", event.event_id]], "Webhook event lookup");
    const id = existing?.id || stableUuid("payment-webhook-event", event.event_id);
    await assertUpsert(client, "payment_webhook_events", {
      id, event_id: event.event_id, provider: event.provider, event_type: event.event_type,
      payload: parseJson(event.payload, {}, `webhook ${event.event_id}.payload`),
      created_at: asIsoTimestamp(event.created_at, `webhook ${event.event_id}.created_at`)
    }, `Webhook event migration for ${event.event_id}`);
    await saveMapping(client, "payment_webhook_events", event.id, "payment_webhook_events", id);
  }

  for (const log of data.rows.membership_audit_logs) {
    const userId = log.user_id === null ? null : mappings.get(`user:${log.user_id}`);
    const planId = log.plan_id === null ? null : plans.get(log.plan_id);
    if (log.user_id !== null && !userId) throw new Error(`Audit log ${log.id} references a missing user.`);
    if (log.plan_id !== null && !planId) throw new Error(`Audit log ${log.id} references a missing plan.`);
    const id = stableUuid("membership-audit-log", log.id);
    await assertUpsert(client, "membership_audit_logs", {
      id, user_id: userId, plan_id: planId, action: log.action,
      reason: log.reason, details: log.details,
      created_at: asIsoTimestamp(log.created_at, `audit log ${log.id}.created_at`)
    }, `Audit log migration for ${log.id}`);
    await saveMapping(client, "membership_audit_logs", log.id, "membership_audit_logs", id);
  }

  const localBlogsById = new Map(data.rows.blogs.map((blog) => [String(blog.id), blog]));
  for (const sourceTable of ["legacy_imports", "legacy_import_records"]) {
    for (const legacy of data.rows[sourceTable]) {
      const userId = mappings.get(`user:${legacy.user_id}`);
      if (!userId) throw new Error(`Legacy import record references missing user ${legacy.user_id}.`);
      const sourceBlogId = String(legacy.blog_id);
      const blogId = sourceTable === "legacy_imports"
        ? blogs.get(sourceBlogId)
        : UUID_PATTERN.test(sourceBlogId) ? sourceBlogId : null;
      if (sourceTable === "legacy_imports" && !localBlogsById.has(sourceBlogId)) {
        throw new Error(`Legacy import record references missing local article ${sourceBlogId}.`);
      }
      const sourceId = `${legacy.user_id}:${legacy.source_id}`;
      const existing = await queryOne(client, "legacy_imports", "id", [
        ["source_table", sourceTable], ["user_id", userId], ["source_id", String(legacy.source_id)]
      ], "Legacy import lookup");
      const id = existing?.id || stableUuid("legacy-import", `${sourceTable}:${sourceId}`);
      await assertUpsert(client, "legacy_imports", {
        id, source_table: sourceTable, user_id: userId, source_id: String(legacy.source_id),
        source_blog_id: sourceBlogId, blog_id: blogId
      }, `Legacy import migration for ${sourceTable}/${sourceId}`);
      await saveMapping(client, sourceTable, sourceId, "legacy_imports", id);
    }
  }

  const reconciled = await verifyMappings(client, data.rows);
  return {
    mode: "apply",
    status: "completed",
    sourceCounts: data.counts,
    reconciled,
    media: { ...data.media, ...metrics },
    sessions: { sourceRows: data.sessionsExcluded, migrated: false }
  };
}

module.exports = {
  SOURCE_KEY,
  SOURCE_TABLES,
  stableUuid,
  imageExtension,
  safeLocalUploadPath,
  storageObjectPath,
  readDataImage,
  extractImageSources,
  sourceCounts,
  inventory,
  verifyBackup,
  runMigration
};
