if (!StudyMateApi.requireLogin()) throw new Error("Login required");

const subjectForm = document.getElementById("subjectForm");
const subjectList = document.getElementById("subjectList");
const totalSubjects = document.getElementById("totalSubjects");

async function loadSubjects() {
    try {
        const subjects = await StudyMateApi.get("/api/subjects");
        displaySubjects(subjects);
    } catch (error) {
        alert(error.message);
    }
}

subjectForm.addEventListener("submit", async function(event) {
    event.preventDefault();
    const name = document.getElementById("subjectName").value.trim();
    const description = document.getElementById("subjectDescription").value.trim();
    const color = document.getElementById("subjectColor").value;

    try {
        await StudyMateApi.post("/api/subjects", { name, description, color });
        subjectForm.reset();
        document.getElementById("subjectColor").value = "#9875D4";
        await loadSubjects();
        alert("Subject Added Successfully!");
    } catch (error) {
        alert(error.message);
    }
});

function displaySubjects(subjects) {
    subjectList.innerHTML = "";
    totalSubjects.textContent = subjects.length;

    if (subjects.length === 0) {
        subjectList.innerHTML = '<p class="no-subject">No subjects added yet.</p>';
        return;
    }

    subjects.forEach(function(subject) {
        const card = document.createElement("div");
        card.className = "subject-card";
        card.style.borderLeftColor = subject.color;

        const heading = document.createElement("h3");
        heading.textContent = subject.name;
        const description = document.createElement("p");
        description.textContent = subject.description || "No description added.";
        const deleteButton = document.createElement("button");
        deleteButton.textContent = "Delete";
        deleteButton.addEventListener("click", async function() {
            if (!confirm("Are you sure you want to delete this subject?")) return;
            try {
                await StudyMateApi.delete("/api/subjects/" + subject.id);
                await loadSubjects();
            } catch (error) {
                alert(error.message);
            }
        });

        card.appendChild(heading);
        card.appendChild(description);
        card.appendChild(deleteButton);
        subjectList.appendChild(card);
    });
}

loadSubjects();
