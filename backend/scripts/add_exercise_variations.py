"""Add exercise variations to the local NextRep SQLite catalog."""
from pathlib import Path
import sqlite3

EXERCISES = [
    ("Dumbbell Hammer Curl", "Biceps", "Dumbbells"),
    ("Cable Hammer Curl", "Biceps", "Cable machine and rope attachment"),
    ("Single-Arm Bayesian Curl", "Biceps", "Cable machine and single handle"),
    ("Cross-Body Hammer Curl", "Biceps", "Dumbbells"),
    ("Spider Curl", "Biceps", "Dumbbells and incline bench"),
    ("EZ-Bar Curl", "Biceps", "EZ bar"),
    ("Zottman Curl", "Forearms", "Dumbbells"),
    ("45-Degree Back Extension (Hyperextension)", "Lower Back", "45-degree back extension bench"),
    ("Horizontal Back Extension", "Lower Back", "Roman chair"),
    ("Single-Arm Dumbbell Row", "Lats", "Dumbbell and bench"),
    ("Barbell Bench Press", "Chest", "Barbell and flat bench"),
    ("Incline Dumbbell Press", "Chest", "Dumbbells and incline bench"),
    ("Push-Up", "Chest", "Bodyweight"),
    ("Pec Deck Fly", "Chest", "Pec deck machine"),
    ("Cable Chest Fly", "Chest", "Cable crossover machine"),
    ("Rope Pushdown", "Triceps", "Cable machine and rope attachment"),
    ("Overhead Cable Triceps Extension", "Triceps", "Cable machine and rope attachment"),
    ("Lying Triceps Extension", "Triceps", "EZ bar and bench"),
    ("Close-Grip Bench Press", "Triceps", "Barbell and flat bench"),
    ("Seated Dumbbell Shoulder Press", "Shoulders", "Dumbbells and bench"),
    ("Lateral Raise", "Shoulders", "Dumbbells"),
    ("Reverse Pec Deck", "Shoulders", "Reverse fly machine"),
    ("Single-Arm Cable Lateral Raise", "Shoulders", "Cable machine and single handle"),
    ("Pull-Up", "Lats", "Pull-up bar"),
    ("Lat Pulldown", "Lats", "Lat pulldown machine"),
    ("Straight-Arm Pulldown", "Lats", "Cable machine and straight bar"),
    ("Seated Cable Row", "Middle Back", "Cable row machine"),
    ("Chest-Supported Row", "Middle Back", "Dumbbells and incline bench"),
    ("Dumbbell Shrug", "Traps", "Dumbbells"),
    ("Back Squat", "Quadriceps", "Barbell and squat rack"),
    ("Leg Press", "Quadriceps", "Leg press machine"),
    ("Leg Extension", "Quadriceps", "Leg extension machine"),
    ("Goblet Squat", "Quadriceps", "Dumbbell or kettlebell"),
    ("Bulgarian Split Squat", "Quadriceps", "Bench, optional dumbbells"),
    ("Romanian Deadlift", "Hamstrings", "Barbell"),
    ("Seated Leg Curl", "Hamstrings", "Seated leg curl machine"),
    ("Lying Leg Curl", "Hamstrings", "Lying leg curl machine"),
    ("Hip Thrust", "Glutes", "Barbell and bench"),
    ("Glute Bridge", "Glutes", "Bodyweight"),
    ("Cable Kickback", "Glutes", "Cable machine and ankle strap"),
    ("Machine Hip Abduction", "Hip Abductors", "Hip abduction machine"),
    ("Lateral Band Walk", "Hip Abductors", "Resistance loop"),
    ("Machine Hip Adduction", "Hip Adductors", "Hip adduction machine"),
    ("Standing Calf Raise", "Calves", "Bodyweight or calf raise machine"),
    ("Seated Calf Raise", "Calves", "Seated calf raise machine"),
    ("Front Plank", "Abdominals", "Bodyweight"),
    ("Cable Crunch", "Abdominals", "Cable machine and rope attachment"),
    ("Dead Bug", "Abdominals", "Bodyweight"),
    ("Side Plank", "Obliques", "Bodyweight"),
    ("Pallof Press", "Obliques", "Cable machine or resistance band"),
]


def main():
    database = Path(__file__).resolve().parents[1] / "nextrep.db"
    connection = sqlite3.connect(database.as_uri() + "?mode=rw", uri=True)
    try:
        with connection:
            connection.execute("BEGIN IMMEDIATE")
            connection.executemany(
                """INSERT INTO exercise (name, muscle_group, equipment)
                   SELECT ?, ?, ? WHERE NOT EXISTS (
                       SELECT 1 FROM exercise WHERE lower(trim(name)) = lower(?)
                   )""",
                [(*exercise, exercise[0]) for exercise in EXERCISES],
            )
            print(f"Added {connection.total_changes} exercises to the local catalog.")
    finally:
        connection.close()


if __name__ == "__main__":
    main()
