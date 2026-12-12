"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const test = require("node:test");
const { buildFrontend, resolvePublicOrigin, validateFrontendApi } = require("./build-frontend");

test("configured Vercel backend matches Render deployment configuration", () => {
  const vercel = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "vercel.json"), "utf8"),
  );
  const render = fs.readFileSync(
    path.join(__dirname, "..", "render.yaml"),
    "utf8",
  );
  const origin = "https://blogging-platform-zkur.onrender.com";
  assert.ok(
    vercel.rewrites.some((rewrite) =>
      rewrite.destination.startsWith(`${origin}/`),
    ),
  );
  assert.ok(render.includes(`value: ${origin}`));
  assert.equal(validateFrontendApi("", { VERCEL: "1" }), origin);
});

test("missing FRONTEND_API_URL uses the configured deployed Render origin on Vercel", () => {
  assert.equal(
    validateFrontendApi("", { VERCEL: "1" }),
    "https://blogging-platform-zkur.onrender.com",
  );
});

test("invalid FRONTEND_API_URL values are rejected", () => {
  assert.throws(
    () => validateFrontendApi("not-a-url", { VERCEL: "1" }),
    /Invalid FRONTEND_API_URL/,
  );
  assert.throws(
    () => validateFrontendApi("https://api.example.com/api", { VERCEL: "1" }),
    /backend origin only/,
  );
  assert.throws(
    () => validateFrontendApi("http://api.example.com", { VERCEL: "1" }),
    /must use HTTPS/,
  );
  assert.throws(
    () => validateFrontendApi("http://localhost:3000", { VERCEL: "1" }),
    /localhost/,
  );
});

test("valid HTTPS origins are normalized on Vercel", () => {
  assert.equal(
    validateFrontendApi("https://api.example.onrender.com/", { VERCEL: "1" }),
    "https://api.example.onrender.com",
  );
});

test("explicit Vercel environment values override the deployment default", () => {
  assert.equal(
    validateFrontendApi("https://api-preview.example.com/", { VERCEL: "1" }),
    "https://api-preview.example.com",
  );
});

test("localhost is allowed for local builds", () => {
  assert.equal(
    validateFrontendApi("http://localhost:3000/", {}),
    "http://localhost:3000",
  );
});

test("missing local environment value remains same-origin", () => {
  assert.equal(validateFrontendApi("", {}), "");
});

test("public site origin is derived from Vercel deployment metadata and validated", () => {
  assert.equal(resolvePublicOrigin({ VERCEL_URL: "draftly-preview.vercel.app" }), "https://draftly-preview.vercel.app");
  assert.equal(resolvePublicOrigin({ PUBLIC_APP_URL: "https://draftly.example/" }), "https://draftly.example");
  assert.equal(resolvePublicOrigin({ PUBLIC_APP_URL: "http://localhost:3000" }), "http://localhost:3000");
  assert.throws(() => resolvePublicOrigin({ VERCEL: "1", PUBLIC_APP_URL: "https://localhost" }), /Invalid PUBLIC_APP_URL/);
  assert.throws(() => resolvePublicOrigin({ PUBLIC_APP_URL: "https://draftly.example/blogs" }), /HTTPS production origin/);
});

test("build writes absolute canonical and social image URLs when a site origin is available", () => {
  const output = fs.mkdtempSync(path.join(os.tmpdir(), "draftly-build-"));
  try {
    buildFrontend({
      FRONTEND_API_URL: "https://api.example.onrender.com",
      PUBLIC_APP_URL: "https://draftly.example"
    }, output);

    const html = fs.readFileSync(path.join(output, "index.html"), "utf8");
    assert.match(html, /<link rel="canonical" href="https:\/\/draftly\.example\/">/);
    assert.match(html, /<meta property="og:url" content="https:\/\/draftly\.example\/">/);
    assert.match(html, /<meta property="og:image" content="https:\/\/draftly\.example\/images\/1\.jpg">/);
    assert.match(html, /<meta name="twitter:image" content="https:\/\/draftly\.example\/images\/1\.jpg">/);
    assert.equal(JSON.parse(fs.readFileSync(path.join(output, "runtime-config.json"), "utf8")).apiBaseUrl, "https://api.example.onrender.com");
  } finally {
    fs.rmSync(output, { recursive: true, force: true });
  }
});
