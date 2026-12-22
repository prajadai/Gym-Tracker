"""Support retryable writes and persistent sign-in."""
from alembic import op
import sqlalchemy as sa

revision = "b926127c84ac"
down_revision = "efa742b314a0"

def upgrade():
    for table, owner in [("workoutset", "session_id"), ("meal", "user_id")]:
        op.add_column(table, sa.Column("client_id", sa.String(), nullable=True))
        op.create_index(f"uq_{table}_client", table, [owner, "client_id"], unique=True)
    op.create_index("ix_sessions_user_date", "workoutsession", ["user_id", "date"])
    op.create_index("ix_meals_user_day", "meal", ["user_id", "day"])
    op.create_table("loginsession", sa.Column("digest", sa.String(), primary_key=True),
                    sa.Column("user_id", sa.Integer(), sa.ForeignKey("user.id", ondelete="CASCADE"), nullable=False),
                    sa.Column("version", sa.Integer(), nullable=False), sa.Column("expires", sa.Integer(), nullable=False))

def downgrade():
    op.drop_table("loginsession")
    op.drop_index("ix_sessions_user_date", table_name="workoutsession")
    op.drop_index("ix_meals_user_day", table_name="meal")
    for table in ["meal", "workoutset"]:
        op.drop_index(f"uq_{table}_client", table_name=table)
        op.drop_column(table, "client_id")
