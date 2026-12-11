"use strict";

require("dotenv").config();

const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const bcrypt = require("bcryptjs");
const express = require("express");
const rateLimit = require("express-rate-limit");
const session = require("express-session");
const helmet = require("helmet");
const multer = require("multer");
const sanitizeHtml = require("sanitize-html");
const db = require("./Backend/config/database");
const supabase = require("./Backend/config/supabase");
const registerApiRoutes = require("./Backend/routes/api");
const { createSupabaseContent } = require("./Backend/services/supabase-content");
const { createPublicPages } = require("./Backend/services/public-pages");

const app = express();
const port = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === "production";
const uploadsDirectory = path.resolve(process.env.UPLOADS_PATH || path.join(__dirname, "Backend", "uploads"));
const frontendDirectory = path.join(__dirname, "Frontend");
const publicPagesDirectory = path.join(frontendDirectory, "pages");
const sessionSecret = process.env.SESSION_SECRET;

if (!sessionSecret || sessionSecret.length < 32) {
  throw new Error("SESSION_SECRET must contain at least 32 characters. Copy .env.example to .env and set a random value.");
}
if (isProduction && !supabase.configured) {
  throw new Error("Production requires SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, and SUPABASE_SECRET_KEY for email authentication.");
}
if (isProduction && (!process.env.PUBLIC_APP_URL || !process.env.BACKEND_PUBLIC_URL)) {
  throw new Error("Production requires PUBLIC_APP_URL (Vercel) and BACKEND_PUBLIC_URL (Render) for authentication redirects.");
}
if (isProduction && !process.env.FRONTEND_ORIGIN) {
  throw new Error("Production requires FRONTEND_ORIGIN so the Vercel site can make credentialed API requests.");
}

fs.mkdirSync(uploadsDirectory, { recursive: true });

class SQLiteSessionStore extends session.Store {
  get(sid, callback) {
    try {
      const row = db.prepare("SELECT sess, expires_at FROM sessions WHERE sid = ?").get(sid);
      if (!row) return callback(null, null);
      if (row.expires_at <= Date.now()) {
        db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
        return callback(null, null);
      }
      callback(null, JSON.parse(row.sess));
    } catch (error) {
      callback(error);
    }
  }

  set(sid, sess, callback = () => {}) {
    try {
      const expiresAt = sess.cookie?.expires
        ? new Date(sess.cookie.expires).getTime()
        : Date.now() + Number(sess.cookie?.maxAge || 14 * 24 * 60 * 60 * 1000);
      db.prepare(`
        INSERT INTO sessions (sid, sess, expires_at) VALUES (?, ?, ?)
        ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expires_at = excluded.expires_at
      `).run(sid, JSON.stringify(sess), expiresAt);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }

  touch(sid, sess, callback = () => {}) {
    this.set(sid, sess, callback);
  }

  destroy(sid, callback = () => {}) {
    try {
      db.prepare("DELETE FROM sessions WHERE sid = ?").run(sid);
      callback(null);
    } catch (error) {
      callback(error);
    }
  }
}

const sessionCleanup = setInterval(() => {
  db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(Date.now());
}, 60 * 60 * 1000);
sessionCleanup.unref();

class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const contentStore = supabase.adminClient ? createSupabaseContent(supabase.adminClient, ApiError, imageExtension) : null;
const useSupabaseContent = Boolean(contentStore) && process.env.NODE_ENV !== "test";
const publicSiteUrl = process.env.PUBLIC_APP_URL || `http://localhost:${port}`;
const publicPages = createPublicPages({
  siteUrl: publicSiteUrl,
  assetBaseUrl: process.env.BACKEND_PUBLIC_URL || publicSiteUrl
});

const asyncRoute = (handler) => (req, res, next) => {
  Promise.resolve(handler(req, res, next)).catch(next);
};

const publicUser = (user) => ({
  id: user.id,
  name: user.display_name,
  email: user.email,
  avatar: user.avatar_path,
  createdAt: user.created_at
});

const currentUser = (req) => {
  if (!req.session.userId || !req.session.supabaseAccessToken) throw new ApiError(401, "Please sign in to continue.");
  const user = db.prepare("SELECT id, email, display_name, avatar_path, created_at, supabase_user_id FROM users WHERE id = ?").get(req.session.userId);
  if (!user) throw new ApiError(401, "Your session has expired. Please sign in again.");
  return user;
};

const requireAuth = (req, res, next) => {
  try {
    req.user = currentUser(req);
    next();
  } catch (error) {
    next(error);
  }
};

const allowBrowserRequests = (req, res, next) => {
  const origin = req.get("origin");
  if (!origin) return next();

  try {
    const parsedOrigin = new URL(origin);
    const configuredOrigins = [
      process.env.FRONTEND_ORIGIN || "",
      process.env.PUBLIC_APP_URL || ""
    ].join(",");
    const allowedOrigins = configuredOrigins.split(",").map((value) => {
      try { return new URL(value.trim()).origin; } catch { return ""; }
    }).filter(Boolean);
    const sameOrigin = parsedOrigin.origin === `${req.protocol}://${req.get("host")}`;
    if (!sameOrigin && !allowedOrigins.includes(parsedOrigin.origin)) return next(new ApiError(403, "This website is not allowed to access the API."));
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Vary", "Origin");
    if (req.method === "OPTIONS") {
      res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", req.get("access-control-request-headers") || "Content-Type");
      return res.sendStatus(204);
    }
  } catch {
    return next(new ApiError(403, "Invalid request origin."));
  }
  return next();
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.mimetype)) {
      return callback(new ApiError(415, "Choose a JPG, PNG, or WebP image."));
    }
    callback(null, true);
  }
});

