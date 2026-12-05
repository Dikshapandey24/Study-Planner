if (!StudyMateApi.requireLogin()) throw new Error("Login required");

const taskForm = document.getElementById("taskForm");
const taskList = document.getElementById("taskList");
const taskSubject = document.getElementById("taskSubject");

async function loadSubjects() {
    const subjects = await StudyMateApi.get("/api/subjects");
    taskSubject.innerHTML = '<option value="">Select Subject</option>';
    subjects.forEach(function(subject) {
        const option = document.createElement("option");
        option.value = subject.name;
        option.textContent = subject.name;
        taskSubject.appendChild(option);
    });
}

async function loadTasks() {
    try {
        const tasks = await StudyMateApi.get("/api/tasks");
        displayTasks(tasks);
    } catch (error) {
        alert(error.message);
    }
}

taskForm.addEventListener("submit", async function(event) {
    event.preventDefault();
    const subject = taskSubject.value;
    if (!subject) return alert("Please add a subject first!");

    try {
        await StudyMateApi.post("/api/tasks", {
            title: document.getElementById("taskTitle").value.trim(),
            subject,
            type: document.getElementById("taskType").value,
            dueDate: document.getElementById("dueDate").value,
            priority: document.getElementById("taskPriority").value
        });
        taskForm.reset();
        await loadTasks();
    } catch (error) {
        alert(error.message);
    }
});

function displayTasks(tasks) {
    taskList.innerHTML = "";
    if (tasks.length === 0) return taskList.textContent = "No tasks added yet.";

    tasks.forEach(function(task) {
        const card = document.createElement("div");
        card.className = "task-card";
        card.innerHTML = `<h3></h3><p></p><p></p><p></p><p></p>`;
        card.children[0].textContent = task.title;
        card.children[1].textContent = task.subject + " | " + task.type;
        card.children[2].textContent = "Due Date: " + (task.dueDate || "Not set");
        card.children[3].textContent = "Priority: " + task.priority;
        card.children[4].textContent = task.completed ? "Completed" : "Pending";

        const completeButton = document.createElement("button");
        completeButton.textContent = task.completed ? "Mark Pending" : "Mark Complete";
        completeButton.addEventListener("click", async function() {
            await StudyMateApi.patch("/api/tasks/" + task.id, { completed: !task.completed });
            await loadTasks();
        });
        const deleteButton = document.createElement("button");
        deleteButton.textContent = "Delete";
        deleteButton.addEventListener("click", async function() {
            if (!confirm("Are you sure you want to delete this task?")) return;
            await StudyMateApi.delete("/api/tasks/" + task.id);
            await loadTasks();
        });
        card.appendChild(completeButton);
        card.appendChild(deleteButton);
        taskList.appendChild(card);
    });
}

loadSubjects().then(loadTasks);
