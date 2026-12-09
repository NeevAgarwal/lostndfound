document.addEventListener("DOMContentLoaded", () => {
    const loginForm = document.getElementById("loginForm");
    const registerForm = document.getElementById("registerForm");
    const message = document.getElementById("authMessage");
    const loginTab = document.getElementById("showLoginButton");
    const registerTab = document.getElementById("showRegisterButton");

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

    loginTab.addEventListener("click", () => showMode("login"));
    registerTab.addEventListener("click", () => showMode("register"));

    loginForm.addEventListener("submit", async event => {
        event.preventDefault();
        const button = loginForm.querySelector('[type="submit"]');
        button.disabled = true;

        try {
            const user = await FindIt.login(
                document.getElementById("loginEmail").value,
                document.getElementById("loginPassword").value
            );
            window.location.assign(user.role === "authority" ? "admin.html" : "profile.html");
        } catch (error) {
            showMessage(error.message);
        } finally {
            button.disabled = false;
        }
    });

    registerForm.addEventListener("submit", async event => {
        event.preventDefault();
        const button = registerForm.querySelector('[type="submit"]');
        const password = document.getElementById("registerPassword").value;
        if (password !== document.getElementById("confirmPassword").value) {
            showMessage("The passwords do not match.");
            return;
        }
        button.disabled = true;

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
        } catch (error) {
            showMessage(error.message);
        } finally {
            button.disabled = false;
        }
    });

    FindIt.getSession().then(user => {
        if (user && (user.role === "student" || (user.role === "authority" && user.approvalStatus === "approved"))) {
            window.location.replace(user.role === "authority" ? "admin.html" : "profile.html");
        }
    }).catch(() => {});
});
