import os
import re
from datetime import datetime, timedelta, timezone
from functools import wraps
from pathlib import Path

import bcrypt
import jwt
import mysql.connector
from dotenv import load_dotenv
from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
from mysql.connector import Error as MySQLError, pooling


BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

JWT_SECRET = os.getenv("JWT_SECRET")
if not JWT_SECRET or JWT_SECRET == "replace-with-a-long-random-secret":
    raise RuntimeError("Set a unique JWT_SECRET in the project root .env file.")

DB_NAME = os.getenv("DB_NAME", "studymate")
DB_CONFIG = {
    "host": os.getenv("DB_HOST", "localhost"),
    "port": int(os.getenv("DB_PORT", "3306")),
    "user": os.getenv("DB_USER", "root"),
    "password": os.getenv("DB_PASSWORD", ""),
}

app = Flask(__name__)
CORS(app)
db_pool = None


def initialize_database():
    global db_pool

    admin = mysql.connector.connect(**DB_CONFIG)
    cursor = admin.cursor()
    cursor.execute(
        "CREATE DATABASE IF NOT EXISTS `{0}` "
        "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci".format(DB_NAME)
    )
    cursor.close()
    admin.close()

    db_pool = pooling.MySQLConnectionPool(
        pool_name="studymate_pool",
        pool_size=10,
        database=DB_NAME,
        **DB_CONFIG,
    )

    sql = (BASE_DIR / "database.sql").read_text(encoding="utf-8")
    statements = [
        statement.strip()
        for statement in sql.split(";")
        if statement.strip()
        and not re.match(r"^CREATE DATABASE\b", statement.strip(), re.IGNORECASE)
        and not re.match(r"^USE\b", statement.strip(), re.IGNORECASE)
    ]

    connection = db_pool.get_connection()
    cursor = connection.cursor()
    try:
        for statement in statements:
            cursor.execute(statement)
        connection.commit()
    finally:
        cursor.close()
        connection.close()


def fetch_all(sql, params=()):
    connection = db_pool.get_connection()
    cursor = connection.cursor(dictionary=True)
    try:
        cursor.execute(sql, params)
        return cursor.fetchall()
    finally:
        cursor.close()
        connection.close()


def execute_insert(sql, params):
    connection = db_pool.get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute(sql, params)
        connection.commit()
        return cursor.lastrowid
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()


def execute_update(sql, params):
    connection = db_pool.get_connection()
    cursor = connection.cursor()
    try:
        cursor.execute(sql, params)
        connection.commit()
        return cursor.rowcount
    except Exception:
        connection.rollback()
        raise
    finally:
        cursor.close()
        connection.close()


def create_token(user):
    payload = {
        "id": user["id"],
        "name": user["name"],
        "email": user["email"],
        "exp": datetime.now(timezone.utc) + timedelta(days=7),
    }
    return jwt.encode(payload, JWT_SECRET, algorithm="HS256")


def auth_required(handler):
    @wraps(handler)
    def wrapped(*args, **kwargs):
        authorization = request.headers.get("Authorization", "")
        token = authorization[7:] if authorization.startswith("Bearer ") else None
        if not token:
            return jsonify(error="Authentication required."), 401
        try:
            request.user = jwt.decode(token, JWT_SECRET, algorithms=["HS256"])
        except jwt.PyJWTError:
            return jsonify(error="Invalid or expired session."), 401
        return handler(*args, **kwargs)

    return wrapped


def subject_id_for(user_id, subject_name):
    if not subject_name:
        return None
    rows = fetch_all(
        "SELECT id FROM subjects WHERE user_id = %s AND name = %s",
        (user_id, subject_name),
    )
    return rows[0]["id"] if rows else None


@app.post("/api/auth/register")
def register():
    body = request.get_json(silent=True) or {}
    name = str(body.get("name") or "").strip()
    email = str(body.get("email") or "").strip().lower()
    password = str(body.get("password") or "")
    if not name or not email or len(password) < 6:
        return jsonify(error="Enter a name and a password with at least 6 characters."), 400

    password_hash = bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt(rounds=12)).decode("utf-8")
    try:
        user_id = execute_insert(
            "INSERT INTO users (name, email, password_hash) VALUES (%s, %s, %s)",
            (name, email, password_hash),
        )
    except MySQLError as error:
        if getattr(error, "errno", None) == 1062:
            return jsonify(error="This email is already registered."), 409
        app.logger.exception("Could not create account")
        return jsonify(error="Could not create account."), 500

    user = {"id": user_id, "name": name, "email": email}
    return jsonify(token=create_token(user), user=user), 201


