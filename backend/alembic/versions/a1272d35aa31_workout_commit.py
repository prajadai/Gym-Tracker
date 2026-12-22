"""Deduplicate whole workout submissions."""
import sqlalchemy as sa
from alembic import op

revision = "a1272d35aa31"
down_revision = "b926127c84ac"

def upgrade():
    op.add_column("workoutsession", sa.Column("client_id", sa.String(), nullable=True))
    op.create_index("uq_workout_client", "workoutsession", ["client_id"], unique=True)

def downgrade():
    op.drop_index("uq_workout_client", table_name="workoutsession")
    op.drop_column("workoutsession", "client_id")
