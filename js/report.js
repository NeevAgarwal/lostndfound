"use strict";

document.addEventListener("DOMContentLoaded", initializeReportForm);

async function initializeReportForm() {
    const form = document.getElementById("reportForm");
    if (!form) return;

    const steps = [...form.querySelectorAll("[data-wizard-step]")];
    const progressSteps = [...form.querySelectorAll("[data-progress-step]")];
    const progressBar = form.querySelector("[data-progress-bar]");
    const progressTrack = progressBar?.parentElement;
    const message = document.getElementById("reportMessage");
    const imageInput = document.getElementById("itemImage");
    const imagePreview = document.getElementById("imagePreview");
    const dropZone = form.querySelector("[data-drop-zone]");
    let activeStep = 0;
    let canSubmit = false;
    let selectedFile = null;
    let compressedImage = "";
    let imageProcessing = Promise.resolve("");

    function setStep(index, moveFocus = false) {
        activeStep = Math.max(0, Math.min(index, steps.length - 1));
        steps.forEach((section, stepIndex) => {
            section.hidden = stepIndex !== activeStep;
            section.classList.toggle("is-active", stepIndex === activeStep);
        });
        progressSteps.forEach((step, stepIndex) => {
            if (stepIndex === activeStep) step.setAttribute("aria-current", "step");
            else step.removeAttribute("aria-current");
            step.classList.toggle("is-complete", stepIndex < activeStep);
        });
        if (progressBar) progressBar.style.width = `${(activeStep / Math.max(steps.length - 1, 1)) * 100}%`;
        progressTrack?.setAttribute("aria-valuenow", String(activeStep + 1));
        if (moveFocus) steps[activeStep]?.querySelector("h2")?.focus();
        updateReview();
        clearMessage();
    }

    function updateReview() {
        const values = {
            name: document.getElementById("itemName")?.value.trim(),
            category: document.getElementById("itemCategory")?.value,
            location: document.getElementById("itemLocation")?.value.trim(),
            date: document.getElementById("itemDate")?.value,
            description: document.getElementById("itemDescription")?.value.trim()
        };
        setReviewText("[data-review-name]", values.name || "Your item name");
        setReviewText("[data-review-category]", values.category || "Category not selected");
        setReviewText("[data-review-location]", values.location || "Location not added");
        setReviewText("[data-review-date]", values.date ? FindIt.formatDate(values.date) : "Date not added");
        setReviewText("[data-review-description]", values.description || "No description added.");
    }

    function setReviewText(selector, value) {
        const target = form.querySelector(selector);
        if (target) target.textContent = value;
    }

    function clearMessage() {
        if (!message || message.classList.contains("success")) return;
        message.hidden = true;
        message.textContent = "";
    }

    function showMessage(text, state = "error") {
        if (!message) return;
        message.className = `form-message ${state}`;
        message.textContent = text;
        message.hidden = false;
    }

    function checkStep() {
        const invalidField = [...steps[activeStep].querySelectorAll("input, select, textarea")]
            .find(field => !field.disabled && !field.checkValidity());
        if (!invalidField) return true;
        invalidField.reportValidity();
        invalidField.focus();
        return false;
    }

    form.addEventListener("click", event => {
        if (event.target.closest("[data-step-next]")) {
            if (checkStep()) setStep(activeStep + 1, true);
        }
        if (event.target.closest("[data-step-back]")) setStep(activeStep - 1, true);
    });

    form.querySelectorAll("[data-count-for]").forEach(counter => {
        const field = document.getElementById(counter.dataset.countFor);
        if (!field) return;
        const update = () => { counter.textContent = `${field.value.length} / ${field.maxLength}`; };
        field.addEventListener("input", update);
        update();
    });
    form.addEventListener("input", updateReview);
    form.addEventListener("change", updateReview);
    setStep(0);

    function processImage(file) {
        if (!file) return;
        if (file.size > 10 * 1024 * 1024) {
            selectedFile = null;
            compressedImage = "";
            imageProcessing = Promise.resolve("");
            if (imageInput) imageInput.value = "";
            if (imagePreview) { imagePreview.removeAttribute("src"); imagePreview.hidden = true; }
            showMessage("Choose a photo smaller than 10 MB.");
            return;
        }

        selectedFile = file;
        clearMessage();
        imageProcessing = FindIt.compressImage(file, 1280, 0.68);
        imageProcessing.then(image => {
            compressedImage = image;
            if (imagePreview) {
                imagePreview.src = image;
                imagePreview.hidden = false;
            }
        }).catch(error => {
            compressedImage = "";
            selectedFile = null;
            showMessage(error.message || "Unable to prepare this photo.");
            if (imagePreview) { imagePreview.removeAttribute("src"); imagePreview.hidden = true; }
        });
    }

    imageInput?.addEventListener("change", () => processImage(imageInput.files?.[0]));
    dropZone?.addEventListener("dragover", event => {
        event.preventDefault();
        dropZone.classList.add("is-dragging");
    });
    ["dragleave", "drop"].forEach(type => dropZone?.addEventListener(type, event => {
        event.preventDefault();
        dropZone.classList.remove("is-dragging");
    }));
    dropZone?.addEventListener("drop", event => processImage(event.dataTransfer?.files?.[0]));

    try {
        const user = await FindIt.getSession();
        canSubmit = Boolean(user && user.role === "student");
        if (!canSubmit) {
            const login = document.createElement("a");
            login.href = "admin-login.html";
            login.textContent = "Sign in with your student account to submit this report.";
            message?.replaceChildren(login);
            if (message) { message.className = "form-message error"; message.hidden = false; }
        }
    } catch (error) {
        showMessage(error.message || "Sign in with your student account before submitting a report.");
    }

    const submitButton = form.querySelector('[type="submit"]');
    if (submitButton) submitButton.disabled = !canSubmit;

    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!canSubmit) {
            showMessage("Sign in with your student account before submitting a report.");
            return;
        }

        const invalidField = [...form.querySelectorAll("input, select, textarea")]
            .find(field => !field.disabled && !field.checkValidity());
        if (invalidField) {
            const invalidStep = steps.indexOf(invalidField.closest("[data-wizard-step]"));
            if (invalidStep >= 0) setStep(invalidStep, true);
            invalidField.reportValidity();
            invalidField.focus();
            return;
        }

        if (submitButton) submitButton.disabled = true;
        try {
            if (selectedFile) compressedImage = await imageProcessing;
            const formData = new FormData(form);
            const type = String(formData.get("type") || "lost").trim();
            const name = String(formData.get("name") || "").trim();
            const category = String(formData.get("category") || "").trim();
            const description = String(formData.get("description") || "").trim();
            const location = String(formData.get("location") || "").trim();
            const date = formData.get("date");
            if (!name || !category || !location || !date || name.length < 2 || name.length > 120
                || category.length > 80 || location.length > 160 || description.length > 2000) {
                showMessage("Please check the item name, category, location and date.");
                return;
            }

            const result = await FindIt.addItem({ type, name, category, description, location, date, image: compressedImage });
            const tagNumber = `LF-${result.item.id.slice(0, 6).toUpperCase()}`;
            form.querySelectorAll("[data-wizard-step]").forEach(step => { step.hidden = true; });
            form.querySelector(".wizard-progress").hidden = true;
            const success = document.getElementById("reportSuccess");
            success.querySelector("[data-success-tag]").textContent = tagNumber;
            success.hidden = false;
            form.reset();
            selectedFile = null;
            compressedImage = "";
            imageProcessing = Promise.resolve("");
            if (imagePreview) { imagePreview.removeAttribute("src"); imagePreview.hidden = true; }
        } catch (error) {
            showMessage(error.message || "Unable to submit report. Please try again.");
        } finally {
            if (submitButton) submitButton.disabled = false;
        }
    });
}