@app.post("/api/auth/login")
def login():
    body = request.get_json(silent=True) or {}
    email = str(body.get("email") or "").strip().lower()
    password = str(body.get("password") or "")
    try:
        rows = fetch_all(
            "SELECT id, name, email, password_hash FROM users WHERE email = %s",
            (email,),
        )
        user = rows[0] if rows else None
        if not user or not bcrypt.checkpw(
            password.encode("utf-8"), user["password_hash"].encode("utf-8")
        ):
            return jsonify(error="Invalid email or password."), 401
    except Exception:
        app.logger.exception("Could not log in")
        return jsonify(error="Could not log in."), 500

    public_user = {"id": user["id"], "name": user["name"], "email": user["email"]}
    return jsonify(token=create_token(public_user), user=public_user)


@app.get("/api/me")
@auth_required
def me():
    return jsonify(user=request.user)


@app.get("/api/stored-data")
@auth_required
def stored_data():
    admin_email = os.getenv("ADMIN_EMAIL", "").strip().lower()
    can_view_all = bool(admin_email and request.user["email"].lower() == admin_email)
    scope_flag = 1 if can_view_all else 0
    user_id = request.user["id"]

    profiles = fetch_all(
        "SELECT id, name, email, created_at AS createdAt "
        "FROM users WHERE (%s = 1 OR id = %s) ORDER BY created_at DESC",
        (scope_flag, user_id),
    )
    if not profiles:
        return jsonify(error="Account not found."), 404

    subject = fetch_all(
        "SELECT u.name AS userName, u.email AS userEmail, s.name, s.description, s.color, "
        "s.created_at AS createdAt FROM subjects s JOIN users u ON u.id = s.user_id "
        "WHERE (%s = 1 OR s.user_id = %s) ORDER BY s.created_at DESC",
        (scope_flag, user_id),
    )
    tasks = fetch_all(
        "SELECT u.name AS userName, u.email AS userEmail, t.title, s.name AS subject, "
        "t.task_type AS type, DATE_FORMAT(t.due_date, '%Y-%m-%d') AS dueDate, "
        "t.priority, t.completed, t.created_at AS createdAt FROM tasks t "
        "JOIN users u ON u.id = t.user_id LEFT JOIN subjects s ON s.id = t.subject_id "
        "WHERE (%s = 1 OR t.user_id = %s) ORDER BY t.created_at DESC",
        (scope_flag, user_id),
    )
    notes = fetch_all(
        "SELECT u.name AS userName, u.email AS userEmail, n.title, s.name AS subject, "
        "n.content, n.created_at AS createdAt FROM notes n JOIN users u ON u.id = n.user_id "
        "LEFT JOIN subjects s ON s.id = n.subject_id "
        "WHERE (%s = 1 OR n.user_id = %s) ORDER BY n.created_at DESC",
        (scope_flag, user_id),
    )
    exams = fetch_all(
        "SELECT u.name AS userName, u.email AS userEmail, e.name, s.name AS subject, "
        "DATE_FORMAT(e.exam_date, '%Y-%m-%d') AS date, TIME_FORMAT(e.exam_time, '%H:%i') AS time, "
        "e.created_at AS createdAt FROM exams e JOIN users u ON u.id = e.user_id "
        "LEFT JOIN subjects s ON s.id = e.subject_id "
        "WHERE (%s = 1 OR e.user_id = %s) ORDER BY e.exam_date",
        (scope_flag, user_id),
    )
    reminders = fetch_all(
        "SELECT u.name AS userName, u.email AS userEmail, r.title, r.reminder_type AS type, "
        "DATE_FORMAT(r.reminder_date, '%Y-%m-%d') AS date, TIME_FORMAT(r.reminder_time, '%H:%i') AS time, "
        "r.notified, r.created_at AS createdAt FROM reminders r JOIN users u ON u.id = r.user_id "
        "WHERE (%s = 1 OR r.user_id = %s) ORDER BY r.reminder_date",
        (scope_flag, user_id),
    )
    timetable = fetch_all(
        "SELECT u.name AS userName, u.email AS userEmail, t.subject, t.day, "
        "TIME_FORMAT(t.start_time, '%H:%i') AS startTime, TIME_FORMAT(t.end_time, '%H:%i') AS endTime, "
        "t.created_at AS createdAt FROM timetable t JOIN users u ON u.id = t.user_id "
        "WHERE (%s = 1 OR t.user_id = %s) ORDER BY t.day, t.start_time",
        (scope_flag, user_id),
    )
    progress = fetch_all(
        "SELECT u.name AS userName, u.email AS userEmail, s.name AS subject, "
        "DATE_FORMAT(p.study_date, '%Y-%m-%d') AS date, p.hours, p.created_at AS createdAt "
        "FROM study_progress p JOIN users u ON u.id = p.user_id "
        "LEFT JOIN subjects s ON s.id = p.subject_id "
        "WHERE (%s = 1 OR p.user_id = %s) ORDER BY p.study_date DESC",
        (scope_flag, user_id),
    )
    return jsonify(
        scope="all" if can_view_all else "own",
        profiles=profiles,
        subjects=subject,
        tasks=tasks,
        notes=notes,
        exams=exams,
        reminders=reminders,
        timetable=timetable,
        progress=progress,
    )


