if (!StudyMateApi.requireLogin()) {
    throw new Error("Login required");
}

const savedUser = JSON.parse(localStorage.getItem("studyMateUser") || "{}");
document.getElementById("studentName").textContent = "Welcome, " + (savedUser.name || "Student");
document.getElementById("welcomeMessage").textContent =
    "Hello, " + (savedUser.name || "Student") + "! Welcome to StudyMate.";
document.getElementById("todayDate").textContent = new Date().toDateString();

document.getElementById("logoutBtn").addEventListener("click", function() {
    localStorage.removeItem("studyMateToken");
    localStorage.removeItem("studyMateUser");
    localStorage.removeItem("isLoggedIn");
    window.location.href = "login.html";
});