function imageExtension(buffer) {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return ".png";
  if (buffer.length >= 3 && buffer[0] === 255 && buffer[1] === 216 && buffer[2] === 255) return ".jpg";
  if (buffer.length >= 12 && buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP") return ".webp";
  return null;
}

function saveImage(file) {
  if (!file) return null;
  const extension = imageExtension(file.buffer);
  if (!extension) throw new ApiError(415, "The uploaded file is not a valid JPG, PNG, or WebP image.");
  const filename = `${crypto.randomUUID()}${extension}`;
  fs.writeFileSync(path.join(uploadsDirectory, filename), file.buffer, { flag: "wx" });
  return `/uploads/${filename}`;
}

function importLegacyContent(content) {
  const withUploadedImages = content.replace(
    /src=(["'])data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)\1/gi,
    (match, quote, type, encoded) => {
      try {
        const buffer = Buffer.from(encoded, "base64");
        if (buffer.length > 5 * 1024 * 1024) return 'src=""';
        const image = saveImage({ buffer, mimetype: `image/${type.toLowerCase()}` });
        return `src=${quote}${image}${quote}`;
      } catch {
        return 'src=""';
      }
    }
  );
  return sanitizeContent(withUploadedImages.slice(0, 200000));
}

function text(value, field, maxLength, { required = false } = {}) {
  if (typeof value !== "string") {
    if (required) throw new ApiError(400, `${field} is required.`);
    return "";
  }
  const normalized = value.trim();
  if (required && !normalized) throw new ApiError(400, `${field} is required.`);
  if (normalized.length > maxLength) throw new ApiError(400, `${field} must be ${maxLength} characters or fewer.`);
  return normalized;
}

function passwordInput(value, field) {
  if (typeof value !== "string" || !value.length) throw new ApiError(400, `${field} is required.`);
  if (value.length > 128) throw new ApiError(400, `${field} must be 128 characters or fewer.`);
  return value;
}

function normalizeEmail(value) {
  const email = text(value, "Email", 254, { required: true }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new ApiError(400, "Enter a valid email address.");
  return email;
}

function normalizeTags(value) {
  const items = Array.isArray(value) ? value : typeof value === "string" ? value.split(",") : [];
  return [...new Set(items.map((item) => String(item).trim().toLowerCase()).filter(Boolean))].slice(0, 12)
    .map((tag) => text(tag, "Tag", 32, { required: true }));
}

function normalizeImage(value) {
  const image = text(value, "Image", 300);
  if (!image) return null;
  if (/^\/uploads\/[a-f0-9-]+\.(?:png|jpe?g|webp)$/i.test(image)) return image;
  try {
    const url = new URL(image);
    if (url.protocol === "https:" || url.protocol === "http:") return url.href;
  } catch {
    throw new ApiError(400, "Image must be an uploaded image or a valid HTTP(S) URL.");
  }
  throw new ApiError(400, "Image must be an uploaded image or a valid HTTP(S) URL.");
}

function sanitizeContent(value) {
  const raw = text(value, "Content", 200000);
  if (!raw) return "";
  const content = sanitizeHtml(raw, {
    allowedTags: [
      "h1", "h2", "h3", "h4", "p", "br", "strong", "b", "em", "i", "u", "s",
      "blockquote", "ul", "ol", "li", "a", "img", "figure", "figcaption",
      "pre", "code", "hr", "div", "span"
    ],
    allowedAttributes: {
      a: ["href", "name", "target", "rel"],
      img: ["src", "alt", "title", "width", "height"],
      "*": ["class"]
    },
    allowedSchemes: ["http", "https", "mailto"],
    allowedSchemesByTag: { img: ["http", "https"] },
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", { rel: "noopener noreferrer", target: "_blank" }),
      img: (tagName, attributes) => ({
        tagName,
        attribs: { ...attributes, alt: String(attributes.alt || "").trim() || "Article image" }
      })
    }
  }).trim();
  if (!content) throw new ApiError(400, "Content must include readable text or supported formatting.");
  return content;
}

function sanitizeComment(value) {
  const raw = text(value, "Comment", 2000, { required: true });
  return text(sanitizeHtml(raw, { allowedTags: [], allowedAttributes: {} }), "Comment", 2000, { required: true });
}

function blogRow(row, viewerId = null) {
  return {
    id: row.id,
    slug: row.slug,
    title: row.title,
    description: row.description,
    content: row.content,
    coverImage: row.cover_image,
    category: row.category,
    tags: JSON.parse(row.tags || "[]"),
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    publishedAt: row.published_at,
    author: row.author_id ? {
      id: row.author_id,
      name: row.author_name,
      avatar: row.author_avatar
    } : undefined,
    likeCount: row.like_count || 0,
    commentCount: row.comment_count || 0,
    liked: Boolean(viewerId && row.liked_by_viewer)
  };
}

const blogSelect = `
  SELECT b.*,
    u.id AS author_id, u.display_name AS author_name, u.avatar_path AS author_avatar,
    (SELECT COUNT(*) FROM likes l WHERE l.blog_id = b.id) AS like_count,
    (SELECT COUNT(*) FROM comments c WHERE c.blog_id = b.id) AS comment_count,
    EXISTS(SELECT 1 FROM likes l WHERE l.blog_id = b.id AND l.user_id = ?) AS liked_by_viewer
  FROM blogs b
  JOIN users u ON u.id = b.user_id
`;

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Try again in 15 minutes." }
});
const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many contact messages. Please try again later." }
});

