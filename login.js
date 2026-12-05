const loginForm = document.getElementById("loginForm");

loginForm.addEventListener("submit", async function(event) {
    event.preventDefault();

    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;

    try {
        const result = await StudyMateApi.post("/api/auth/login", { email, password });
        localStorage.setItem("studyMateToken", result.token);
        localStorage.setItem("studyMateUser", JSON.stringify(result.user));
        localStorage.setItem("isLoggedIn", "true");
        alert("Login Successful!");
        window.location.href = "dashboard.html";
    } catch (error) {
        alert(error.message);
    }
});
