"use strict";

(function initHomeInteractions() {
  const home = document.querySelector(".soft-home");
  if (!home) return;

  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)");
  const preview = home.querySelector("[data-editor-preview]");
  const nav = document.querySelector(".home-nav-links");
  const navPill = nav?.querySelector(".nav-active-pill");
  const scrollTop = document.getElementById("scrollTopBtn");
  const year = document.getElementById("year");
  let previewTimer;
  let scrollFrame;

  if (year) year.textContent = String(new Date().getFullYear());

  function prepareMockTitle() {
    const title = preview?.querySelector(".mock-title-text");
    if (!title || title.dataset.animated === "true") return;
    const text = title.textContent;
    title.setAttribute("aria-label", text);
    title.replaceChildren(...Array.from(text, (character, index) => {
      const letter = document.createElement("span");
      letter.className = "mock-title-char";
      letter.style.setProperty("--char-index", String(index));
      letter.setAttribute("aria-hidden", "true");
      letter.textContent = character;
      return letter;
    }));
    title.dataset.animated = "true";
  }

  function startPreviewLoop() {
    clearTimeout(previewTimer);
    if (!preview) return;
    preview.classList.remove("is-running");
    if (reducedMotion.matches || document.hidden) return;
    void preview.offsetWidth;
    preview.classList.add("is-running");
    previewTimer = window.setTimeout(startPreviewLoop, 10000);
  }

  prepareMockTitle();
  startPreviewLoop();
  document.addEventListener("visibilitychange", startPreviewLoop);
  reducedMotion.addEventListener?.("change", startPreviewLoop);

  function moveNavPill(link) {
    if (!nav || !navPill || !link || !finePointer.matches || window.innerWidth <= 860) return;
    const navRect = nav.getBoundingClientRect();
    const linkRect = link.getBoundingClientRect();
    navPill.style.width = `${linkRect.width}px`;
    navPill.style.height = `${linkRect.height}px`;
    navPill.style.transform = `translate3d(${linkRect.left - navRect.left}px,${linkRect.top - navRect.top}px,0)`;
    navPill.style.opacity = "1";
  }

  if (nav && navPill) {
    const activeLink = nav.querySelector("a[aria-current='page']") || nav.querySelector("a");
    moveNavPill(activeLink);
    nav.addEventListener("pointerover", (event) => {
      const link = event.target.closest("a");
      if (link && nav.contains(link)) moveNavPill(link);
    });
    nav.addEventListener("focusin", (event) => {
      const link = event.target.closest("a");
      if (link) moveNavPill(link);
    });
    nav.addEventListener("pointerleave", () => moveNavPill(activeLink));
    nav.addEventListener("focusout", (event) => {
      if (!nav.contains(event.relatedTarget)) moveNavPill(activeLink);
    });
    nav.addEventListener("click", (event) => {
      if (event.target.closest("a[href^='#']")) {
        nav.classList.remove("active");
        document.getElementById("navToggle")?.setAttribute("aria-expanded", "false");
      }
    });
    window.addEventListener("resize", () => moveNavPill(activeLink), { passive: true });
  }

  const hero = home.querySelector(".soft-hero");
  const cursorGlow = hero?.querySelector(".hero-cursor-glow");
  if (hero && cursorGlow && finePointer.matches && !reducedMotion.matches) {
    hero.addEventListener("pointermove", (event) => {
      if (!finePointer.matches || reducedMotion.matches) return;
      const bounds = hero.getBoundingClientRect();
      hero.style.setProperty("--hero-pointer-x", `${event.clientX - bounds.left}px`);
      hero.style.setProperty("--hero-pointer-y", `${event.clientY - bounds.top}px`);
      cursorGlow.classList.add("is-visible");
    }, { passive: true });
    hero.addEventListener("pointerleave", () => {
      cursorGlow.classList.remove("is-visible");
      hero.style.removeProperty("--hero-pointer-x");
      hero.style.removeProperty("--hero-pointer-y");
    });
  }

  function bindTiltCards(root = home) {
    if (reducedMotion.matches || !finePointer.matches) return;
    root.querySelectorAll("[data-tilt],.home-story-card").forEach((card) => {
      if (card.dataset.tiltBound) return;
      card.dataset.tiltBound = "true";
      card.addEventListener("pointermove", (event) => {
        if (!finePointer.matches || reducedMotion.matches) return;
        const bounds = card.getBoundingClientRect();
        const x = (event.clientX - bounds.left) / bounds.width - 0.5;
        const y = (event.clientY - bounds.top) / bounds.height - 0.5;
        card.style.setProperty("--home-tilt-x", `${x * 3}deg`);
        card.style.setProperty("--home-tilt-y", `${y * -3}deg`);
      }, { passive: true });
      card.addEventListener("pointerleave", () => {
        card.style.removeProperty("--home-tilt-x");
        card.style.removeProperty("--home-tilt-y");
      });
    });
  }

  bindTiltCards();
  const gallery = home.querySelector(".gallery-track");
  let galleryObserver;
  if (gallery && "MutationObserver" in window) {
    galleryObserver = new MutationObserver(() => bindTiltCards(gallery));
    galleryObserver.observe(gallery, { childList: true, subtree: true });
  }
  window.addEventListener("pagehide", () => galleryObserver?.disconnect(), { once: true });
  reducedMotion.addEventListener?.("change", () => bindTiltCards());

  const mobileCta = document.querySelector(".mobile-write-cta");
  const bottomSections = [home.querySelector(".soft-final-cta"), document.querySelector(".home-footer")].filter(Boolean);
  if (mobileCta && "IntersectionObserver" in window) {
    const visibleBottomSections = new Set();
    const bottomObserver = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) visibleBottomSections.add(entry.target);
        else visibleBottomSections.delete(entry.target);
      });
      mobileCta.classList.toggle("is-near-footer", visibleBottomSections.size > 0);
    }, { rootMargin: "0px 0px -12% 0px", threshold: 0 });
    bottomSections.forEach((section) => bottomObserver.observe(section));
  }

  function updateScrollTop() {
    if (!scrollTop) return;
    scrollTop.hidden = window.scrollY < 480;
  }

  window.addEventListener("scroll", () => {
    if (scrollFrame) return;
    scrollFrame = window.requestAnimationFrame(() => {
      updateScrollTop();
      scrollFrame = 0;
    });
  }, { passive: true });
  updateScrollTop();

  const shareUrl = encodeURIComponent(`${window.location.origin}/`);
  document.querySelectorAll("[data-share-link='x']").forEach((link) => {
    link.href = `https://x.com/intent/post?text=I%27m%20writing%20with%20Draftly&url=${shareUrl}`;
  });
  document.querySelectorAll("[data-share-link='whatsapp']").forEach((link) => {
    link.href = `https://wa.me/?text=${encodeURIComponent(`I’m writing with Draftly: ${window.location.origin}/`)}`;
  });

  const questions = [...home.querySelectorAll(".faq-list details")].map((item) => ({
    "@type": "Question",
    name: item.querySelector("summary")?.textContent.trim() || "",
    acceptedAnswer: {
      "@type": "Answer",
      text: item.querySelector(".faq-answer")?.textContent.trim() || ""
    }
  })).filter((question) => question.name && question.acceptedAnswer.text);
  if (questions.length && !document.querySelector("[data-home-faq-schema]")) {
    const schema = document.createElement("script");
    schema.type = "application/ld+json";
    schema.dataset.homeFaqSchema = "true";
    schema.textContent = JSON.stringify({
      "@context": "https://schema.org",
      "@type": "FAQPage",
      mainEntity: questions
    });
    document.head.append(schema);
  }
})();
