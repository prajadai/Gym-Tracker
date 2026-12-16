"""Keep a daily Gemini request counter per user."""
from alembic import op
import sqlalchemy as sa

revision = "b8b57e27cf12"
down_revision = "d1e4c7aa6b32"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "mealestimateusage",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("user.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("day", sa.Date(), nullable=False),
        sa.Column("used", sa.Integer(), nullable=False),
    )


def downgrade():
    op.drop_table("mealestimateusage")
