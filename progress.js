if (!StudyMateApi.requireLogin()) throw new Error("Login required");

const progressForm = document.getElementById("progressForm");
const progressSubject = document.getElementById("progressSubject");
const progressList = document.getElementById("progressList");

async function loadSubjects() {
    const subjects = await StudyMateApi.get("/api/subjects");
    progressSubject.innerHTML = '<option value="">Select Subject</option>';
    subjects.forEach(subject => {
        const option = document.createElement("option");
        option.value = subject.name; option.textContent = subject.name;
        progressSubject.appendChild(option);
    });
}

async function loadProgress() {
    const sessions = await StudyMateApi.get("/api/progress");
    const tasks = await StudyMateApi.get("/api/tasks");
    const totalHours = sessions.reduce((sum, session) => sum + Number(session.hours), 0);
    document.getElementById("totalHours").textContent = totalHours.toFixed(2);
    document.getElementById("totalSessions").textContent = sessions.length;
    document.getElementById("completedTasks").textContent = tasks.filter(task => task.completed).length;

    progressList.innerHTML = "";
    if (!sessions.length) return progressList.textContent = "No study sessions added yet.";
    sessions.forEach(session => {
        const card = document.createElement("div");
        card.className = "progress-history-card";
        card.innerHTML = "<h3></h3><p></p><p></p>";
        card.children[0].textContent = session.subject;
        card.children[1].textContent = "Date: " + session.date;
        card.children[2].textContent = "Study Hours: " + session.hours;
        const button = document.createElement("button");
        button.textContent = "Delete";
        button.addEventListener("click", async () => {
            if (!confirm("Delete this study record?")) return;
            await StudyMateApi.delete("/api/progress/" + session.id);
            await loadProgress();
        });
        card.appendChild(button);
        progressList.appendChild(card);
    });
}

progressForm.addEventListener("submit", async event => {
    event.preventDefault();
    const subject = progressSubject.value;
    const hours = Number(document.getElementById("studyHours").value);
    if (!subject) return alert("Please add a subject first!");
    if (hours <= 0 || hours > 24) return alert("Enter valid study hours!");
    try {
        await StudyMateApi.post("/api/progress", {
            subject,
            date: document.getElementById("studyDate").value,
            hours
        });
        progressForm.reset();
        await loadProgress();
    } catch (error) {
        alert(error.message);
    }
});

loadSubjects().then(loadProgress);
