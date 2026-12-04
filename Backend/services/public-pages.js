"use strict";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    "\"": "&quot;",
    "'": "&#39;"
  })[character]);
}

function plainText(value) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function truncate(value, limit) {
  const text = plainText(value);
  return text.length > limit ? `${text.slice(0, limit - 1).trimEnd()}…` : text;
}

function isoDate(value) {
  const date = new Date(value || Date.now());
  return Number.isNaN(date.getTime()) ? new Date().toISOString() : date.toISOString();
}

function readTime(blog) {
  const words = plainText(blog.content || blog.excerpt || blog.description).split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 220));
}

function createPublicPages({ siteUrl, assetBaseUrl }) {
  let publicUrl;
  let assetUrl;
  try {
    publicUrl = new URL(siteUrl);
    assetUrl = new URL(assetBaseUrl || publicUrl.origin);
  } catch {
    throw new Error("A public site URL is required to render SEO pages.");
  }
  if (!["http:", "https:"].includes(publicUrl.protocol) || !["http:", "https:"].includes(assetUrl.protocol)) {
    throw new Error("Public site and asset URLs must use HTTP or HTTPS.");
  }
  const origin = publicUrl.origin;
  const assetOrigin = assetUrl.origin;

  function imageUrl(value) {
    if (!value) return `${origin}/images/draftly-icon.svg`;
    if (/^\/uploads\//.test(value)) return `${assetOrigin}${value}`;
    if (URL.canParse(value)) {
      const parsed = new URL(value);
      if (["http:", "https:"].includes(parsed.protocol)) return parsed.href;
    }
    return `${origin}/images/draftly-icon.svg`;
  }

  function head({ title, description, canonical, image, type = "website", robots = "index,follow", jsonLd }) {
    const safeTitle = escapeHtml(truncate(title, 59));
    const safeDescription = escapeHtml(truncate(description, 159));
    const safeCanonical = escapeHtml(canonical);
    const safeImage = escapeHtml(image);
    const schema = jsonLd ? JSON.stringify(jsonLd).replace(/</g, "\\u003c") : "";
    return `<meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${safeTitle}</title>
  <meta name="description" content="${safeDescription}">
  <meta name="robots" content="${robots}">
  <link rel="canonical" href="${safeCanonical}">
  <meta name="theme-color" content="#FFFEF0">
  <meta property="og:title" content="${safeTitle}">
  <meta property="og:description" content="${safeDescription}">
  <meta property="og:image" content="${safeImage}">
  <meta property="og:url" content="${safeCanonical}">
  <meta property="og:type" content="${type}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${safeTitle}">
  <meta name="twitter:description" content="${safeDescription}">
  <meta name="twitter:image" content="${safeImage}">
  <link rel="icon" href="${origin}/images/draftly-icon.svg" type="image/svg+xml">
  <link rel="manifest" href="${origin}/site.webmanifest">
  <link rel="stylesheet" href="${origin}/css/styles.css">
  ${jsonLd ? `<script type="application/ld+json">${schema}</script>` : ""}`;
  }

  function renderHome(source) {
    const canonical = `${origin}/`;
    const jsonLd = [
      { "@context": "https://schema.org", "@type": "WebSite", name: "Draftly", url: canonical },
      {
        "@context": "https://schema.org",
        "@type": "Organization",
        name: "Draftly",
        url: canonical,
        logo: `${origin}/images/draftly-icon.svg`
      }
    ];
    const tags = head({
      title: "Free Blogging Platform for Creators | Draftly",
      description: "Write and publish blogs online for free with Draftly, a calm blogging platform for creators. Learn blog kaise likhe and free blog banaye.",
      canonical,
      image: `${origin}/images/draftly-icon.svg`,
      jsonLd
    })
      .replace(/<meta charset="[^"]*">\s*/i, "")
      .replace(/<meta name="viewport"[^>]*>\s*/i, "")
      .replace(new RegExp(`<link rel="stylesheet" href="${origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/css/styles\\.css">\\s*`), "")
      .replace(new RegExp(`<link rel="icon" href="${origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}/images/draftly-icon\\.svg" type="image/svg\\+xml">\\s*`), "");
    const cleanedSource = source
      .replace(/<title>[\s\S]*?<\/title>/i, "")
      .replace(/<meta name="description"[^>]*>\s*/gi, "")
      .replace(/<meta name="theme-color"[^>]*>\s*/gi, "")
      .replace(/<meta property="og:[^"]*"[^>]*>\s*/gi, "")
      .replace(/<meta name="twitter:[^"]*"[^>]*>\s*/gi, "")
      .replace(/<link rel="canonical"[^>]*>\s*/gi, "")
      .replace(/<link rel="manifest"[^>]*>\s*/gi, "")
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>\s*/gi, "");
    return cleanedSource.replace(/<\/head>/i, `${tags}\n</head>`);
  }

  function renderExplore({ blogs, categories, tags = [], query, category, tag, sort, page, pages, total }) {
    const queryString = new URLSearchParams();
    if (query) queryString.set("q", query);
    if (category) queryString.set("category", category);
    if (tag) queryString.set("tag", tag);
    if (sort && sort !== "newest") queryString.set("sort", sort);
    const currentQuery = queryString.toString();
    const cards = blogs.map((blog) => {
      const cover = imageUrl(blog.coverImage || blog.cover_url);
      const description = blog.excerpt || blog.description || plainText(blog.content);
      const tags = Array.isArray(blog.tags) && blog.tags.length
        ? `<div class="tags">${blog.tags.slice(0, 4).map((tag) => `<span>#${escapeHtml(tag)}</span>`).join("")}</div>`
        : "";
      return `<article class="blog-card">
        <a class="blog-card-link" href="/blog/${encodeURIComponent(blog.slug)}" aria-label="Read ${escapeHtml(blog.title)}">
          <div class="blog-media"><img class="blog-cover" src="${escapeHtml(cover)}" alt="${escapeHtml(blog.title)}" width="1200" height="675" loading="lazy" decoding="async"></div>
          <div class="blog-content">
            <span class="blog-category">${escapeHtml(blog.category || "Story")}</span>
            <h2 class="blog-title">${escapeHtml(blog.title)}</h2>
            <p class="blog-meta">${escapeHtml(blog.author?.name || "Writer")} · ${readTime(blog)} min read</p>
            <p class="blog-excerpt">${escapeHtml(truncate(description, 180))}</p>
            ${tags}
            <span class="blog-read-link">Read story →</span>
          </div>
        </a>
      </article>`;
    }).join("");
    const listing = cards || `<div class="empty-state"><h2>${query || category || tag ? "No articles found" : "No published articles yet"}</h2><p>${query || category || tag ? "Try another search or filter." : "Check back soon for stories from Draftly creators."}</p><a class="btn-primary" href="/signup.html">Start your first blog</a></div>`;
    const categoryOptions = ["", ...categories].map((item) =>
      `<option value="${escapeHtml(item)}"${item === category ? " selected" : ""}>${escapeHtml(item || "All categories")}</option>`
    ).join("");
    const tagOptions = ["", ...tags].map((item) =>
      `<option value="${escapeHtml(item)}"${item === tag ? " selected" : ""}>${escapeHtml(item || "All tags")}</option>`
    ).join("");
    const sortOptions = [["newest", "Newest"], ["oldest", "Oldest"], ["title-asc", "Title A-Z"], ["title-desc", "Title Z-A"]]
      .map(([value, label]) => `<option value="${value}"${sort === value ? " selected" : ""}>${label}</option>`).join("");
    const pagination = pages > 1
      ? `<nav class="pagination" aria-label="Blog pages">${page > 1 ? `<a href="/blogs?${currentQuery}${currentQuery ? "&" : ""}page=${page - 1}">Previous</a>` : ""}<span>Page ${page} of ${pages}</span>${page < pages ? `<a href="/blogs?${currentQuery}${currentQuery ? "&" : ""}page=${page + 1}">Next</a>` : ""}</nav>`
      : "";
    const featured = blogs[0] ? `<a class="featured-blog-card" href="/blog/${encodeURIComponent(blogs[0].slug)}"><div class="featured-blog-art"><div class="featured-blog-media"><img src="${escapeHtml(imageUrl(blogs[0].coverImage || blogs[0].cover_url))}" alt="" width="1200" height="675" loading="lazy" decoding="async"></div></div><div class="featured-blog-copy"><small>FEATURED ON DRAFTLY</small><span class="featured-blog-category">${escapeHtml(blogs[0].category || "Featured story")}</span><strong>${escapeHtml(blogs[0].title)}</strong><span>${escapeHtml(truncate(blogs[0].excerpt || blogs[0].description, 180))}</span><span class="featured-blog-meta">${escapeHtml(blogs[0].author?.name || "Writer")} · ${readTime(blogs[0])} min read</span><b>Read full story →</b></div></a>` : "";
    const tagLinks = tags.length
      ? tags.slice(0, 14).map((item) => `<a class="tag-filter" href="/blogs?tag=${encodeURIComponent(item)}">${escapeHtml(item)}</a>`).join("")
      : "<p>Tags will appear as articles are published.</p>";
    const readAverage = blogs.length ? Math.round(blogs.reduce((sum, blog) => sum + readTime(blog), 0) / blogs.length) : 0;
    const canonical = `${origin}/blogs`;
    const metaDescription = "Explore published stories, writing guides, and creator insights on Draftly, a free blogging platform for creators.";
    return `<!doctype html>
<html lang="en"><head>${head({ title: "Explore Blogs | Draftly", description: metaDescription, canonical, image: `${origin}/images/draftly-icon.svg` })}</head>
<body><a href="#mainContent" class="skip-link">Skip to main content</a>
<header class="navbar"><a class="draftly-wordmark" href="/" aria-label="Draftly home"><span>Draftly</span></a><button class="hamburger" type="button" aria-controls="publicNav" aria-expanded="false" aria-label="Toggle navigation">☰</button><nav class="nav-links" id="publicNav" aria-label="Main navigation"><a href="/blogs" aria-current="page">Explore Blogs</a><a href="/dashboard.html">Dashboard</a><a class="write-entry" href="/editor.html">Write</a></nav><ul class="auth-links" id="authArea"><li><a href="/login.html" class="login-btn">Login</a></li></ul></header>
<main class="page-wrap blogs-page" id="mainContent">
  <section class="hero blogs-hero"><h1>Explore blogs from Draftly creators</h1><p>Browse practical stories, writing guides, and ideas from the community.</p>
    <div class="meta-stats" aria-label="Article statistics"><div class="meta-card"><strong>${total}</strong><span>Total posts</span></div><div class="meta-card"><strong>${tags.length}</strong><span>Active tags</span></div><div class="meta-card"><strong>${readAverage} min</strong><span>Avg read time</span></div></div>
    <form class="filter-bar" action="/blogs" method="get" role="search"><div class="filter-field"><label for="searchInput">Search articles</label><input id="searchInput" name="q" type="search" value="${escapeHtml(query)}" placeholder="Search title, content, or tags"></div><div class="filter-field"><label for="categorySelect">Category</label><select id="categorySelect" name="category">${categoryOptions}</select></div><div class="filter-field"><label for="tagSelect">Tag</label><select id="tagSelect" name="tag">${tagOptions}</select></div><div class="filter-field"><label for="sortSelect">Sort</label><select id="sortSelect" name="sort">${sortOptions}</select></div><div class="filter-actions"><button class="clear-btn" type="submit">Search blogs</button><a class="clear-btn clear-filters" href="/blogs">Clear</a></div></form>
  </section>
  ${featured}
  <section class="layout blogs-layout"><article class="blogs-results" aria-labelledby="publishedHeading"><div class="blogs-results-heading"><h2 id="publishedHeading">Published articles</h2><p role="status">${total} article${total === 1 ? "" : "s"}</p></div><div class="blog-grid">${listing}</div>${pagination}<section class="article-featured-method"><h2>How we feature articles</h2><ul class="feature-criteria"><li>Clear, useful titles that set reader expectations.</li><li>Practical ideas supported by examples and detail.</li><li>Readable structure that respects the reader’s time.</li></ul></section></article>
    <aside class="sidebar blogs-support" aria-label="Writing resources"><section class="sidebar-card"><h2>Build your writing habit</h2><p>Open a focused workspace and turn your next idea into a story.</p><a class="btn btn-primary" href="/editor.html">Write</a></section><section class="sidebar-card"><h2>Top Tags</h2><div class="tag-cloud">${tagLinks}</div></section><section class="sidebar-card"><h2>Helpful article cues</h2><ul class="court-list"><li>Title promises one clear outcome.</li><li>At least 3 practical takeaways.</li><li>Readable structure with headings.</li></ul></section></aside>
  </section>
  <p><a href="/">Discover Draftly, a free blogging platform for creators</a></p>
</main>
<footer class="site-footer shared-footer"><div class="footer-top"><div class="footer-col brand-col"><a class="draftly-wordmark" href="/"><span>Draftly</span></a><p>Draft it. Publish it. Grow it.</p></div><div class="footer-col"><h2>Explore</h2><a href="/blogs">All blogs</a><a href="/signup.html">Create an account</a></div></div><div class="footer-bottom"><p>© 2026 Draftly</p></div></footer>
<script src="${origin}/js/platform.js" defer></script></body></html>`;
  }

  function renderArticle(blog, related) {
    const canonical = `${origin}/blog/${encodeURIComponent(blog.slug)}`;
    const description = blog.description || blog.excerpt || plainText(blog.content);
    const image = imageUrl(blog.coverImage || blog.cover_url);
    const articleContent = String(blog.content || "").replace(
      /(\bsrc\s*=\s*["'])\/uploads\//gi,
      `$1${assetOrigin}/uploads/`
    );
    const published = isoDate(blog.publishedAt || blog.published_at || blog.createdAt);
    const modified = isoDate(blog.updatedAt || blog.updated_at || published);
    const jsonLd = {
      "@context": "https://schema.org",
      "@type": "BlogPosting",
      headline: blog.title,
      description: truncate(description, 159),
      author: { "@type": "Person", name: blog.author?.name || "Draftly creator" },
      datePublished: published,
      dateModified: modified,
      image: [image],
      mainEntityOfPage: canonical,
      url: canonical,
      publisher: { "@type": "Organization", name: "Draftly", logo: { "@type": "ImageObject", url: `${origin}/images/draftly-icon.svg` } }
    };
    const relatedLinks = related.map((item) => `<li><a href="/blog/${encodeURIComponent(item.slug)}">${escapeHtml(item.title)}</a></li>`).join("");
    const cover = blog.coverImage || blog.cover_url
      ? `<img class="article-cover" src="${escapeHtml(image)}" alt="Cover image for ${escapeHtml(blog.title)}" width="1200" height="675" fetchpriority="high">`
      : "";
    return `<!doctype html>
<html lang="en"><head>${head({ title: `${blog.title} | Draftly`, description, canonical, image, type: "article", jsonLd })}<link rel="stylesheet" href="${origin}/css/blog-details.css"></head>
<body><a href="#mainContent" class="skip-link">Skip to main content</a>
<header class="navbar"><a class="draftly-wordmark" href="/" aria-label="Draftly home"><span>Draftly</span></a><button class="hamburger" type="button" aria-controls="articleNav" aria-expanded="false" aria-label="Toggle navigation">☰</button><nav class="nav-links" id="articleNav" aria-label="Main navigation"><a href="/blogs">Explore Blogs</a><a href="/dashboard.html">Dashboard</a><a class="write-entry" href="/editor.html">Write</a></nav><ul class="auth-links" id="authArea"><li><a href="/login.html" class="login-btn">Login</a></li></ul></header>
<main class="article-page" id="mainContent"><article class="blog-view" id="blog" data-blog-id="${escapeHtml(blog.id)}">
  <button class="export" type="button" aria-label="Export article as PDF"><span aria-hidden="true">↓</span><span>Export PDF</span></button>
  <div class="article-print-content">${cover}<h1 class="article-title">${escapeHtml(blog.title)}</h1>
    <div class="meta"><a class="meta-item" href="/profile.html?user=${encodeURIComponent(blog.author?.id || "")}">${escapeHtml(blog.author?.name || "Writer")}</a><time class="meta-item" datetime="${escapeHtml(published)}">${new Date(published).toLocaleDateString()}</time><span class="meta-item">${readTime(blog)} min read</span></div>
    <div class="content">${articleContent}</div>
  </div>
  <nav class="article-internal-links" aria-label="Related reading"><a href="/blogs">Explore more blogs</a>${relatedLinks ? `<h2>More to explore</h2><ul>${relatedLinks}</ul>` : ""}</nav>
</article></main>
<footer class="site-footer shared-footer"><div class="footer-top"><div class="footer-col brand-col"><a class="draftly-wordmark" href="/"><span>Draftly</span></a><p>Draft it. Publish it. Grow it.</p></div><div class="footer-col"><h2>Explore</h2><a href="/blogs">Explore Blogs</a><a href="/signup.html">Create an account</a></div></div><div class="footer-bottom"><p>© 2026 Draftly</p></div></footer>
<script src="${origin}/js/api.js"></script><script src="${origin}/js/platform.js"></script><script src="${origin}/js/blog-page.js"></script></body></html>`;
  }

  function renderSitemap(blogs) {
    const entries = [`${origin}/`, `${origin}/blogs`, ...blogs.map((blog) => `${origin}/blog/${encodeURIComponent(blog.slug)}`)];
    return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${entries.map((url) => `  <url><loc>${escapeHtml(url)}</loc></url>`).join("\n")}\n</urlset>`;
  }

  function renderRobots() {
    return `User-agent: *\nAllow: /\nDisallow: /dashboard.html\nDisallow: /editor.html\nDisallow: /login.html\nDisallow: /signup.html\nDisallow: /forgot-password.html\nDisallow: /reset-password.html\nSitemap: ${origin}/sitemap.xml\n`;
  }

  return { renderHome, renderExplore, renderArticle, renderSitemap, renderRobots, imageUrl };
}

module.exports = { createPublicPages };