@app.get("/api/subjects")
@auth_required
def get_subjects():
    return jsonify(fetch_all(
        "SELECT id, name, description, color FROM subjects WHERE user_id = %s ORDER BY created_at",
        (request.user["id"],),
    ))


@app.post("/api/subjects")
@auth_required
def create_subject():
    body = request.get_json(silent=True) or {}
    name = str(body.get("name") or "").strip()
    if not name:
        return jsonify(error="Subject name is required."), 400
    description = body.get("description") or ""
    color = body.get("color") or "#9875D4"
    try:
        subject_id = execute_insert(
            "INSERT INTO subjects (user_id, name, description, color) VALUES (%s, %s, %s, %s)",
            (request.user["id"], name, description, color),
        )
    except MySQLError as error:
        if getattr(error, "errno", None) == 1062:
            return jsonify(error="This subject already exists."), 409
        raise
    return jsonify(id=subject_id, name=name, description=description, color=color), 201


@app.delete("/api/subjects/<int:subject_id>")
@auth_required
def delete_subject(subject_id):
    execute_update(
        "DELETE FROM subjects WHERE id = %s AND user_id = %s",
        (subject_id, request.user["id"]),
    )
    return "", 204


@app.get("/api/tasks")
@auth_required
def get_tasks():
    rows = fetch_all(
        "SELECT t.id, t.title, s.name AS subject, t.task_type AS type, "
        "DATE_FORMAT(t.due_date, '%Y-%m-%d') AS dueDate, t.priority, t.completed "
        "FROM tasks t LEFT JOIN subjects s ON s.id = t.subject_id "
        "WHERE t.user_id = %s ORDER BY t.created_at DESC",
        (request.user["id"],),
    )
    return jsonify(rows)


@app.post("/api/tasks")
@auth_required
def create_task():
    body = request.get_json(silent=True) or {}
    subject_id = subject_id_for(request.user["id"], body.get("subject"))
    if not subject_id:
        return jsonify(error="Please add a valid subject first."), 400
    task_id = execute_insert(
        "INSERT INTO tasks (user_id, subject_id, title, task_type, due_date, priority) "
        "VALUES (%s, %s, %s, %s, %s, %s)",
        (request.user["id"], subject_id, body.get("title"), body.get("type"),
         body.get("dueDate") or None, body.get("priority")),
    )
    return jsonify(id=task_id, title=body.get("title"), subject=body.get("subject"),
                   type=body.get("type"), dueDate=body.get("dueDate") or None,
                   priority=body.get("priority"), completed=False), 201


@app.patch("/api/tasks/<int:task_id>")
@auth_required
def update_task(task_id):
    body = request.get_json(silent=True) or {}
    execute_update(
        "UPDATE tasks SET completed = %s WHERE id = %s AND user_id = %s",
        (bool(body.get("completed")), task_id, request.user["id"]),
    )
    return jsonify(id=task_id, completed=bool(body.get("completed")))


