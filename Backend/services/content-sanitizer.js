"use strict";

const sanitizeHtml = require("sanitize-html");

const ARTICLE_OPTIONS = {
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
};

function sanitizeArticleHtml(value) {
  return sanitizeHtml(String(value ?? ""), ARTICLE_OPTIONS).trim();
}

module.exports = { sanitizeArticleHtml };
