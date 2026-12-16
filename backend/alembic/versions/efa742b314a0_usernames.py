"""Give existing accounts unique handles without rebuilding the protected user table."""
from alembic import op
import sqlalchemy as sa

revision = "efa742b314a0"
down_revision = "37ac11ed2c64"
branch_labels = depends_on = None


def upgrade():
    db = op.get_bind()
    op.add_column("user", sa.Column("username", sa.String(), nullable=False, server_default=""))
    rows = db.execute(sa.text('SELECT id, email FROM "user" ORDER BY id')).all()
    prefixes = {row.email.partition("@")[0].lower() for row in rows}
    used = set()
    for row in rows:
        base = row.email.partition("@")[0].lower()
        name = base
        suffix = 2
        while name in used or (name != base and name in prefixes):
            name = f"{base}_{suffix}"
            suffix += 1
        used.add(name)
        db.execute(sa.text('UPDATE "user" SET username=:name WHERE id=:id'),
                   {"name": name, "id": row.id})
    if db.dialect.name == "postgresql":
        op.alter_column("user", "username", server_default=None)
    op.create_index("uq_user_username", "user", [sa.text("lower(username)")], unique=True)
    if db.dialect.name == "sqlite":
        # A username collision can otherwise replace the protected row via SQLite REPLACE.
        for action in ("INSERT", "UPDATE"):
            exclude_self = "AND id != OLD.id" if action == "UPDATE" else ""
            op.execute(f"""CREATE TRIGGER guard_username_{action} BEFORE {action} ON user
                WHEN trim(NEW.username) = '' OR EXISTS (
                    SELECT 1 FROM user WHERE is_superadmin AND lower(username) = lower(NEW.username)
                    {exclude_self})
                BEGIN SELECT RAISE(ABORT, 'Invalid or protected username'); END""")


def downgrade():
    if op.get_bind().dialect.name == "sqlite":
        for action in ("INSERT", "UPDATE"):
            op.execute(f"DROP TRIGGER guard_username_{action}")
    op.drop_index("uq_user_username", table_name="user")
    op.drop_column("user", "username")
