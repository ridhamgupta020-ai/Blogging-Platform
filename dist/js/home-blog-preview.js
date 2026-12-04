"use strict";

(async function loadPublishedStoryPreviews() {
  const track = document.querySelector(".gallery-track");
  if (!track) return;

  const starters = [
    {
      icon: "bi-pen",
      title: "Write your first story",
      prompt: "What is one small thing you wish you had known a year ago?"
    },
    {
      icon: "bi-lightbulb",
      title: "Share a lesson you learned",
      prompt: "Describe a moment that changed the way you think or work."
    },
    {
      icon: "bi-book",
      title: "Review a book you love",
      prompt: "Who would enjoy it, and what stayed with you after reading?"
    }
  ];

  function makeStartLink() {
    const link = document.createElement("a");
    link.className = "starter-prompt-action";
    link.href = "editor.html";
    link.textContent = "Start writing";
    return link;
  }

  function renderEmptyState() {
    const grid = document.createElement("div");
    grid.className = "starter-prompt-grid";
    starters.forEach((starter, index) => {
      const card = document.createElement("article");
      card.className = `starter-prompt-card starter-prompt-${index + 1}`;
      const icon = document.createElement("span");
      icon.className = "starter-prompt-icon";
      icon.setAttribute("aria-hidden", "true");
      const iconGlyph = document.createElement("i");
      iconGlyph.className = `bi ${starter.icon}`;
      icon.append(iconGlyph);
      const title = document.createElement("h3");
      title.textContent = starter.title;
      const prompt = document.createElement("p");
      prompt.textContent = starter.prompt;
      card.append(icon, title, prompt, makeStartLink());
      grid.append(card);
    });
    track.replaceChildren(grid);
  }

  function renderError(message, coldStart = false) {
    const state = document.createElement("div");
    state.className = "home-preview-error";
    state.setAttribute("role", "alert");
    const copy = document.createElement("p");
    copy.textContent = message;
    state.append(copy);
    if (coldStart) {
      const hint = document.createElement("p");
      hint.textContent = "The publishing service may be waking up. This can take a moment.";
      state.append(hint);
    }
    const retry = document.createElement("button");
    retry.type = "button";
    retry.className = "home-preview-retry";
    retry.textContent = "Try again";
    retry.addEventListener("click", loadStories);
    state.append(retry);
    track.replaceChildren(state);
  }

  function readTime(blog) {
    const content = String(blog.content || blog.excerpt || blog.description || "");
    const words = content.replace(/<[^>]*>/g, " ").trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.ceil(words / 220));
  }

  function makeStoryCard(blog) {
    const card = document.createElement("a");
    card.className = "gallery-card home-story-card";
    card.href = blog.slug ? `/blog/${encodeURIComponent(blog.slug)}` : `blog.html?id=${encodeURIComponent(blog.id)}`;
    card.setAttribute("aria-label", `Read ${blog.title || "published story"}`);

    const imageSource = blog.cover_url || blog.coverImage;
    if (imageSource) {
      const image = document.createElement("img");
      image.src = imageSource;
      image.alt = `Cover image for ${blog.title || "published story"}`;
      image.width = 1200;
      image.height = 675;
      image.loading = "lazy";
      image.decoding = "async";
      card.append(image);
    } else {
      const artwork = document.createElement("span");
      artwork.className = "story-card-art";
      artwork.setAttribute("aria-hidden", "true");
      artwork.textContent = "Draftly · Stories";
      card.append(artwork);
    }

    const category = document.createElement("span");
    category.className = "story-card-category";
    category.textContent = blog.category || "Story";
    const title = document.createElement("h3");
    title.textContent = blog.title || "Untitled story";
    const excerpt = document.createElement("p");
    excerpt.textContent = blog.excerpt || blog.description || "A story from the Draftly community.";
    const meta = document.createElement("span");
    meta.className = "story-card-meta";
    meta.textContent = `${blog.author?.name || blog.author_name || "Draftly creator"} · ${readTime(blog)} min read`;
    card.append(category, title, excerpt, meta);
    return card;
  }

  async function loadStories() {
    if (!window.PlatformAPI) {
      renderError("Published stories are temporarily unavailable.");
      return;
    }
    track.setAttribute("aria-busy", "true");
    try {
      const result = await window.PlatformAPI.request("blogs?limit=3&sort=newest");
      const blogs = Array.isArray(result.blogs) ? result.blogs.slice(0, 3) : [];
      if (!blogs.length) {
        renderEmptyState();
        return;
      }
      track.replaceChildren(...blogs.map(makeStoryCard));
    } catch {
      renderError("We couldn’t load published stories just now.", true);
    } finally {
      track.removeAttribute("aria-busy");
    }
  }

  loadStories();
})();
