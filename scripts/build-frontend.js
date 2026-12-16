"use strict";

const fs = require("node:fs");
const path = require("node:path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });

const root = path.resolve(__dirname, "..");
const source = path.join(root, "Frontend");
// Build output must be anchored to this repository, not whichever directory
// the deploy runner happens to use as its current working directory.
const defaultOutput = path.resolve(__dirname, "..", "dist");
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);
const VERCEL_BACKEND_ORIGIN = "https://blogging-platform-zkur.onrender.com";
const requiredOutput = [
  "index.html",
  "css/style.css",
  "css/draftly-v2.css",
  "js/api.js",
  "js/platform.js",
  "images/1.jpg",
  "404.html",
  "site.webmanifest",
  "runtime-config.json",
];

function validateFrontendApi(value, env = process.env) {
  const raw =
    String(value || "").trim() || (env.VERCEL ? VERCEL_BACKEND_ORIGIN : "");
  if (!raw) return "";

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    throw new Error(
      "Invalid FRONTEND_API_URL: expected an absolute origin such as https://api.example.onrender.com, without /api, a path, query string or fragment.",
    );
  }
  if (parsed.username || parsed.password) {
    throw new Error("Invalid FRONTEND_API_URL: credentials are not allowed.");
  }
  if (parsed.pathname !== "/" || parsed.search || parsed.hash) {
    throw new Error(
      "Invalid FRONTEND_API_URL: use the backend origin only, for example https://api.example.onrender.com (no path, /api suffix, query or fragment).",
    );
  }
  const isLocal = LOCAL_HOSTS.has(parsed.hostname);
  if (env.VERCEL && isLocal) {
    throw new Error(
      "Invalid FRONTEND_API_URL for Vercel: localhost is allowed only for local development; set the deployed Render HTTPS origin.",
    );
  }
  if (parsed.protocol !== "https:" && !isLocal) {
    throw new Error(
      "Invalid FRONTEND_API_URL: production backend origins must use HTTPS.",
    );
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(
      "Invalid FRONTEND_API_URL: only HTTP for localhost or HTTPS for production is supported.",
    );
  }
  return parsed.origin;
}

function resolvePublicOrigin(env = process.env) {
  const configured = String(
    env.PUBLIC_APP_URL ||
      (env.VERCEL_PROJECT_PRODUCTION_URL && `https://${env.VERCEL_PROJECT_PRODUCTION_URL}`) ||
      (env.VERCEL_URL && `https://${env.VERCEL_URL}`) ||
      "",
  ).trim();
  if (!configured) return "";

  let parsed;
  try {
    parsed = new URL(configured);
  } catch {
    throw new Error("Invalid PUBLIC_APP_URL: provide an absolute site origin.");
  }
  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(parsed.hostname);
  if (
    (env.VERCEL && isLocal) ||
    (parsed.protocol !== "https:" && !(isLocal && !env.VERCEL && parsed.protocol === "http:")) ||
    parsed.username ||
    parsed.password ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error("Invalid PUBLIC_APP_URL: provide an HTTPS production origin or a local development origin, without credentials, path, query, or fragment.");
  }
  return parsed.origin;
}

