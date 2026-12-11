"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { validateFrontendApi } = require("./build-frontend");

test("missing FRONTEND_API_URL is rejected on Vercel", () => {
  assert.throws(
    () => validateFrontendApi("", { VERCEL: "1" }),
    /Missing FRONTEND_API_URL/
  );
});

test("invalid FRONTEND_API_URL values are rejected", () => {
  assert.throws(
    () => validateFrontendApi("not-a-url", { VERCEL: "1" }),
    /Invalid FRONTEND_API_URL/
  );
  assert.throws(
    () => validateFrontendApi("https://api.example.com/api", { VERCEL: "1" }),
    /backend origin only/
  );
  assert.throws(
    () => validateFrontendApi("http://api.example.com", { VERCEL: "1" }),
    /must use HTTPS/
  );
  assert.throws(
    () => validateFrontendApi("http://localhost:3000", { VERCEL: "1" }),
    /localhost/
  );
});

test("valid HTTPS origins are normalized on Vercel", () => {
  assert.equal(
    validateFrontendApi("https://api.example.onrender.com/", { VERCEL: "1" }),
    "https://api.example.onrender.com"
  );
});

test("localhost is allowed for local builds", () => {
  assert.equal(
    validateFrontendApi("http://localhost:3000/", {}),
    "http://localhost:3000"
  );
});
