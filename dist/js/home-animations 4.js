"use strict";

(function initHomeAnimations() {
  const home = document.querySelector(".soft-home");
  if (!home) return;

  const root = document.documentElement;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const headlineLines = [...home.querySelectorAll(".hero-headline-line[data-words]")];
  const timers = new Set();
  let revealObserver;
  let storyObserver;

  function schedule(callback, delay) {
    const timer = window.setTimeout(() => {
      timers.delete(timer);
      callback();
    }, delay);
    timers.add(timer);
    return timer;
  }

  function clearTimers() {
    timers.forEach((timer) => {
      window.clearTimeout(timer);
      window.clearInterval(timer);
    });
    timers.clear();
  }

  function resetHeadlineLines() {
    headlineLines.forEach((line) => {
      const words = [...line.querySelectorAll(".hero-headline-word")];
      words.forEach((word, index) => {
        word.classList.remove("is-entering", "is-leaving", "is-current");
        if (index === 0) word.classList.add("is-current");
      });
    });
  }

  function rotateLine(line) {
    const words = [...line.querySelectorAll(".hero-headline-word")];
    if (words.length < 2) return;

    const currentIndex = words.findIndex((word) => word.classList.contains("is-current"));
    const outgoing = words[currentIndex < 0 ? 0 : currentIndex];
    const incoming = words[(currentIndex + 1) % words.length];
    incoming.classList.add("is-entering");

    window.requestAnimationFrame(() => {
      outgoing.classList.remove("is-current");
      outgoing.classList.add("is-leaving");
      incoming.classList.remove("is-entering");
      incoming.classList.add("is-current");
    });

    schedule(() => outgoing.classList.remove("is-leaving"), 620);
  }

  function startHeadlineRotation() {
    if (reducedMotion.matches) return;
    const [firstLine, secondLine] = headlineLines;
    if (!firstLine || !secondLine) return;

    const startCycle = (line) => {
      rotateLine(line);
      const interval = window.setInterval(() => rotateLine(line), 3200);
      timers.add(interval);
    };

    schedule(() => startCycle(firstLine), 3200);
    schedule(() => startCycle(secondLine), 4100);
  }

  const revealSelector = [
    ".soft-home > section",
    ".soft-home .tab-card",
    ".soft-home .plan-card",
    ".soft-home .faq-list details",
    ".soft-home .home-stats .trust-facts > div",
    ".soft-home .home-story-card"
  ].join(",");

  function prepareScrollReveals() {
    if (!("IntersectionObserver" in window) || reducedMotion.matches) return;

    const groupIndexes = new Map();
    const targets = new Set(home.querySelectorAll(revealSelector));
    targets.forEach((target) => {
      const group = target.closest(".soft-home > section") || home;
      const index = groupIndexes.get(group) || 0;
      groupIndexes.set(group, index + 1);
      target.style.setProperty("--home-reveal-delay", `${Math.min(index, 5) * 70}ms`);
      target.classList.add("home-reveal-target");
    });

    if (!targets.size) return;

    revealObserver = new IntersectionObserver((entries, observer) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-revealed");
        observer.unobserve(entry.target);
      });
    }, { rootMargin: "0px 0px -8% 0px", threshold: 0.08 });

    targets.forEach((target) => revealObserver.observe(target));
    root.classList.add("has-scroll-reveal");

    const gallery = home.querySelector(".gallery-track");
    if (gallery) {
      storyObserver = new MutationObserver(() => {
        gallery.querySelectorAll(".home-story-card:not(.home-reveal-target)").forEach((card, index) => {
          card.style.setProperty("--home-reveal-delay", `${index * 70}ms`);
          card.classList.add("home-reveal-target");
          revealObserver.observe(card);
        });
      });
      storyObserver.observe(gallery, { childList: true, subtree: true });
    }
  }

  function stopMotion() {
    clearTimers();
    revealObserver?.disconnect();
    storyObserver?.disconnect();
    revealObserver = undefined;
    storyObserver = undefined;
    root.classList.remove("home-animations-ready", "has-scroll-reveal");
    home.querySelectorAll(".home-reveal-target").forEach((target) => {
      target.classList.remove("home-reveal-target", "is-revealed");
      target.style.removeProperty("--home-reveal-delay");
    });
    resetHeadlineLines();
  }

  function startMotion() {
    if (reducedMotion.matches) {
      stopMotion();
      return;
    }

    root.classList.add("home-animations-ready");
    resetHeadlineLines();
    startHeadlineRotation();
    prepareScrollReveals();
  }

  startMotion();
  if (typeof reducedMotion.addEventListener === "function") {
    reducedMotion.addEventListener("change", startMotion);
  } else {
    reducedMotion.addListener(startMotion);
  }
})();