function buildFrontend(env = process.env, output = defaultOutput) {
  console.log(`[build] working directory: ${process.cwd()}`);
  console.log(`[build] repository root: ${root}`);
  console.log(`[build] absolute output directory: ${output}`);

  if (env.VERCEL && path.resolve(process.cwd()) !== root) {
    throw new Error(
      `Set Vercel Root Directory to the repository root (${root}); build ran from ${process.cwd()}.`,
    );
  }

  const hasExplicitApiUrl =
    typeof env.FRONTEND_API_URL === "string" &&
    Boolean(env.FRONTEND_API_URL.trim());
  console.log(
    `[build] FRONTEND_API_URL: ${hasExplicitApiUrl ? "provided" : "not provided"}${env.VERCEL && !hasExplicitApiUrl ? " (using configured Render origin)" : ""}`,
  );
  const configuredApi = validateFrontendApi(env.FRONTEND_API_URL, env);
  const publicOrigin = resolvePublicOrigin(env);

  // Clear only the output directory before copying; nothing removes dist after build.
  fs.rmSync(output, { recursive: true, force: true });
  fs.mkdirSync(output, { recursive: true });
  fs.cpSync(path.join(source, "pages"), output, { recursive: true });
  for (const directory of ["css", "js", "images"]) {
    fs.cpSync(path.join(source, directory), path.join(output, directory), {
      recursive: true,
    });
  }
  fs.writeFileSync(
    path.join(output, "runtime-config.json"),
    JSON.stringify({ apiBaseUrl: configuredApi, apiProxy: Boolean(env.VERCEL) }) + "\n",
  );

  for (const filename of fs
    .readdirSync(output)
    .filter((entry) => entry.endsWith(".html"))) {
    const filePath = path.join(output, filename);
    let html = fs.readFileSync(filePath, "utf8");
    const title =
      html
        .match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
        ?.replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim() || "Draftly";
    const description =
      html.match(
        /<meta[^>]*name=["']description["'][^>]*content=["']([^"']*)["'][^>]*>/i,
      )?.[1] || "Write and publish stories with Draftly.";
    const canonicalPath = filename === "index.html" ? "/" : `/${filename}`;
    const canonicalUrl = publicOrigin ? new URL(canonicalPath, publicOrigin).href : canonicalPath;
    const socialImageUrl = publicOrigin ? `${publicOrigin}/images/1.jpg` : "/images/1.jpg";
    const escapeAttribute = (value) =>
      value
        .replace(/&/g, "&amp;")
        .replace(/"/g, "&quot;")
        .replace(/</g, "&lt;");
    const dynamicHeadTags = [
      [/<link\s+rel=["']canonical["'][^>]*>/i, `<link rel="canonical" href="${canonicalUrl}">`],
      [/<meta\s+property=["']og:url["'][^>]*>/i, `<meta property="og:url" content="${canonicalUrl}">`],
      [/<meta\s+property=["']og:image["'][^>]*>/i, `<meta property="og:image" content="${socialImageUrl}">`],
      [/<meta\s+name=["']twitter:image["'][^>]*>/i, `<meta name="twitter:image" content="${socialImageUrl}">`]
    ];
    for (const [pattern, tag] of dynamicHeadTags) {
      if (pattern.test(html)) html = html.replace(pattern, tag);
    }
    const socialTags = [
      `<link rel="canonical" href="${canonicalUrl}">`,
      `<meta property="og:title" content="${escapeAttribute(title)}">`,
      `<meta property="og:description" content="${escapeAttribute(description)}">`,
      `<meta property="og:url" content="${canonicalUrl}">`,
      `<meta property="og:image" content="${socialImageUrl}">`,
      '<meta property="og:type" content="website">',
      '<meta name="twitter:card" content="summary_large_image">',
      `<meta name="twitter:title" content="${escapeAttribute(title)}">`,
      `<meta name="twitter:description" content="${escapeAttribute(description)}">`,
      `<meta name="twitter:image" content="${socialImageUrl}">`,
    ].filter((tag) => {
      if (tag.startsWith('<link rel="canonical"'))
        return !/<link rel=["']canonical["']/i.test(html);
      if (tag.startsWith('<meta property="og:title"'))
        return !/<meta property=["']og:title["']/i.test(html);
      if (tag.startsWith('<meta property="og:description"'))
        return !/<meta property=["']og:description["']/i.test(html);
      if (tag.startsWith('<meta property="og:url"'))
        return !/<meta property=["']og:url["']/i.test(html);
      if (tag.startsWith('<meta property="og:image"'))
        return !/<meta property=["']og:image["']/i.test(html);
      if (tag.startsWith('<meta property="og:type"'))
        return !/<meta property=["']og:type["']/i.test(html);
      if (tag.startsWith('<meta name="twitter:card"'))
        return !/<meta name=["']twitter:card["']/i.test(html);
      if (tag.startsWith('<meta name="twitter:title"'))
        return !/<meta name=["']twitter:title["']/i.test(html);
      if (tag.startsWith('<meta name="twitter:description"'))
        return !/<meta name=["']twitter:description["']/i.test(html);
      return !/<meta name=["']twitter:image["']/i.test(html);
    });
    const pwaLinks = [
      '<link rel="manifest" href="/site.webmanifest">',
      '<link rel="apple-touch-icon" href="/images/draftly-icon.svg">',
    ]
      .filter((link) => !html.includes(link))
      .join("\n  ");
    
    // Add Vercel Speed Insights script
    const speedInsightsScript = env.VERCEL && !html.includes('/_vercel/speed-insights/script.js')
      ? '<script>\n    window.si = window.si || function () { (window.siq = window.siq || []).push(arguments); };\n  </script>\n  <script defer src="/_vercel/speed-insights/script.js"></script>'
      : '';
    
    const headAdditions = [...socialTags, pwaLinks, speedInsightsScript]
      .filter(Boolean)
      .join("\n  ");
    if (headAdditions && /<\/head>/i.test(html))
      html = html.replace(/<\/head>/i, `  ${headAdditions}\n</head>`);
    fs.writeFileSync(filePath, html);
  }

  const missing = [];
  for (const relativePath of requiredOutput) {
    const exists = fs.existsSync(path.join(output, relativePath));
    console.log(
      `[build] ${exists ? "OK" : "MISSING"}: ${path.join(output, relativePath)}`,
    );
    if (!exists) missing.push(relativePath);
  }
  if (missing.length) {
    throw new Error(
      `Frontend build output is incomplete at ${output}. Missing: ${missing.join(", ")}`,
    );
  }

  console.log(
    `Frontend built to ${output}${configuredApi ? ` with API ${new URL(configuredApi).origin}` : " using same-origin API paths"}.`,
  );
}

if (require.main === module) {
  buildFrontend();
}

module.exports = { validateFrontendApi, resolvePublicOrigin, buildFrontend };
