"""Store elapsed seconds for timed sets."""
from alembic import op
import sqlalchemy as sa

revision = "a29bc89e217f"
down_revision = "74fec39be62a"
branch_labels = depends_on = None


def upgrade():
    with op.batch_alter_table("workoutset") as batch:
        batch.add_column(sa.Column("duration_seconds", sa.Integer(), nullable=True))
        batch.alter_column("reps", existing_type=sa.Integer(), nullable=True)
        batch.create_check_constraint("ck_set_measurement",
            "(reps IS NOT NULL AND duration_seconds IS NULL) OR "
            "(reps IS NULL AND duration_seconds IS NOT NULL AND duration_seconds > 0)")


def downgrade():
    if op.get_bind().execute(sa.text("SELECT 1 FROM workoutset WHERE reps IS NULL LIMIT 1")).first():
        raise RuntimeError("Timed sets cannot be represented in the previous schema.")
    with op.batch_alter_table("workoutset") as batch:
        batch.drop_constraint("ck_set_measurement", type_="check")
        batch.alter_column("reps", existing_type=sa.Integer(), nullable=False)
        batch.drop_column("duration_seconds")
