"""
StudyHub - Flask Backend
========================
Serves flashcards and multiple-choice quiz questions from an SQLite database.
Exposes a simple REST API consumed by the frontend via Fetch API calls.
"""

from flask import Flask, jsonify, request, render_template
from flask_cors import CORS
import sqlite3
import os
import random

app = Flask(__name__)
CORS(app)  # Allow cross-origin requests (useful during local dev)

DB_PATH = os.path.join(os.path.dirname(__file__), "studyhub.db")

# ─────────────────────────────────────────────
# Database helpers
# ─────────────────────────────────────────────

def get_db():
    """Open a new SQLite connection for the current request."""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row   # Access columns by name, not index
    return conn


def init_db():
    """
    Create tables and seed sample data if the database doesn't exist yet.
    Run once on first startup.
    """
    with get_db() as conn:
        conn.executescript("""
            -- ── Subjects / modules ──────────────────────────────────────────
            CREATE TABLE IF NOT EXISTS subjects (
                id      INTEGER PRIMARY KEY AUTOINCREMENT,
                name    TEXT NOT NULL,
                icon    TEXT NOT NULL   -- emoji used in the UI
            );

            -- ── Flashcards ───────────────────────────────────────────────────
            CREATE TABLE IF NOT EXISTS flashcards (
                id          INTEGER PRIMARY KEY AUTOINCREMENT,
                subject_id  INTEGER NOT NULL REFERENCES subjects(id),
                front       TEXT NOT NULL,   -- question / term
                back        TEXT NOT NULL    -- answer / definition
            );

            -- ── Quiz questions (multiple-choice) ─────────────────────────────
            CREATE TABLE IF NOT EXISTS quiz_questions (
                id              INTEGER PRIMARY KEY AUTOINCREMENT,
                subject_id      INTEGER NOT NULL REFERENCES subjects(id),
                question        TEXT NOT NULL,
                option_a        TEXT NOT NULL,
                option_b        TEXT NOT NULL,
                option_c        TEXT NOT NULL,
                option_d        TEXT NOT NULL,
                correct_option  TEXT NOT NULL,   -- 'a', 'b', 'c', or 'd'
                explanation     TEXT NOT NULL    -- shown after answering
            );
        """)

        # Only seed if tables are empty
        existing = conn.execute("SELECT COUNT(*) FROM subjects").fetchone()[0]
        if existing == 0:
            _seed_data(conn)


