"use strict";

const menuBtn = document.getElementById("menuBtn");
const navLinks = document.getElementById("navLinks");
const navItems = navLinks ? navLinks.querySelectorAll("a") : [];
const courtChecks = document.querySelectorAll(".court-check");
const courtScoreBar = document.getElementById("courtScoreBar");
const courtScoreText = document.getElementById("courtScoreText");
const courtVerdict = document.getElementById("courtVerdict");
const scrollTopBtn = document.getElementById("scrollTop");
const yearEl = document.getElementById("year");

if (yearEl) yearEl.textContent = new Date().getFullYear();

if (menuBtn && navLinks) {
  menuBtn.addEventListener("click", () => {
    const expanded = menuBtn.getAttribute("aria-expanded") === "true";
    menuBtn.setAttribute("aria-expanded", String(!expanded));
    navLinks.classList.toggle("active");
  });

  navItems.forEach((link) => {
    link.addEventListener("click", () => {
      navLinks.classList.remove("active");
      menuBtn.setAttribute("aria-expanded", "false");
    });
  });
}

function updateCourtScore() {
  let score = 0;
  const states = [];

  courtChecks.forEach((check, index) => {
    if (check.checked) {
      score += Number(check.dataset.points || 0);
      states.push(index);
    }
  });

  score = Math.min(100, score);
  if (courtScoreBar) courtScoreBar.style.width = `${score}%`;
  if (courtScoreText) courtScoreText.textContent = `Court Score: ${score} / 100`;

  if (courtVerdict) {
    if (score >= 85) {
      courtVerdict.textContent = "Verdict: approved for publish.";
    } else if (score >= 60) {
      courtVerdict.textContent = "Verdict: close, refine a few sections.";
    } else {
      courtVerdict.textContent = "Verdict: improve clarity and value before publishing.";
    }
  }

  localStorage.setItem("aboutCourtChecks", JSON.stringify(states));
}

function loadCourtScoreState() {
  const saved = localStorage.getItem("aboutCourtChecks");
  if (!saved) {
    updateCourtScore();
    return;
  }

  try {
    const states = JSON.parse(saved);
    if (Array.isArray(states)) {
      courtChecks.forEach((check, index) => {
        check.checked = states.includes(index);
      });
    }
  } catch {
    localStorage.removeItem("aboutCourtChecks");
  }

  updateCourtScore();
}

courtChecks.forEach((check) => check.addEventListener("change", updateCourtScore));
loadCourtScoreState();

if (scrollTopBtn) {
  scrollTopBtn.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
}
