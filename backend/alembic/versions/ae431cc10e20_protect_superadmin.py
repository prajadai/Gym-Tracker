"""Prevent deletion or demotion of superadmins."""
from alembic import op

revision = "ae431cc10e20"
down_revision = "b763a351aead"
branch_labels = None
depends_on = None


def upgrade():
    if op.get_bind().dialect.name == "sqlite":
        # SQLite REPLACE can bypass DELETE triggers on conflicting keys.
        for name, event, condition in [
            ("delete", "DELETE", "OLD.is_superadmin"),
            ("insert", "INSERT", """EXISTS (SELECT 1 FROM user WHERE is_superadmin
                AND (id = NEW.id OR email = NEW.email))"""),
            ("update", "UPDATE", """(OLD.is_superadmin AND
                (NOT NEW.is_superadmin OR NOT NEW.is_admin OR NEW.id != OLD.id))
                OR EXISTS (SELECT 1 FROM user WHERE is_superadmin AND id != OLD.id
                AND (id = NEW.id OR email = NEW.email))"""),
        ]:
            op.execute(f"""CREATE TRIGGER protect_superadmin_{name}
                BEFORE {event} ON user WHEN {condition}
                BEGIN SELECT RAISE(ABORT, 'Protected superadmin'); END""")
    else:
        op.execute("""
            CREATE FUNCTION protect_superadmin() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                IF TG_OP = 'DELETE' THEN
                    IF OLD.is_superadmin THEN RAISE EXCEPTION 'Protected superadmin'; END IF;
                    RETURN OLD;
                END IF;
                IF OLD.is_superadmin AND
                    (NOT NEW.is_superadmin OR NOT NEW.is_admin OR NEW.id != OLD.id)
                THEN RAISE EXCEPTION 'Protected superadmin'; END IF;
                RETURN NEW;
            END; $$""")
        op.execute("""CREATE TRIGGER protect_superadmin BEFORE DELETE OR UPDATE
            ON "user" FOR EACH ROW EXECUTE FUNCTION protect_superadmin()""")


def downgrade():
    if op.get_bind().dialect.name == "sqlite":
        for name in ("delete", "insert", "update"):
            op.execute(f"DROP TRIGGER protect_superadmin_{name}")
    else:
        op.execute('DROP TRIGGER protect_superadmin ON "user"')
        op.execute("DROP FUNCTION protect_superadmin()")
