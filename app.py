from flask import Flask, render_template, request, jsonify, send_file, session, redirect, url_for
import sqlite3
import csv
import io
import os
from datetime import datetime
from functools import wraps
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__)
app.secret_key = "expense_secret_2024"   # change this to any random string

DB_FILE = "database.db"

# ─────────────────────────────────────────
#  DATABASE SETUP
# ─────────────────────────────────────────

def get_db():
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    """Create all tables on first run."""
    with get_db() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS users (
                id         INTEGER PRIMARY KEY AUTOINCREMENT,
                name       TEXT    NOT NULL,
                email      TEXT    NOT NULL UNIQUE,
                phone      TEXT    NOT NULL,
                password   TEXT    NOT NULL,
                created_at TEXT    DEFAULT (datetime('now'))
            );

            CREATE TABLE IF NOT EXISTS expenses (
                id         TEXT    PRIMARY KEY,
                user_id    INTEGER NOT NULL,
                name       TEXT    NOT NULL,
                amount     REAL    NOT NULL,
                category   TEXT    NOT NULL,
                date       TEXT    NOT NULL,
                FOREIGN KEY (user_id) REFERENCES users(id)
            );

            CREATE TABLE IF NOT EXISTS budgets (
                user_id    INTEGER NOT NULL,
                month      TEXT    NOT NULL,
                amount     REAL    NOT NULL,
                PRIMARY KEY (user_id, month),
                FOREIGN KEY (user_id) REFERENCES users(id)
            );
        """)

# ─────────────────────────────────────────
#  AUTH HELPERS
# ─────────────────────────────────────────

def login_required(f):
    """Redirect to login page if user is not logged in."""
    @wraps(f)
    def decorated(*args, **kwargs):
        if "user_id" not in session:
            return redirect(url_for("login_page"))
        return f(*args, **kwargs)
    return decorated

def api_login_required(f):
    """Return 401 JSON if user is not logged in (for API routes)."""
    @wraps(f)
    def decorated(*args, **kwargs):
        if "user_id" not in session:
            return jsonify({"success": False, "message": "Please login first."}), 401
        return f(*args, **kwargs)
    return decorated

# ─────────────────────────────────────────
#  PAGE ROUTES
# ─────────────────────────────────────────

@app.route("/")
@login_required
def index():
    return render_template("index.html", user_name=session["user_name"])

@app.route("/login")
def login_page():
    if "user_id" in session:
        return redirect(url_for("index"))
    return render_template("login.html")

@app.route("/register")
def register_page():
    if "user_id" in session:
        return redirect(url_for("index"))
    return render_template("register.html")

@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("login_page"))

# ─────────────────────────────────────────
#  AUTH API
# ─────────────────────────────────────────

@app.route("/api/register", methods=["POST"])
def api_register():
    data     = request.json or {}
    name     = data.get("name", "").strip()
    email    = data.get("email", "").strip().lower()
    phone    = data.get("phone", "").strip()
    password = data.get("password", "")
    confirm  = data.get("confirm", "")

    # Validate
    errors = []
    if len(name) < 2:
        errors.append("Name must be at least 2 characters.")
    if "@" not in email or "." not in email:
        errors.append("A valid email is required.")
    if len(phone) < 7:
        errors.append("A valid phone number is required.")
    if len(password) < 6:
        errors.append("Password must be at least 6 characters.")
    if password != confirm:
        errors.append("Passwords do not match.")
    if errors:
        return jsonify({"success": False, "message": " ".join(errors)}), 422

    # Save
    try:
        with get_db() as conn:
            conn.execute(
                "INSERT INTO users (name, email, phone, password) VALUES (?, ?, ?, ?)",
                (name, email, phone, generate_password_hash(password))
            )
        return jsonify({"success": True, "message": "Account created! You can now login."})
    except sqlite3.IntegrityError:
        return jsonify({"success": False, "message": "This email is already registered."}), 409


@app.route("/api/login", methods=["POST"])
def api_login():
    data     = request.json or {}
    email    = data.get("email", "").strip().lower()
    password = data.get("password", "")

    if not email or not password:
        return jsonify({"success": False, "message": "Email and password are required."}), 422

    with get_db() as conn:
        user = conn.execute(
            "SELECT * FROM users WHERE email = ?", (email,)
        ).fetchone()

    if user and check_password_hash(user["password"], password):
        session["user_id"]   = user["id"]
        session["user_name"] = user["name"]
        return jsonify({"success": True, "message": f"Welcome back, {user['name']}!", "redirect": "/"})
    else:
        return jsonify({"success": False, "message": "Invalid email or password."}), 401

# ─────────────────────────────────────────
#  EXPENSE API  (all require login)
# ─────────────────────────────────────────

@app.route("/api/expenses", methods=["GET"])
@api_login_required
def get_expenses():
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM expenses WHERE user_id = ? ORDER BY date DESC",
            (session["user_id"],)
        ).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/expenses", methods=["POST"])
@api_login_required
def add_expense():
    data = request.json or {}
    exp_id = datetime.now().strftime("%Y%m%d%H%M%S%f")
    with get_db() as conn:
        conn.execute(
            "INSERT INTO expenses (id, user_id, name, amount, category, date) VALUES (?,?,?,?,?,?)",
            (exp_id, session["user_id"], data["name"], float(data["amount"]), data["category"], data["date"])
        )
    return jsonify({"id": exp_id, "name": data["name"], "amount": float(data["amount"]),
                    "category": data["category"], "date": data["date"]}), 201


@app.route("/api/expenses/<exp_id>", methods=["DELETE"])
@api_login_required
def delete_expense(exp_id):
    with get_db() as conn:
        conn.execute(
            "DELETE FROM expenses WHERE id = ? AND user_id = ?",
            (exp_id, session["user_id"])
        )
    return jsonify({"status": "deleted"})

# ─────────────────────────────────────────
#  BUDGET API
# ─────────────────────────────────────────

@app.route("/api/budgets", methods=["GET"])
@api_login_required
def get_budgets():
    with get_db() as conn:
        rows = conn.execute(
            "SELECT month, amount FROM budgets WHERE user_id = ?",
            (session["user_id"],)
        ).fetchall()
    return jsonify({r["month"]: r["amount"] for r in rows})


@app.route("/api/budgets", methods=["POST"])
@api_login_required
def save_budget():
    data = request.json or {}
    with get_db() as conn:
        conn.execute(
            "INSERT INTO budgets (user_id, month, amount) VALUES (?,?,?) "
            "ON CONFLICT(user_id, month) DO UPDATE SET amount=excluded.amount",
            (session["user_id"], data["month"], float(data["budget"]))
        )
    return jsonify({"status": "saved"})

# ─────────────────────────────────────────
#  CSV EXPORT
# ─────────────────────────────────────────

@app.route("/api/export/<month>")
@login_required
def export_csv(month):
    with get_db() as conn:
        rows = conn.execute(
            "SELECT name, category, amount, date FROM expenses "
            "WHERE user_id = ? AND date LIKE ? ORDER BY date",
            (session["user_id"], f"{month}%")
        ).fetchall()

    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(["Description", "Category", "Amount (INR)", "Date"])
    for r in rows:
        writer.writerow([r["name"], r["category"], r["amount"], r["date"]])
    output.seek(0)

    return send_file(
        io.BytesIO(output.getvalue().encode()),
        mimetype="text/csv",
        as_attachment=True,
        download_name=f"expenses_{month}.csv"
    )

# ─────────────────────────────────────────
#  RUN
# ─────────────────────────────────────────

if __name__ == "__main__":
    init_db()
    print("=" * 50)
    print("  Expense Tracker running!")
    print("  Open: http://localhost:5000")
    print("=" * 50)
    app.run(debug=True)
