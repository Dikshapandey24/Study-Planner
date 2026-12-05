if (!StudyMateApi.requireLogin()) throw new Error("Login required");

const reminderForm = document.getElementById("reminderForm");
const reminderList = document.getElementById("reminderList");
const notificationButton = document.getElementById("notificationButton");

async function loadReminders() {
    const reminders = await StudyMateApi.get("/api/reminders");
    reminderList.innerHTML = "";
    if (!reminders.length) return reminderList.textContent = "No reminders added yet.";
    reminders.forEach(reminder => {
        const card = document.createElement("div");
        card.className = "reminder-card";
        card.innerHTML = "<h3></h3><p></p><p></p><p></p>";
        card.children[0].textContent = reminder.title;
        card.children[1].textContent = "Type: " + reminder.type;
        card.children[2].textContent = "Date: " + reminder.date;
        card.children[3].textContent = "Time: " + reminder.time;
        const button = document.createElement("button");
        button.textContent = "Delete";
        button.addEventListener("click", async () => {
            if (!confirm("Delete this reminder?")) return;
            await StudyMateApi.delete("/api/reminders/" + reminder.id);
            await loadReminders();
        });
        card.appendChild(button);
        reminderList.appendChild(card);
    });
}

reminderForm.addEventListener("submit", async event => {
    event.preventDefault();
    const date = document.getElementById("reminderDate").value;
    const time = document.getElementById("reminderTime").value;
    if (new Date(date + "T" + time) <= new Date()) return alert("Please select a future date and time!");
    try {
        await StudyMateApi.post("/api/reminders", {
            title: document.getElementById("reminderTitle").value.trim(),
            type: document.getElementById("reminderType").value,
            date, time
        });
        reminderForm.reset();
        await loadReminders();
    } catch (error) {
        alert(error.message);
    }
});

notificationButton.addEventListener("click", async () => {
    if (!("Notification" in window)) return alert("Your browser does not support notifications.");
    const permission = await Notification.requestPermission();
    alert(permission === "granted" ? "Notifications enabled successfully!" : "Notification permission was not allowed.");
});

setInterval(async () => {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const reminders = await StudyMateApi.get("/api/reminders");
    for (const reminder of reminders) {
        if (!reminder.notified && new Date(reminder.date + "T" + reminder.time) <= new Date()) {
            new Notification("StudyMate Reminder", { body: reminder.title + " (" + reminder.type + ")" });
            await StudyMateApi.patch("/api/reminders/" + reminder.id, { notified: true });
        }
    }
}, 30000);

loadReminders();