@app.delete("/api/tasks/<int:task_id>")
@auth_required
def delete_task(task_id):
    execute_update(
        "DELETE FROM tasks WHERE id = %s AND user_id = %s",
        (task_id, request.user["id"]),
    )
    return "", 204


@app.get("/api/notes")
@auth_required
def get_notes():
    rows = fetch_all(
        "SELECT n.id, n.title, s.name AS subject, n.content, "
        "DATE_FORMAT(n.created_at, '%m/%d/%Y') AS date "
        "FROM notes n LEFT JOIN subjects s ON s.id = n.subject_id "
        "WHERE n.user_id = %s ORDER BY n.created_at DESC",
        (request.user["id"],),
    )
    return jsonify(rows)


@app.post("/api/notes")
@auth_required
def create_note():
    body = request.get_json(silent=True) or {}
    subject_id = subject_id_for(request.user["id"], body.get("subject"))
    if not subject_id:
        return jsonify(error="Please add a valid subject first."), 400
    note_id = execute_insert(
        "INSERT INTO notes (user_id, subject_id, title, content) VALUES (%s, %s, %s, %s)",
        (request.user["id"], subject_id, body.get("title"), body.get("content")),
    )
    return jsonify(id=note_id, title=body.get("title"), subject=body.get("subject"),
                   content=body.get("content"),
                   date=datetime.now().strftime("%m/%d/%Y")), 201


@app.delete("/api/notes/<int:note_id>")
@auth_required
def delete_note(note_id):
    execute_update("DELETE FROM notes WHERE id = %s AND user_id = %s",
                   (note_id, request.user["id"]))
    return "", 204


@app.get("/api/exams")
@auth_required
def get_exams():
    rows = fetch_all(
        "SELECT e.id, e.name, s.name AS subject, "
        "DATE_FORMAT(e.exam_date, '%Y-%m-%d') AS date, TIME_FORMAT(e.exam_time, '%H:%i') AS time "
        "FROM exams e LEFT JOIN subjects s ON s.id = e.subject_id "
        "WHERE e.user_id = %s ORDER BY e.exam_date",
        (request.user["id"],),
    )
    return jsonify(rows)


@app.post("/api/exams")
@auth_required
def create_exam():
    body = request.get_json(silent=True) or {}
    subject_id = subject_id_for(request.user["id"], body.get("subject"))
    if not subject_id:
        return jsonify(error="Please add a valid subject first."), 400
    exam_id = execute_insert(
        "INSERT INTO exams (user_id, subject_id, name, exam_date, exam_time) "
        "VALUES (%s, %s, %s, %s, %s)",
        (request.user["id"], subject_id, body.get("name"), body.get("date"),
         body.get("time") or None),
    )
    return jsonify(id=exam_id, name=body.get("name"), subject=body.get("subject"),
                   date=body.get("date"), time=body.get("time") or None), 201


@app.delete("/api/exams/<int:exam_id>")
@auth_required
def delete_exam(exam_id):
    execute_update("DELETE FROM exams WHERE id = %s AND user_id = %s",
                   (exam_id, request.user["id"]))
    return "", 204


@app.get("/api/reminders")
@auth_required
def get_reminders():
    rows = fetch_all(
        "SELECT id, title, reminder_type AS type, "
        "DATE_FORMAT(reminder_date, '%Y-%m-%d') AS date, "
        "TIME_FORMAT(reminder_time, '%H:%i') AS time, notified "
        "FROM reminders WHERE user_id = %s ORDER BY reminder_date, reminder_time",
        (request.user["id"],),
    )
    return jsonify(rows)


@app.post("/api/reminders")
@auth_required
def create_reminder():
    body = request.get_json(silent=True) or {}
    reminder_id = execute_insert(
        "INSERT INTO reminders (user_id, title, reminder_type, reminder_date, reminder_time) "
        "VALUES (%s, %s, %s, %s, %s)",
        (request.user["id"], body.get("title"), body.get("type"),
         body.get("date"), body.get("time")),
    )
    return jsonify(id=reminder_id, title=body.get("title"), type=body.get("type"),
                   date=body.get("date"), time=body.get("time"), notified=False), 201


@app.patch("/api/reminders/<int:reminder_id>")
@auth_required
def update_reminder(reminder_id):
    body = request.get_json(silent=True) or {}
    execute_update(
        "UPDATE reminders SET notified = %s WHERE id = %s AND user_id = %s",
        (bool(body.get("notified")), reminder_id, request.user["id"]),
    )
    return "", 204


