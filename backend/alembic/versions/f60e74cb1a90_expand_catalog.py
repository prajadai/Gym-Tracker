"""Add missing workout-history exercises and common gym movements."""
from alembic import op
import sqlalchemy as sa

revision = "f60e74cb1a90"
down_revision = "a29bc89e217f"
branch_labels = depends_on = None

EXERCISES = [
    ('Biceps 21s', 'Biceps', None),
    ('Cable Triceps Pushdown', 'Triceps', None),
    ('Close-Grip EZ-Bar Curl', 'Biceps', None),
    ('Dumbbell Lunge', 'Quadriceps', None),
    ('Dumbbell Raise', 'Shoulders', None),
    ('EZ-Bar Cable Pushdown', 'Triceps', None),
    ('Hammer-Grip Lat Pulldown', 'Lats', None),
    ('Hamstring Curl', 'Hamstrings', None),
    ('Incline Barbell Bench Press', 'Chest', None),
    ('Machine Chest Press', 'Chest', None),
    ('Overhead EZ-Bar Cable Extension', 'Triceps', None),
    ('Reverse Cable Fly', 'Shoulders', None),
    ('Reverse-Grip Cable Pushdown', 'Triceps', None),
    ('Rope Lat Pulldown', 'Lats', None),
    ('Rope Reverse Pullback', 'Shoulders', None),
    ('Seated Machine Row', 'Middle Back', None),
    ('Wide-Stance Squat', 'Hip Adductors', None),
    ('Bodyweight Squat', 'Quadriceps', 'Bodyweight'),
    ('Dumbbell Bench Press', 'Chest', 'Dumbbells and flat bench'),
    ('Parallel-Bar Dip', 'Triceps', 'Bodyweight and parallel bars'),
    ('Dumbbell Biceps Curl', 'Biceps', 'Dumbbells'),
    ('Dumbbell Step-Up', 'Quadriceps', 'Dumbbells and box'),
    ('Arnold Press', 'Shoulders', 'Dumbbells'),
]


def upgrade():
    statement = sa.text("""
        INSERT INTO exercise (name, muscle_group, equipment)
        SELECT :name, :muscle, :equipment
        WHERE NOT EXISTS (SELECT 1 FROM exercise WHERE lower(trim(name)) = lower(:name))
    """)
    op.get_bind().execute(statement, [
        {"name": name, "muscle": muscle, "equipment": equipment}
        for name, muscle, equipment in EXERCISES
    ])


def downgrade():
    # Catalog rows may already belong to logged workouts.
    pass