def _seed_data(conn):
    """Insert realistic sample data covering Pathology and Biochemistry."""

    # ── Subjects ──────────────────────────────────────────────────────────────
    subjects = [
        ("Pathology",    "🔬"),
        ("Biochemistry", "⚗️"),
        ("Physiology",   "🫀"),
    ]
    conn.executemany(
        "INSERT INTO subjects (name, icon) VALUES (?, ?)", subjects
    )

    # ── Flashcards ────────────────────────────────────────────────────────────
    flashcards = [
        # Pathology (subject_id = 1)
        (1, "What is necrosis?",
            "Necrosis is uncontrolled cell death caused by external injury (toxins, ischemia), "
            "resulting in cell swelling, membrane rupture, and an inflammatory response."),
        (1, "Distinguish apoptosis from necrosis.",
            "Apoptosis is programmed, energy-dependent cell death producing apoptotic bodies "
            "with NO inflammation. Necrosis is uncontrolled, causes inflammation, and involves "
            "cell lysis."),
        (1, "What characterises caseous necrosis?",
            "Cheese-like (caseous) appearance. Hallmark of tuberculosis granulomas. "
            "Structureless debris surrounded by a granulomatous inflammatory wall."),

        # Biochemistry (subject_id = 2)
        (2, "What is the rate-limiting enzyme of glycolysis?",
            "Phosphofructokinase-1 (PFK-1). It is allosterically inhibited by ATP and citrate, "
            "and activated by AMP and fructose-2,6-bisphosphate."),
        (2, "Describe the Cori cycle.",
            "Lactate produced by exercising muscle is transported to the liver, converted back "
            "to glucose via gluconeogenesis, and returned to muscle — transferring the metabolic "
            "burden to the liver."),

        # Physiology (subject_id = 3)
        (3, "What is the Frank-Starling law?",
            "Increased venous return stretches ventricular myocytes → greater overlap of "
            "actin-myosin cross-bridges → stronger contraction (increased stroke volume) "
            "without changing heart rate."),
    ]
    conn.executemany(
        "INSERT INTO flashcards (subject_id, front, back) VALUES (?, ?, ?)",
        flashcards,
    )

    # ── Quiz questions ────────────────────────────────────────────────────────
    quiz_questions = [
        # Pathology
        (1,
         "A biopsy reveals structureless, cheese-like debris enclosed by epithelioid macrophages. "
         "Which organism is MOST likely responsible?",
         "Staphylococcus aureus",
         "Mycobacterium tuberculosis",
         "Candida albicans",
         "Aspergillus fumigatus",
         "b",
         "Caseous necrosis enclosed by a granuloma is the hallmark of Mycobacterium tuberculosis "
         "infection. The other organisms typically produce liquefactive or suppurative necrosis."),

        # Pathology
        (1,
         "Which type of cell death requires energy (ATP) and proceeds WITHOUT triggering inflammation?",
         "Coagulative necrosis",
         "Liquefactive necrosis",
         "Apoptosis",
         "Fat necrosis",
         "c",
         "Apoptosis ('programmed cell death') is an active, energy-dependent process orchestrated "
         "by caspases. Dying cells shrink and form apoptotic bodies engulfed by neighbouring cells, "
         "so no inflammatory mediators are released."),

        # Biochemistry
        (2,
         "Which enzyme catalyses the committed (rate-limiting) step of glycolysis?",
         "Hexokinase",
         "Phosphoglucose isomerase",
         "Phosphofructokinase-1 (PFK-1)",
         "Pyruvate kinase",
         "c",
         "PFK-1 catalyses the phosphorylation of fructose-6-phosphate to fructose-1,6-bisphosphate. "
         "It is the key regulatory enzyme: inhibited by high ATP/citrate and activated by AMP and "
         "fructose-2,6-bisphosphate."),

        # Biochemistry
        (2,
         "In the Cori cycle, lactate produced by skeletal muscle is converted to glucose in which organ?",
         "Kidney",
         "Heart",
         "Liver",
         "Brain",
         "c",
         "The liver converts lactate → pyruvate → glucose via gluconeogenesis (requires ATP). "
         "This glucose is then exported back to muscle, effectively 'paying off' the oxygen debt "
         "from anaerobic glycolysis."),

        # Physiology
        (3,
         "According to the Frank-Starling mechanism, increased ventricular end-diastolic volume leads to:",
         "Decreased heart rate via the baroreceptor reflex",
         "Increased stroke volume due to greater myocyte stretch",
         "Release of atrial natriuretic peptide only",
         "Decreased contractility via calcium channel inhibition",
         "b",
         "Greater stretch increases the overlap of actin-myosin filaments, allowing more "
         "cross-bridges to form and producing a stronger contraction — raising stroke volume. "
         "This intrinsic mechanism is independent of neural or hormonal input."),
    ]
    conn.executemany(
        """INSERT INTO quiz_questions
               (subject_id, question, option_a, option_b, option_c, option_d,
                correct_option, explanation)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
        quiz_questions,
    )


# ─────────────────────────────────────────────
# Routes — HTML
# ─────────────────────────────────────────────

@app.route("/")
def index():
    """Serve the single-page application shell."""
    return render_template("index.html")


# ─────────────────────────────────────────────
# Routes — REST API
# ─────────────────────────────────────────────

@app.route("/api/subjects")
def get_subjects():
    """Return all subjects with flashcard and quiz counts."""
    with get_db() as conn:
        rows = conn.execute("""
            SELECT
                s.id, s.name, s.icon,
                (SELECT COUNT(*) FROM flashcards    WHERE subject_id = s.id) AS flashcard_count,
                (SELECT COUNT(*) FROM quiz_questions WHERE subject_id = s.id) AS quiz_count
            FROM subjects s
            ORDER BY s.id
        """).fetchall()
    return jsonify([dict(r) for r in rows])


@app.route("/api/flashcards/<int:subject_id>")
def get_flashcards(subject_id):
    """Return all flashcards for a subject, shuffled."""
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, front, back FROM flashcards WHERE subject_id = ? ORDER BY id",
            (subject_id,),
        ).fetchall()
    cards = [dict(r) for r in rows]
    random.shuffle(cards)
    return jsonify(cards)


@app.route("/api/quiz/<int:subject_id>")
def get_quiz(subject_id):
    """Return quiz questions for a subject (options shuffled per question)."""
    with get_db() as conn:
        rows = conn.execute(
            """SELECT id, question, option_a, option_b, option_c, option_d,
                      correct_option, explanation
               FROM quiz_questions
               WHERE subject_id = ?
               ORDER BY id""",
            (subject_id,),
        ).fetchall()

    questions = []
    for r in rows:
        # Build options list and shuffle so 'correct' position varies each load
        options_map = {
            "a": r["option_a"], "b": r["option_b"],
            "c": r["option_c"], "d": r["option_d"],
        }
        keys = list(options_map.keys())
        random.shuffle(keys)
        shuffled_options = [{"key": k, "text": options_map[k]} for k in keys]
        questions.append({
            "id":             r["id"],
            "question":       r["question"],
            "options":        shuffled_options,
            "correct_option": r["correct_option"],
            "explanation":    r["explanation"],
        })

    return jsonify(questions)


@app.route("/api/check_answer", methods=["POST"])
def check_answer():
    """
    Validate a submitted quiz answer.
    Expects JSON: { "question_id": int, "selected_option": "a"|"b"|"c"|"d" }
    Returns:      { "correct": bool, "correct_option": str, "explanation": str }
    """
    data = request.get_json()
    if not data or "question_id" not in data or "selected_option" not in data:
        return jsonify({"error": "Invalid request body"}), 400

    with get_db() as conn:
        row = conn.execute(
            "SELECT correct_option, explanation FROM quiz_questions WHERE id = ?",
            (data["question_id"],),
        ).fetchone()

    if not row:
        return jsonify({"error": "Question not found"}), 404

    is_correct = data["selected_option"].lower() == row["correct_option"].lower()
    return jsonify({
        "correct":        is_correct,
        "correct_option": row["correct_option"],
        "explanation":    row["explanation"],
    })


# ─────────────────────────────────────────────
# Startup
# ─────────────────────────────────────────────

if __name__ == "__main__":
    init_db()
    print("✅  Database ready. Starting StudyHub on http://127.0.0.1:5000")
    import os
    app.run(host="0.0.0.0", port=int(os.environ.get("PORT", 5000)))