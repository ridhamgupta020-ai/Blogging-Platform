"use strict";

const contactForm = document.getElementById("contact-form");
const contactStatus = document.getElementById("contactStatus");

if (contactForm && contactStatus) {
  contactForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const submitButton = contactForm.querySelector('button[type="submit"]');
    const body = {
      name: document.getElementById("contactName").value.trim(),
      email: document.getElementById("contactEmail").value.trim(),
      message: document.getElementById("contactMessage").value.trim()
    };

    submitButton.disabled = true;
    contactStatus.textContent = "Sending your message...";
    contactStatus.className = "contact-status";

    try {
      const result = await window.PlatformAPI.request("contact", { method: "POST", body });
      contactForm.reset();
      contactStatus.textContent = result.message;
      contactStatus.classList.add("success");
    } catch (error) {
      contactStatus.textContent = error.message || "Your message could not be sent. Please try again.";
      contactStatus.classList.add("error");
    } finally {
      submitButton.disabled = false;
    }
  });
}
