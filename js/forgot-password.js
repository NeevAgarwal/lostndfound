document.addEventListener("DOMContentLoaded", () => {
    const form = document.getElementById("forgotPasswordForm");
    const message = document.getElementById("forgotMessage");
    const button = form.querySelector('[type="submit"]');

    form.addEventListener("submit", async event => {
        event.preventDefault();
        message.hidden = true;
        button.disabled = true;
        button.setAttribute("aria-busy", "true");
        try {
            await FindIt.requestPasswordReset(document.getElementById("resetEmail").value);
            message.textContent = "If an account exists for that email, a recovery link has been sent. Check your inbox and spam folder.";
            message.className = "form-message success";
            message.hidden = false;
            form.reset();
        } catch (error) {
            message.textContent = error.message || "We could not send the recovery link. Please try again.";
            message.className = "form-message error";
            message.hidden = false;
        } finally {
            button.disabled = false;
            button.removeAttribute("aria-busy");
        }
    });
});
