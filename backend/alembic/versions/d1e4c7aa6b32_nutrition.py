"""Store optional macros, personal goals, reusable entries and body measurements."""
from alembic import op
import sqlalchemy as sa

revision = "d1e4c7aa6b32"
down_revision = "f60e74cb1a90"
branch_labels = depends_on = None


def macros():
    return [sa.Column(name, sa.Float()) for name in ("protein", "carbs", "fat")]


def owner(primary=False):
    return sa.Column("user_id", sa.Integer(), sa.ForeignKey("user.id", ondelete="CASCADE"),
                     nullable=False, primary_key=primary)


def upgrade():
    for column in macros():
        op.add_column("meal", column)
    op.add_column("meal", sa.Column("kind", sa.String(), nullable=False, server_default="meal"))
    op.create_table("mealtemplate", sa.Column("id", sa.Integer(), primary_key=True), owner(),
                    sa.Column("description", sa.String(300), nullable=False),
                    sa.Column("kind", sa.String(), nullable=False),
                    sa.Column("calories", sa.Integer(), nullable=False), *macros())
    op.create_index("ix_mealtemplate_user_id", "mealtemplate", ["user_id"])
    op.create_table("nutritiongoal", owner(True), sa.Column("calories", sa.Integer()), *macros())
    op.create_table("measurement", owner(True), sa.Column("day", sa.Date(), primary_key=True),
                    sa.Column("weight_kg", sa.Float()), sa.Column("waist_cm", sa.Float()))


def downgrade():
    for table in ("measurement", "nutritiongoal", "mealtemplate"):
        op.drop_table(table)
    for name in ("kind", "protein", "carbs", "fat"):
        op.drop_column("meal", name)
