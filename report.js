/* =========================================================
   FINDIT - REPORT ITEM (LOST & FOUND FORMS)
   ========================================================= */

document.addEventListener("DOMContentLoaded", async () => {
    const form = document.getElementById("reportForm");
    if (!form) {
        return;
    }

    const imageInput = document.getElementById("itemImage");
    const imagePreview = document.getElementById("imagePreview");
    const message = document.getElementById("reportMessage");

    try {
        const user = await FindIt.getSession();
        if (!user || user.role !== "student" || user.approvalStatus !== "approved") {
            showReportError("Sign in with an approved student account before submitting a report.");
            form.querySelector('[type="submit"]').disabled = true;
            return;
        }
    } catch (error) {
        showReportError(error.message);
        form.querySelector('[type="submit"]').disabled = true;
        return;
    }

    let compressedImage = "";
    let imageProcessing = Promise.resolve("");

    /* =====================================================
       IMAGE PREVIEW & COMPRESSION
       ===================================================== */

    if (imageInput) {
        imageInput.addEventListener("change", function () {
            const file = this.files[0];
            compressedImage = "";
            if (!file) {
                imageProcessing = Promise.resolve("");
                if (imagePreview) { imagePreview.src = ""; imagePreview.style.display = "none"; }
                return;
            }

            if (file.size > 10 * 1024 * 1024) {
                imageProcessing = Promise.reject(new Error("Choose an image smaller than 10 MB."));
                imageProcessing.catch(() => {});
                showReportError("Choose an image smaller than 10 MB.");
                this.value = "";
                if (imagePreview) { imagePreview.src = ""; imagePreview.style.display = "none"; }
                return;
            }

            if (message) {
                message.hidden = true;
                message.style.display = "none";
            }
            imageProcessing = FindIt.compressImage(file, 1280, 0.68);
            imageProcessing.then(image => {
                compressedImage = image;
                if (imagePreview) {
                    imagePreview.src = compressedImage;
                    imagePreview.style.display = "block";
                }
            }).catch(error => {
                compressedImage = "";
                showReportError(error.message);
                if (imagePreview) { imagePreview.src = ""; imagePreview.style.display = "none"; }
            });
        });
    }

    /* =====================================================
       FORM SUBMISSION
       ===================================================== */

    form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const submitButton = form.querySelector('[type="submit"]');
        if (submitButton) {
            submitButton.disabled = true;
        }

        try {
            if (imageInput?.files?.[0]) {
                compressedImage = await imageProcessing;
            }
            const formData = new FormData(form);

            const type = String(formData.get("type") || "lost").trim();
            const name = String(formData.get("name") || "").trim();
            const category = String(formData.get("category") || "").trim();
            const description = String(formData.get("description") || "").trim();
            const location = String(formData.get("location") || "").trim();
            const date = formData.get("date");
            if (!name || !category || !location || !date || name.length < 2 || name.length > 120
                || location.length > 160 || description.length > 2000) {
                showReportError("Please fill all required fields.");
                return;
            }

            const result = await FindIt.addItem({
                type,
                name,
                category,
                description,
                location,
                date,
                image: compressedImage
            });

            showReportSuccess(
                `${result.message}\nReport reference: ${result.item.id.slice(0, 8)}`
            );

            form.reset();
            compressedImage = "";
            imageProcessing = Promise.resolve("");

            if (imagePreview) {
                imagePreview.src = "";
                imagePreview.style.display = "none";
            }

        } catch (error) {
            console.error(error);
            showReportError(error.message || "Unable to submit report.");
        } finally {
            if (submitButton) {
                submitButton.disabled = false;
            }
        }
    });

    function showReportSuccess(text) {
        if (!message) return;
        message.className = "form-message success";
        message.textContent = text;
        message.style.display = "block";
    }

    function showReportError(text) {
        if (!message) return;
        message.className = "form-message error";
        message.textContent = text;
        message.style.display = "block";
    }
});
