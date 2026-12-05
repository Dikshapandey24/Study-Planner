if (!StudyMateApi.requireLogin()) throw new Error("Login required");

const notesForm = document.getElementById("notesForm");
const noteSubject = document.getElementById("noteSubject");
const notesList = document.getElementById("notesList");
const searchNotes = document.getElementById("searchNotes");

async function loadSubjects() {
    const subjects = await StudyMateApi.get("/api/subjects");
    noteSubject.innerHTML = '<option value="">Select Subject</option>';
    subjects.forEach(function(subject) {
        const option = document.createElement("option");
        option.value = subject.name;
        option.textContent = subject.name;
        noteSubject.appendChild(option);
    });
}

async function loadNotes() {
    try {
        const notes = await StudyMateApi.get("/api/notes");
        displayNotes(notes);
    } catch (error) {
        alert(error.message);
    }
}

notesForm.addEventListener("submit", async function(event) {
    event.preventDefault();
    const subject = noteSubject.value;
    if (!subject) return alert("Please add a subject first!");
    try {
        await StudyMateApi.post("/api/notes", {
            title: document.getElementById("noteTitle").value.trim(),
            subject,
            content: document.getElementById("noteContent").value.trim()
        });
        notesForm.reset();
        await loadNotes();
    } catch (error) {
        alert(error.message);
    }
});

async function displayNotes(notes) {
    if (!notes) notes = await StudyMateApi.get("/api/notes");
    notesList.innerHTML = "";
    const searchText = searchNotes.value.toLowerCase();
    const filtered = notes.filter(note =>
        note.title.toLowerCase().includes(searchText) ||
        note.subject.toLowerCase().includes(searchText)
    );
    if (filtered.length === 0) return notesList.textContent = "No notes found.";

    filtered.forEach(function(note) {
        const card = document.createElement("div");
        card.className = "note-card";
        card.innerHTML = "<h3></h3><p></p><p></p><p></p>";
        card.children[0].textContent = note.title;
        card.children[1].textContent = "Subject: " + note.subject;
        card.children[2].textContent = "Created: " + note.date;
        card.children[3].textContent = note.content;
        card.children[3].className = "note-text";
        const deleteButton = document.createElement("button");
        deleteButton.textContent = "Delete";
        deleteButton.addEventListener("click", async function() {
            if (!confirm("Are you sure you want to delete this note?")) return;
            await StudyMateApi.delete("/api/notes/" + note.id);
            await loadNotes();
        });
        card.appendChild(deleteButton);
        notesList.appendChild(card);
    });
}

searchNotes.addEventListener("input", loadNotes);
loadSubjects().then(loadNotes);
