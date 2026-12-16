"use strict";

(function renderEditorialHomepage() {
  const api = window.PlatformAPI;
  const featured = document.querySelector('[data-story-slot="featured"]');
  if (!api || !featured) return;
  const trending = document.querySelector('[data-story-slot="trending"]');
  const latest = document.querySelector('[data-story-slot="latest"]');
  const categories = document.querySelector("[data-category-list]");
  const creators = document.querySelector("[data-creator-list]");

  const articleUrl = (article) => article.slug ? `/blog/${encodeURIComponent(article.slug)}` : `/blog.html?id=${encodeURIComponent(article.id)}`;
  const authorName = (article) => article.author?.name || article.author_name || "Draftly creator";
  const coverUrl = (article) => article.cover_url || article.coverImage || "";
  const readingTime = (article) => Math.max(1, Math.ceil(String(article.content || article.description || "").replace(/<[^>]*>/g, " ").trim().split(/\s+/).filter(Boolean).length / 220));

  function cover(article) {
    const source = coverUrl(article);
    if (!source) {
      const art = document.createElement("span");
      art.className = "v2-story-art";
      art.textContent = "Draftly · Stories";
      return art;
    }
    const image = document.createElement("img");
    image.className = "v2-story-image";
    image.src = source;
    image.alt = `Cover for ${article.title || "published story"}`;
    image.width = 1200;
    image.height = 750;
    image.loading = "lazy";
    image.decoding = "async";
    return image;
  }

  function storyText(article, headingClass = "") {
    const body = document.createElement("div");
    if (headingClass) body.className = headingClass;
    const category = document.createElement("span");
    category.className = "v2-story-category";
    category.textContent = article.category || "Story";
    const title = document.createElement("h3");
    title.textContent = article.title || "Untitled story";
    const summary = document.createElement("p");
    summary.className = "v2-story-copy";
    summary.textContent = article.excerpt || article.description || "Read this published story on Draftly.";
    const meta = document.createElement("span");
    meta.className = "v2-story-meta";
    meta.textContent = `${authorName(article)} · ${readingTime(article)} min read`;
    body.append(category, title, summary, meta);
    return body;
  }

  function renderFeatured(items) {
    featured.replaceChildren(...items.slice(0, 3).map((article) => {
      const link = document.createElement("a");
      link.className = "v2-feature-card";
      link.href = articleUrl(article);
      link.append(cover(article), storyText(article));
      return link;
    }));
    featured.removeAttribute("aria-busy");
  }

  function renderTrending(items) {
    trending.replaceChildren(...items.slice(3, 9).map((article, index) => {
      const link = document.createElement("a");
      link.className = "v2-ranked-story";
      link.href = articleUrl(article);
      const rank = document.createElement("b");
      rank.textContent = String(index + 1).padStart(2, "0");
      const text = document.createElement("div");
      const title = document.createElement("h3");
      title.textContent = article.title || "Untitled story";
      const meta = document.createElement("span");
      meta.textContent = `${authorName(article)} · ${readingTime(article)} min read`;
      text.append(title, meta);
      link.append(rank, text);
      return link;
    }));
  }

  function renderLatest(items) {
    latest.replaceChildren(...items.slice(0, 6).map((article) => {
      const link = document.createElement("a");
      link.className = "v2-latest-row";
      link.href = articleUrl(article);
      const text = storyText(article);
      const arrow = document.createElement("span");
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "↗";
      link.append(cover(article), text, arrow);
      return link;
    }));
  }

  function renderCategories(values) {
    const clean = [...new Set(values.filter(Boolean))].slice(0, 8);
    categories.replaceChildren(...clean.map((category) => {
      const link = document.createElement("a");
      link.href = `/blogs?category=${encodeURIComponent(category)}`;
      link.textContent = category;
      return link;
    }));
  }

  function renderCreators(items) {
    const byName = new Map();
    items.forEach((article) => {
      const name = authorName(article);
      if (!byName.has(name)) byName.set(name, article);
    });
    creators.replaceChildren(...[...byName.entries()].slice(0, 6).map(([name, article]) => {
      const item = document.createElement("div");
      item.className = "v2-creator";
      const avatar = document.createElement("span");
      avatar.className = "v2-avatar";
      const avatarSource = article.author?.avatar || article.author_avatar;
      if (avatarSource) {
        const image = document.createElement("img");
        image.src = avatarSource;
        image.alt = "";
        avatar.append(image);
      } else avatar.textContent = name.charAt(0).toUpperCase();
      const copy = document.createElement("div");
      const label = document.createElement("strong");
      label.textContent = name;
      const detail = document.createElement("span");
      detail.textContent = article.category ? `Writes about ${article.category}` : "Published on Draftly";
      copy.append(label, detail);
      item.append(avatar, copy);
      return item;
    }));
  }

  function emptyState(message) {
    const state = document.createElement("div");
    state.className = "v2-empty";
    state.textContent = message;
    return state;
  }

  async function load() {
    try {
      const result = await api.request("blogs?limit=12&sort=newest");
      const articles = Array.isArray(result.blogs) ? result.blogs : [];
      if (!articles.length) {
        featured.replaceChildren(emptyState("No stories have been published yet. Start the first one."));
        trending.replaceChildren(emptyState("Trending stories will appear after creators publish."));
        latest.replaceChildren(emptyState("Latest publications will appear here."));
        creators.replaceChildren(emptyState("Featured creators will appear with published work."));
        renderCategories(Array.isArray(result.categories) ? result.categories : []);
        featured.removeAttribute("aria-busy");
        return;
      }
      renderFeatured(articles);
      renderTrending(articles);
      renderLatest(articles);
      renderCategories(Array.isArray(result.categories) ? result.categories : articles.map((article) => article.category));
      renderCreators(articles);
    } catch {
      featured.replaceChildren(emptyState("Published stories are temporarily unavailable."));
      trending.replaceChildren(emptyState("Unable to load trending stories."));
      latest.replaceChildren(emptyState("Unable to load recent publications."));
      creators.replaceChildren(emptyState("Unable to load creators."));
      categories.replaceChildren(emptyState("Unable to load categories."));
      featured.removeAttribute("aria-busy");
    }
  }

  load();
})();
