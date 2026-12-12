"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const { sanitizeArticleHtml } = require("../services/content-sanitizer");

test("article HTML keeps supported formatting and removes scripts and unsafe attributes", () => {
  const result = sanitizeArticleHtml(
    '<p onclick="alert(1)">Keep this text</p><script>alert(1)</script><img src="x" onerror="alert(1)"><a href="javascript:alert(1)">Safe link</a>'
  );

  assert.match(result, /<p>Keep this text<\/p>/);
  assert.doesNotMatch(result, /<script|alert\(1\)|onclick=|onerror=|javascript:/i);
  assert.match(result, /<a rel="noopener noreferrer" target="_blank">Safe link<\/a>/);
});