app.disable("x-powered-by");
// Render terminates HTTPS at its proxy. Trust its forwarded protocol so secure
// session cookies are correctly recognized behind the proxy.
if (isProduction) app.set("trust proxy", 1);
app.use(helmet({
  crossOriginEmbedderPolicy: false,
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      baseUri: ["'none'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"],
      formAction: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://checkout.razorpay.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://cdn.jsdelivr.net", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://cdn.jsdelivr.net", "https://fonts.gstatic.com", "data:"],
      imgSrc: ["'self'", "data:", "blob:", "https:"],
      connectSrc: ["'self'", "https:"],
      frameSrc: ["'self'", "https://api.razorpay.com", "https://checkout.razorpay.com"]
    }
  },
  referrerPolicy: { policy: "strict-origin-when-cross-origin" }
}));
app.use((req, res, next) => {
  if (!isProduction || req.get("x-forwarded-proto") === "https") return next();
  const baseUrl = req.path.startsWith("/api/") || req.path.startsWith("/uploads/")
    ? process.env.BACKEND_PUBLIC_URL
    : process.env.PUBLIC_APP_URL;
  if (!baseUrl) return next();
  return res.redirect(301, `${baseUrl.replace(/\/+$/, "")}${req.originalUrl}`);
});
app.use(express.json({
  limit: "1mb",
  verify(req, res, buffer) {
    if (req.originalUrl.split("?")[0] === "/api/membership/webhook") {
      req.rawBody = Buffer.from(buffer);
    }
  }
}));
app.use(express.urlencoded({ extended: false, limit: "1mb" }));
app.use(allowBrowserRequests);
app.use(session({
  name: "blog.sid",
  secret: sessionSecret,
  proxy: isProduction,
  store: new SQLiteSessionStore(),
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,
    sameSite: isProduction && process.env.FRONTEND_API_PROXY !== "true" ? "none" : "lax",
    secure: isProduction,
    maxAge: 14 * 24 * 60 * 60 * 1000
  }
}));

