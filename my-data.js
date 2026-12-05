if (!StudyMateApi.requireLogin()) {
    throw new Error("Login required");
}

const statusMessage = document.getElementById("storedDataStatus");
const sectionsContainer = document.getElementById("storedDataSections");

const sectionDefinitions = [
    { key: "profiles", title: "Accounts", fields: ["id", "name", "email", "createdAt"] },
    { key: "subjects", title: "Subjects", fields: ["name", "description", "color", "createdAt"] },
    { key: "tasks", title: "Tasks", fields: ["title", "subject", "type", "dueDate", "priority", "completed", "createdAt"] },
    { key: "notes", title: "Notes", fields: ["title", "subject", "content", "createdAt"] },
    { key: "exams", title: "Exams", fields: ["name", "subject", "date", "time", "createdAt"] },
    { key: "reminders", title: "Reminders", fields: ["title", "type", "date", "time", "notified", "createdAt"] },
    { key: "timetable", title: "Timetable", fields: ["subject", "day", "startTime", "endTime", "createdAt"] },
    { key: "progress", title: "Study progress", fields: ["subject", "date", "hours", "createdAt"] }
];

function displayValue(value) {
    if (value === null || value === undefined || value === "") return "—";
    if (typeof value === "boolean") return value ? "Yes" : "No";
    if (value instanceof Date) return value.toLocaleString();
    return String(value);
}

function renderSection(definition, rows) {
    const section = document.createElement("section");
    section.className = "stored-data-section";

    const heading = document.createElement("h2");
    heading.textContent = `${definition.title} (${rows.length})`;
    section.append(heading);

    if (!rows.length) {
        const emptyMessage = document.createElement("p");
        emptyMessage.className = "stored-empty-state";
        emptyMessage.textContent = "No records yet.";
        section.append(emptyMessage);
        return section;
    }

    const tableWrapper = document.createElement("div");
    tableWrapper.className = "stored-table-wrapper";
    const table = document.createElement("table");
    const header = document.createElement("thead");
    const headerRow = document.createElement("tr");

    for (const field of definition.fields) {
        const cell = document.createElement("th");
        cell.scope = "col";
        cell.textContent = field === "userName" ? "User name"
            : field === "userEmail" ? "User email"
                : field;
        headerRow.append(cell);
    }

    header.append(headerRow);
    table.append(header);

    const body = document.createElement("tbody");
    for (const row of rows) {
        const tableRow = document.createElement("tr");
        for (const field of definition.fields) {
            const cell = document.createElement("td");
            const value = row[field];
            cell.textContent = ["completed", "notified"].includes(field) && value !== null && value !== undefined
                ? (Boolean(value) ? "Yes" : "No")
                : displayValue(value);
            tableRow.append(cell);
        }
        body.append(tableRow);
    }

    table.append(body);
    tableWrapper.append(table);
    section.append(tableWrapper);
    return section;
}

async function loadStoredData() {
    try {
        const data = await StudyMateApi.get("/api/stored-data");
        const isAllUsersView = data.scope === "all";
        document.getElementById("storedDataTitle").textContent =
            isAllUsersView ? "All Users' Stored Data" : "My Stored Data";
        document.getElementById("storedDataDescription").textContent =
            isAllUsersView
                ? "Account and study records across all registered users."
                : "Your account and study records in one place.";
        sectionsContainer.replaceChildren(
            ...sectionDefinitions.map(section => {
                const rows = data[section.key] || [];
                const fields = section.key === "profiles"
                    ? section.fields
                    : isAllUsersView
                        ? ["userName", "userEmail", ...section.fields]
                        : section.fields;
                const title = isAllUsersView
                    ? section.title
                    : section.key === "profiles"
                        ? "My account"
                        : `My ${section.title.toLowerCase()}`;
                return renderSection({ ...section, fields, title }, rows);
            })
        );
        statusMessage.textContent = "";
    } catch (error) {
        statusMessage.textContent = error.message;
        statusMessage.classList.add("stored-data-error");
    }
}

loadStoredData();
