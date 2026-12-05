if (!StudyMateApi.requireLogin()) throw new Error("Login required");

const examForm = document.getElementById("examForm");
const examList = document.getElementById("examList");
const examSubject = document.getElementById("examSubject");

async function loadSubjects() {
    const subjects = await StudyMateApi.get("/api/subjects");
    examSubject.innerHTML = '<option value="">Select Subject</option>';
    subjects.forEach(subject => {
        const option = document.createElement("option");
        option.value = subject.name;
        option.textContent = subject.name;
        examSubject.appendChild(option);
    });
}

async function loadExams() {
    const exams = await StudyMateApi.get("/api/exams");
    examList.innerHTML = "";
    if (!exams.length) return examList.textContent = "No exams added yet.";

    exams.forEach(exam => {
        const card = document.createElement("div");
        card.className = "exam-card";
        const today = new Date(); today.setHours(0, 0, 0, 0);
        const examDay = new Date(exam.date + "T00:00:00");
        const days = Math.ceil((examDay - today) / 86400000);
        card.innerHTML = "<h3></h3><p></p><p></p><p></p><p></p>";
        card.children[0].textContent = exam.name;
        card.children[1].textContent = "Subject: " + exam.subject;
        card.children[2].textContent = "Date: " + exam.date;
        card.children[3].textContent = "Time: " + (exam.time || "Not specified");
        card.children[4].textContent = days === 0 ? "Exam is Today!" : days + " days remaining";
        const button = document.createElement("button");
        button.textContent = "Delete";
        button.addEventListener("click", async () => {
            if (!confirm("Delete this exam?")) return;
            await StudyMateApi.delete("/api/exams/" + exam.id);
            await loadExams();
        });
        card.appendChild(button);
        examList.appendChild(card);
    });
}

examForm.addEventListener("submit", async event => {
    event.preventDefault();
    const subject = examSubject.value;
    if (!subject) return alert("Please add a subject first!");
    try {
        await StudyMateApi.post("/api/exams", {
            name: document.getElementById("examName").value.trim(),
            subject,
            date: document.getElementById("examDate").value,
            time: document.getElementById("examTime").value
        });
        examForm.reset();
        await loadExams();
    } catch (error) {
        alert(error.message);
    }
});

loadSubjects().then(loadExams);
