document.addEventListener("DOMContentLoaded", () => {
    const loginForm = document.getElementById("loginForm");
    const registerForm = document.getElementById("registerForm");
    const message = document.getElementById("authMessage");
    const loginTab = document.getElementById("showLoginButton");
    const registerTab = document.getElementById("showRegisterButton");
    const resendButton = document.getElementById("resendConfirmationButton");

    const showMode = mode => {
        const isLogin = mode === "login";
        loginForm.hidden = !isLogin;
        registerForm.hidden = isLogin;
        loginTab.setAttribute("aria-selected", String(isLogin));
        registerTab.setAttribute("aria-selected", String(!isLogin));
        loginTab.className = `btn ${isLogin ? "btn-primary" : "btn-outline"}`;
        registerTab.className = `btn ${isLogin ? "btn-outline" : "btn-primary"}`;
    };

    const showMessage = (text, state = "error") => {
        message.textContent = text;
        message.className = `form-message ${state}`;
        message.hidden = false;
    };

    const friendlyError = error => {
        const text = String(error?.message || "");
        if (/invalid login credentials/i.test(text)) return "The email or password is incorrect.";
        if (/email not confirmed/i.test(text)) return "Confirm your email from the link we sent, then sign in.";
        if (/already registered|already exists/i.test(text)) return "An account already exists for these details. Try signing in or reset your password.";
        if (/database error saving new user/i.test(text)) return "We could not finish registration. Check that your Student ID is valid and unused, and that the Supabase schema has been applied.";
        return text || "Authentication could not be completed. Please try again.";
    };

    const setBusy = (form, busy) => {
        const button = form.querySelector('[type="submit"]');
        button.disabled = busy;
        button.setAttribute("aria-busy", String(busy));
    };

    loginTab.addEventListener("click", () => { showMode("login"); message.hidden = true; resendButton.hidden = true; });
    registerTab.addEventListener("click", () => { showMode("register"); message.hidden = true; resendButton.hidden = true; });

    loginForm.addEventListener("submit", async event => {
        event.preventDefault();
        setBusy(loginForm, true);

        try {
            const user = await FindIt.login(
                document.getElementById("loginEmail").value,
                document.getElementById("loginPassword").value
            );
            window.location.assign(user.role === "authority" ? "admin.html" : "profile.html");
        } catch (error) {
            showMessage(friendlyError(error));
            resendButton.hidden = !/email not confirmed/i.test(error.message || "");
        } finally {
            setBusy(loginForm, false);
        }
    });

    registerForm.addEventListener("submit", async event => {
        event.preventDefault();
        const password = document.getElementById("registerPassword").value;
        if (password !== document.getElementById("confirmPassword").value) {
            showMessage("The passwords do not match.");
            return;
        }
        setBusy(registerForm, true);

        try {
            const result = await FindIt.registerStudent({
                fullName: document.getElementById("registerName").value,
                studentId: document.getElementById("registerStudentId").value,
                email: document.getElementById("registerEmail").value,
                password
            });
            registerForm.reset();
            document.getElementById("loginEmail").value = result.user.email;
            showMode("login");
            showMessage(result.message, "success");
            resendButton.hidden = !result.requiresEmailConfirmation;
        } catch (error) {
            showMessage(friendlyError(error));
        } finally {
            setBusy(registerForm, false);
        }
    });

    resendButton.addEventListener("click", async () => {
        resendButton.disabled = true;
        try {
            await FindIt.resendSignupConfirmation(document.getElementById("loginEmail").value);
            showMessage("If that account still needs verification, a new confirmation link has been sent.", "success");
            resendButton.hidden = true;
        } catch (error) {
            showMessage(friendlyError(error));
        } finally {
            resendButton.disabled = false;
        }
    });

    FindIt.getSession().then(user => {
        if (user && (user.role === "student" || (user.role === "authority" && user.approvalStatus === "approved"))) {
            window.location.replace(user.role === "authority" ? "admin.html" : "profile.html");
        }
    }).catch(error => {
        if (window.FindItConfigError) showMessage(window.FindItConfigError);
        else if (!/no active session/i.test(error.message || "")) showMessage(friendlyError(error));
    });
});
