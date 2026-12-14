"""Allow users to name workout sessions."""
from alembic import op
import sqlalchemy as sa

revision = "98ac10b6ad73"
down_revision = "b7056b1c214f"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("workoutsession", sa.Column("name", sa.String(100), nullable=True))


def downgrade():
    op.drop_column("workoutsession", "name")