function csrfToken(req) {
  if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString("base64url");
  return req.session.csrfToken;
}

app.get("/api/csrf", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  const token = csrfToken(req);
  res.cookie("draftly.csrf", token, {
    httpOnly: false,
    sameSite: isProduction && process.env.FRONTEND_API_PROXY !== "true" ? "none" : "lax",
    secure: isProduction,
    maxAge: 14 * 24 * 60 * 60 * 1000,
    path: "/"
  });
  res.json({ csrfToken: token });
});

app.use("/api", (req, res, next) => {
  if (req.path === "/membership/webhook") return next();
  if (!["POST", "PUT", "PATCH", "DELETE"].includes(req.method)) return next();
  const supplied = req.get("x-csrf-token");
  const cookieToken = (req.headers.cookie || "")
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("draftly.csrf="))
    ?.slice("draftly.csrf=".length);
  const sessionToken = req.session.csrfToken;
  const validToken = sessionToken || cookieToken;
  if (!supplied || !validToken || supplied !== validToken) {
    return next(new ApiError(403, "Invalid or missing CSRF token."));
  }
  return next();
});

const sessionRefreshes = new Map();
app.use((req, res, next) => {
  const stored = req.session;
  if (!stored?.supabaseRefreshToken || !supabase.configured || stored.supabaseExpiresAt > Math.floor(Date.now() / 1000) + 120) return next();
  const key = req.sessionID;
  let refresh = sessionRefreshes.get(key);
  if (!refresh) {
    refresh = supabase.createAuthClient().auth.refreshSession({ refresh_token: stored.supabaseRefreshToken })
      .then(({ data, error }) => error ? null : data.session || null)
      .catch(() => null)
      .finally(() => sessionRefreshes.delete(key));
    sessionRefreshes.set(key, refresh);
  }
  refresh.then((authSession) => {
    if (!authSession) return stored.destroy((error) => error ? next(error) : next());
    stored.supabaseAccessToken = authSession.access_token;
    stored.supabaseRefreshToken = authSession.refresh_token;
    stored.supabaseExpiresAt = authSession.expires_at || Math.floor(Date.now() / 1000) + (authSession.expires_in || 3600);
    next();
  }).catch(next);
});

app.use("/uploads", express.static(uploadsDirectory, {
  dotfiles: "deny",
  index: false,
  maxAge: "7d",
  immutable: true
}));
app.use("/api", (req, res, next) => {
  res.setHeader("Cache-Control", "no-store, max-age=0");
  res.setHeader("Pragma", "no-cache");
  next();
});
app.use((req, res, next) => {
  let requestedPath;
  try {
    requestedPath = decodeURIComponent(req.path);
  } catch {
    return res.sendStatus(400);
  }
  if (
    /(?:^|\/)(?:data|node_modules|\.git)(?:\/|$)/i.test(requestedPath) ||
    /(?:^|\/)(?:server|db)\.js$/i.test(requestedPath) ||
    /(?:^|\/)(?:package(?:-lock)?\.json|README\.md|\.env(?:\..*)?)$/i.test(requestedPath) ||
    /\.(?:sqlite3?|db|log)$/i.test(requestedPath)
  ) {
    return res.sendStatus(404);
  }
  next();
});
for (const assetType of ["css", "js", "images"]) {
  app.use(`/${assetType}`, express.static(path.join(frontendDirectory, assetType), { dotfiles: "ignore", index: false }));
}

// Some Supabase URL configurations return the authorization code to the site
// root. Forward only known OAuth callback parameters before static index.html
// can consume the request.
app.get("/", (req, res, next) => {
  const callbackParams = new URLSearchParams();
  for (const key of ["code", "sb_flow_id", "error", "error_description", "error_code"]) {
    const value = req.query[key];
    if (typeof value === "string") callbackParams.set(key, value);
  }
  if (!callbackParams.has("code") && !callbackParams.has("error")) return next();
  return res.redirect(302, `/auth/callback?${callbackParams.toString()}`);
});

app.get("/", (req, res) => {
  const source = fs.readFileSync(path.join(publicPagesDirectory, "index.html"), "utf8");
  res.type("html").send(publicPages.renderHome(source));
});

