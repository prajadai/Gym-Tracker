"""Add password recovery and session revocation."""
from alembic import op
import sqlalchemy as sa

revision = "f13272ac309d"
down_revision = "c814ac5bc871"
branch_labels = depends_on = None


def upgrade():
    op.add_column("user", sa.Column("auth_version", sa.Integer(), nullable=False, server_default="0"))
    op.add_column("user", sa.Column("reset_digest", sa.String(64)))
    op.add_column("user", sa.Column("reset_expires", sa.Integer()))
    op.create_index("ix_user_reset_digest", "user", ["reset_digest"], unique=True)


def downgrade():
    op.drop_index("ix_user_reset_digest", table_name="user")
    for column in ("reset_expires", "reset_digest", "auth_version"):
        op.drop_column("user", column)
