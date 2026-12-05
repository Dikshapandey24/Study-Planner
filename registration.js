const registrationForm = document.getElementById("registrationForm");

registrationForm.addEventListener("submit", async function(event) {
    event.preventDefault();

    const name = document.getElementById("name").value.trim();
    const email = document.getElementById("email").value.trim();
    const password = document.getElementById("password").value;
    const confirmPassword = document.getElementById("confirmPassword").value;

    if (password !== confirmPassword) {
        alert("Password and Confirm Password do not match!");
        return;
    }

    try {
        const result = await StudyMateApi.post("/api/auth/register", { name, email, password });
        localStorage.setItem("studyMateToken", result.token);
        localStorage.setItem("studyMateUser", JSON.stringify(result.user));
        localStorage.setItem("isLoggedIn", "true");
        alert("Registration Successful!");
        window.location.href = "dashboard.html";
    } catch (error) {
        alert(error.message);
    }
});
