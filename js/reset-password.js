document.addEventListener("DOMContentLoaded", async () => {
    const form = document.getElementById("resetPasswordForm");
    const message = document.getElementById("resetMessage");
    const signInLink = document.getElementById("resetSignInLink");
    const requestLink = document.getElementById("requestNewLink");
    const submit = form.querySelector('[type="submit"]');
    const auth = window.supabaseClient?.auth;

    const setMessage = (text, state = "error") => {
        message.textContent = text;
        message.className = `form-message ${state}`;
        message.hidden = false;
    };
    const showResetForm = () => {
        message.hidden = true;
        form.hidden = false;
        requestLink.hidden = true;
        document.getElementById("newPassword").focus();
    };

    try {
        if (window.FindItConfigError || !auth) {
            throw new Error(window.FindItConfigError || "Supabase is not configured.");
        }
        const hashParams = new URLSearchParams(window.location.hash.slice(1));
        const queryParams = new URLSearchParams(window.location.search);
        const recoveryCallback = hashParams.get("type") === "recovery" || queryParams.has("code");
        let recoveryEventSeen = false;
        let resolveRecoveryEvent;
        const recoveryEvent = new Promise(resolve => { resolveRecoveryEvent = resolve; });
        const { data: listener } = auth.onAuthStateChange((event, session) => {
            if (event === "PASSWORD_RECOVERY" && session) {
                recoveryEventSeen = true;
                resolveRecoveryEvent(true);
                showResetForm();
            }
        });
        window.addEventListener("pagehide", () => listener?.subscription?.unsubscribe(), { once: true });

        const { data, error } = await auth.getSession();
        if (error) throw error;
        if (data.session && (recoveryCallback || recoveryEventSeen)) {
            showResetForm();
        } else if (!data.session && recoveryCallback) {
            const timer = window.setTimeout(() => resolveRecoveryEvent(false), 5000);
            const recovered = await recoveryEvent;
            window.clearTimeout(timer);
            if (!recovered) throw new Error("This recovery link is invalid or has expired. Request a new link to continue.");
        } else {
            throw new Error("This recovery link is invalid or has expired. Request a new link to continue.");
        }
    } catch (error) {
        setMessage(error.message || "This recovery link is invalid or has expired.");
        requestLink.hidden = false;
    }

    form.addEventListener("submit", async event => {
        event.preventDefault();
        const password = document.getElementById("newPassword").value;
        const confirmation = document.getElementById("confirmNewPassword").value;
        if (password !== confirmation) {
            setMessage("The passwords do not match.");
            return;
        }

        submit.disabled = true;
        submit.setAttribute("aria-busy", "true");
        try {
            await FindIt.updatePassword(password);
            await FindIt.logout().catch(() => {});
            form.reset();
            form.hidden = true;
            setMessage("Your password has been updated. Sign in with your new password.", "success");
            signInLink.hidden = false;
            requestLink.hidden = true;
        } catch (error) {
            setMessage(error.message || "We could not update your password. Request a new recovery link and try again.");
        } finally {
            submit.disabled = false;
            submit.removeAttribute("aria-busy");
        }
    });
});