app.get("/index.html", (req, res) => res.redirect(301, `/${req.url.slice("/index.html".length)}`));

async function getPublicListing({ query = "", category = "", tag = "", sort = "newest", page = 1 } = {}) {
  const limit = 12;
  if (useSupabaseContent) {
    const result = await contentStore.listBlogs({ page, limit, query, category, tag, sort });
    return { ...result, page, pages: result.pages || 0 };
  }
  const where = ["b.status = 'published'"];
  const values = [];
  if (query) {
    const match = `%${query.toLowerCase().replace(/[!%_]/g, "!$&")}%`;
    where.push("(lower(b.title) LIKE ? ESCAPE '!' OR lower(b.description) LIKE ? ESCAPE '!' OR lower(b.content) LIKE ? ESCAPE '!' OR lower(b.tags) LIKE ? ESCAPE '!')");
    values.push(match, match, match, match);
  }
  if (category) {
    where.push("lower(b.category) = lower(?)");
    values.push(category);
  }
  if (tag) {
    where.push("EXISTS (SELECT 1 FROM json_each(b.tags) WHERE lower(value) = ?)");
    values.push(tag.toLowerCase());
  }
  const whereSql = where.join(" AND ");
  const total = db.prepare(`SELECT COUNT(*) AS count FROM blogs b WHERE ${whereSql}`).get(...values).count;
  const orderBy = sort === "title-asc"
    ? "b.title COLLATE NOCASE ASC,b.id ASC"
    : sort === "title-desc"
      ? "b.title COLLATE NOCASE DESC,b.id DESC"
      : `COALESCE(b.published_at,b.created_at) ${sort === "oldest" ? "ASC" : "DESC"},b.id ${sort === "oldest" ? "ASC" : "DESC"}`;
  const rows = db.prepare(`
    SELECT b.id,b.slug,b.title,b.description,b.content,b.cover_image,b.category,b.tags,b.created_at,b.updated_at,b.published_at,
      u.id AS author_id,u.display_name AS author_name,u.avatar_path AS author_avatar
    FROM blogs b LEFT JOIN users u ON u.id = b.user_id
    WHERE ${whereSql}
    ORDER BY ${orderBy} LIMIT ? OFFSET ?
  `).all(...values, limit, (page - 1) * limit);
  const categories = db.prepare("SELECT DISTINCT category FROM blogs WHERE status = 'published' AND category != '' ORDER BY category").all().map((row) => row.category);
  const tags = db.prepare("SELECT DISTINCT value AS tag FROM blogs, json_each(blogs.tags) WHERE status = 'published' ORDER BY value").all().map((row) => row.tag);
  return {
    blogs: rows.map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      excerpt: row.description,
      content: row.content,
      coverImage: row.cover_image,
      category: row.category,
      tags: JSON.parse(row.tags || "[]"),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      publishedAt: row.published_at,
      author: { id: row.author_id, name: row.author_name || "Writer", avatar: row.author_avatar }
    })),
    categories,
    tags,
    total,
    page,
    pages: Math.ceil(total / limit)
  };
}

app.get("/blogs", asyncRoute(async (req, res) => {
  const query = text(typeof req.query.q === "string" ? req.query.q : "", "Search", 120);
  const category = text(typeof req.query.category === "string" ? req.query.category : "", "Category", 80);
  const tag = text(typeof req.query.tag === "string" ? req.query.tag : "", "Tag", 32).toLowerCase();
  const sort = ["title-asc", "title-desc", "oldest"].includes(req.query.sort) ? req.query.sort : "newest";
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const listing = await getPublicListing({ query, category, tag, sort, page });
  res.type("html").send(publicPages.renderExplore({ ...listing, query, category, tag, sort }));
}));

app.get("/blogs.html", (req, res) => {
  res.redirect(301, req.originalUrl.replace(/^\/blogs\.html/, "/blogs"));
});

function sendNotFound(res) {
  return res.status(404).sendFile(path.join(publicPagesDirectory, "404.html"));
}

