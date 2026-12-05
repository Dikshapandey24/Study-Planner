if (!StudyMateApi.requireLogin()) throw new Error("Login required");

const timetableForm = document.getElementById("timetableForm");
const dailyBtn = document.getElementById("dailyBtn");
const weeklyBtn = document.getElementById("weeklyBtn");
const dailyView = document.getElementById("dailyView");
const weeklyView = document.getElementById("weeklyView");
const filterDay = document.getElementById("filterDay");

async function loadTimetable() {
    return StudyMateApi.get("/api/timetable");
}

function createScheduleCard(item, container) {
    const card = document.createElement("div");
    card.className = "schedule-card";
    const details = document.createElement("div");
    const title = document.createElement("h3");
    title.textContent = item.subject;
    const time = document.createElement("p");
    time.textContent = item.startTime + " - " + item.endTime;
    details.appendChild(title); details.appendChild(time);
    const button = document.createElement("button");
    button.textContent = "Delete"; button.className = "delete-schedule";
    button.addEventListener("click", async () => {
        if (!confirm("Delete this study schedule?")) return;
        await StudyMateApi.delete("/api/timetable/" + item.id);
        await renderTimetable();
    });
    card.appendChild(details); card.appendChild(button); container.appendChild(card);
}

timetableForm.addEventListener("submit", async event => {
    event.preventDefault();
    const subject = document.getElementById("subject").value.trim();
    const day = document.getElementById("day").value;
    const startTime = document.getElementById("startTime").value;
    const endTime = document.getElementById("endTime").value;
    if (endTime <= startTime) return alert("End time must be after start time!");
    try {
        await StudyMateApi.post("/api/timetable", { subject, day, startTime, endTime });
        timetableForm.reset();
        await renderTimetable();
        alert("Study Schedule Added Successfully!");
    } catch (error) {
        alert(error.message);
    }
});

async function renderDaily() {
    const timetable = await loadTimetable();
    const output = document.getElementById("dailySchedule");
    output.innerHTML = "";
    const items = timetable.filter(item => item.day === filterDay.value)
        .sort((a, b) => a.startTime.localeCompare(b.startTime));
    if (!items.length) {
        output.textContent = "No study schedule added for this day.";
        output.className = "schedule-output empty-message";
        return;
    }
    output.className = "schedule-output";
    items.forEach(item => createScheduleCard(item, output));
}

async function renderWeekly() {
    const timetable = await loadTimetable();
    const output = document.getElementById("weeklySchedule");
    output.innerHTML = "";
    ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].forEach(day => {
        const heading = document.createElement("h3");
        heading.textContent = day;
        output.appendChild(heading);
        const items = timetable.filter(item => item.day === day).sort((a, b) => a.startTime.localeCompare(b.startTime));
        if (!items.length) {
            const message = document.createElement("p");
            message.textContent = "No schedule added.";
            message.className = "empty-message";
            output.appendChild(message);
        } else {
            items.forEach(item => createScheduleCard(item, output));
        }
    });
}

async function renderTimetable() {
    await Promise.all([renderDaily(), renderWeekly()]);
}

dailyBtn.addEventListener("click", () => {
    dailyView.style.display = "block"; weeklyView.style.display = "none";
    dailyBtn.classList.add("active"); weeklyBtn.classList.remove("active"); renderDaily();
});
weeklyBtn.addEventListener("click", () => {
    dailyView.style.display = "none"; weeklyView.style.display = "block";
    weeklyBtn.classList.add("active"); dailyBtn.classList.remove("active"); renderWeekly();
});
filterDay.addEventListener("change", renderDaily);

filterDay.value = new Intl.DateTimeFormat("en-US", { weekday: "long" }).format(new Date());
renderTimetable();
