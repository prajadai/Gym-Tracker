"""Short-lived verification challenges for public registration."""
from alembic import op
import sqlalchemy as sa

revision = "37ac11ed2c64"
down_revision = "b8b57e27cf12"
branch_labels = depends_on = None


def upgrade():
    op.create_table(
        "signupcode",
        sa.Column("email_key", sa.String(64), primary_key=True),
        sa.Column("digest", sa.String(64), nullable=False),
        sa.Column("sent_at", sa.Integer(), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
    )


def downgrade():
    op.drop_table("signupcode")