app.get("/blog.html", asyncRoute(async (req, res, next) => {
  const rawId = typeof req.query.id === "string" ? req.query.id : "";
  if (useSupabaseContent) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(rawId)) {
      return next(new ApiError(400, "Invalid article."));
    }
    const blog = await contentStore.getBlog(rawId, { publicOnly: true });
    return res.redirect(301, `/blog/${encodeURIComponent(blog.slug)}`);
  }
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id < 1) return next(new ApiError(404, "Article not found."));
  const row = db.prepare("SELECT slug FROM blogs WHERE id = ? AND status = 'published'").get(id);
  if (!row) return next(new ApiError(404, "Article not found."));
  return res.redirect(301, `/blog/${encodeURIComponent(row.slug)}`);
}));

app.get("/blog/:slug", asyncRoute(async (req, res, _next) => {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(req.params.slug)) return sendNotFound(res);
  let blog;
  let related;
  if (useSupabaseContent) {
    try {
      blog = await contentStore.getBlogBySlug(req.params.slug);
      related = await contentStore.getRelated(blog);
    } catch (error) {
      if (error.status === 404) return sendNotFound(res);
      throw error;
    }
  } else {
    const row = db.prepare(`
      SELECT b.*,u.id AS author_id,u.display_name AS author_name,u.avatar_path AS author_avatar
      FROM blogs b LEFT JOIN users u ON u.id = b.user_id
      WHERE b.slug = ? AND b.status = 'published'
    `).get(req.params.slug);
    if (!row) return sendNotFound(res);
    blog = {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      content: row.content,
      coverImage: row.cover_image,
      category: row.category,
      tags: JSON.parse(row.tags || "[]"),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      publishedAt: row.published_at,
      author: { id: row.author_id, name: row.author_name || "Writer", avatar: row.author_avatar }
    };
    related = db.prepare(`
      SELECT slug,title FROM blogs
      WHERE status = 'published' AND id != ? AND category = ?
      ORDER BY published_at DESC LIMIT 3
    `).all(blog.id, blog.category).map((item) => item);
  }
  res.type("html").send(publicPages.renderArticle(blog, related));
}));

app.get("/sitemap.xml", asyncRoute(async (req, res) => {
  let blogs;
  if (useSupabaseContent) {
    blogs = await contentStore.listSitemapBlogs();
  } else {
    blogs = db.prepare("SELECT slug FROM blogs WHERE status = 'published' AND slug IS NOT NULL ORDER BY published_at DESC").all();
  }
  res.type("application/xml").send(publicPages.renderSitemap(blogs));
}));

app.get("/robots.txt", (req, res) => {
  res.type("text/plain").send(publicPages.renderRobots());
});

app.get("/404.html", (req, res) => {
  sendNotFound(res);
});

app.use(express.static(publicPagesDirectory, { dotfiles: "ignore", index: "index.html" }));
app.use("/api/contact", contactLimiter);

registerApiRoutes(app, {
  db, supabase, bcrypt, ApiError, asyncRoute, publicUser, requireAuth, upload, saveImage,
  importLegacyContent, imageExtension, text, passwordInput, normalizeEmail, normalizeTags,
  normalizeImage, sanitizeContent, sanitizeComment, blogRow, blogSelect, authLimiter, contentStore, useSupabaseContent
});

app.use("/api", (req, res, next) => next(new ApiError(404, "API endpoint not found.")));

app.use((req, res, next) => {
  if (req.path.startsWith("/api/")) return next(new ApiError(404, "API endpoint not found."));
  res.status(404).sendFile(path.join(publicPagesDirectory, "404.html"), (error) => {
    if (error && !res.headersSent) res.status(404).type("text").send("Page not found.");
  });
});

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error instanceof ApiError ? error.status : error.status || 500;
  if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
    return res.status(409).json({ error: "An account with that email already exists." });
  }
  if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "Images must be 5 MB or smaller." });
  }
  if (status >= 500 && !(error instanceof ApiError)) console.error(error);
  const message = error instanceof ApiError && status !== 500
    ? error.message
    : status >= 500
      ? "An unexpected server error occurred."
      : error.message;
  res.status(status).json({ error: message });
});

if (require.main === module) {
  const server = app.listen(port, "0.0.0.0", () => {
    console.log(`Draftly listening at http://localhost:${port}`);
  });
  server.on("error", (error) => {
    if (error.code === "EADDRINUSE") {
      console.error(`Port ${port} is already in use. Stop the process using it or set PORT to another available port.`);
    } else {
      console.error("Failed to start the Draftly server:", error);
    }
    process.exitCode = 1;
  });
}

module.exports = { app, db };
