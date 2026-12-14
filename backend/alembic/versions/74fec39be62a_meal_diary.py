"""Store confirmed meal estimates by user and local date."""
from alembic import op
import sqlalchemy as sa

revision = "74fec39be62a"
down_revision = "98ac10b6ad73"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("meal",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("description", sa.String(300), nullable=False),
        sa.Column("calories", sa.Integer(), nullable=False))
    op.create_index("ix_meal_user_id", "meal", ["user_id"])


def downgrade():
    op.drop_table("meal")