@app.delete("/api/reminders/<int:reminder_id>")
@auth_required
def delete_reminder(reminder_id):
    execute_update("DELETE FROM reminders WHERE id = %s AND user_id = %s",
                   (reminder_id, request.user["id"]))
    return "", 204


@app.get("/api/timetable")
@auth_required
def get_timetable():
    rows = fetch_all(
        "SELECT id, subject, day, TIME_FORMAT(start_time, '%H:%i') AS startTime, "
        "TIME_FORMAT(end_time, '%H:%i') AS endTime "
        "FROM timetable WHERE user_id = %s ORDER BY day, start_time",
        (request.user["id"],),
    )
    return jsonify(rows)


@app.post("/api/timetable")
@auth_required
def create_timetable():
    body = request.get_json(silent=True) or {}
    overlap = fetch_all(
        "SELECT id FROM timetable WHERE user_id = %s AND day = %s "
        "AND start_time < %s AND end_time > %s",
        (request.user["id"], body.get("day"), body.get("endTime"), body.get("startTime")),
    )
    if overlap:
        return jsonify(error="This time slot is already occupied!"), 409
    timetable_id = execute_insert(
        "INSERT INTO timetable (user_id, subject, day, start_time, end_time) "
        "VALUES (%s, %s, %s, %s, %s)",
        (request.user["id"], body.get("subject"), body.get("day"),
         body.get("startTime"), body.get("endTime")),
    )
    return jsonify(id=timetable_id, subject=body.get("subject"), day=body.get("day"),
                   startTime=body.get("startTime"), endTime=body.get("endTime")), 201


@app.delete("/api/timetable/<int:timetable_id>")
@auth_required
def delete_timetable(timetable_id):
    execute_update("DELETE FROM timetable WHERE id = %s AND user_id = %s",
                   (timetable_id, request.user["id"]))
    return "", 204


@app.get("/api/progress")
@auth_required
def get_progress():
    rows = fetch_all(
        "SELECT p.id, s.name AS subject, DATE_FORMAT(p.study_date, '%Y-%m-%d') AS date, p.hours "
        "FROM study_progress p LEFT JOIN subjects s ON s.id = p.subject_id "
        "WHERE p.user_id = %s ORDER BY p.study_date DESC",
        (request.user["id"],),
    )
    return jsonify(rows)


@app.post("/api/progress")
@auth_required
def create_progress():
    body = request.get_json(silent=True) or {}
    subject_id = subject_id_for(request.user["id"], body.get("subject"))
    if not subject_id:
        return jsonify(error="Please add a valid subject first."), 400
    progress_id = execute_insert(
        "INSERT INTO study_progress (user_id, subject_id, study_date, hours) "
        "VALUES (%s, %s, %s, %s)",
        (request.user["id"], subject_id, body.get("date"), body.get("hours")),
    )
    return jsonify(id=progress_id, subject=body.get("subject"), date=body.get("date"),
                   hours=body.get("hours")), 201


@app.delete("/api/progress/<int:progress_id>")
@auth_required
def delete_progress(progress_id):
    execute_update("DELETE FROM study_progress WHERE id = %s AND user_id = %s",
                   (progress_id, request.user["id"]))
    return "", 204


@app.route("/")
@app.route("/<path:path>")
def static_files(path="index.html"):
    allowed_prefixes = ("pages/", "css/", "js/", "assets/")
    if path != "index.html" and not path.startswith(allowed_prefixes):
        return jsonify(error="Not found."), 404
    file_path = BASE_DIR / path
    if not file_path.is_file():
        return jsonify(error="Not found."), 404
    return send_from_directory(BASE_DIR, path)


@app.errorhandler(500)
def handle_unexpected_error(error):
    app.logger.exception("Unexpected server error")
    return jsonify(error="An unexpected server error occurred."), 500


if __name__ == "__main__":
    initialize_database()
    port = int(os.getenv("PORT", "3000"))
    print("StudyMate Python server running at http://localhost:{0}".format(port))
    try:
        from waitress import serve
        serve(app, host="0.0.0.0", port=port)
    except ImportError:
        raise RuntimeError("Waitress is not installed. Run: pip install -r requirements.txt")
