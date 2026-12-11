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

    try {
      const result = await window.PlatformAPI.request("contact", { method: "POST", body });
      contactForm.reset();
      contactStatus.textContent = result.message;
    } catch (error) {
      contactStatus.textContent = error.message || "Your message could not be sent. Please try again.";
    } finally {
      submitButton.disabled = false;
    }
  });
}
