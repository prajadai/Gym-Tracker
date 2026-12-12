"""Canonical emails, single superadmin and valid unique sets."""
from alembic import op
import sqlalchemy as sa

revision = "c814ac5bc871"
down_revision = "ae431cc10e20"
branch_labels = depends_on = None


def change(up):
    conn = op.get_bind()
    sqlite = conn.dialect.name == "sqlite"
    triggers = []
    if sqlite:
        # Batch rebuilds discard triggers. Preserve the protection installed by ae431cc10e20.
        triggers = conn.exec_driver_sql(
            "SELECT sql FROM sqlite_master WHERE type='trigger' AND tbl_name='user'"
        ).scalars().all()
        if conn.exec_driver_sql("PRAGMA foreign_key_check").first():
            raise RuntimeError("Resolve orphaned records before upgrading")
    if up:
        checks = [
            ('SELECT 1 FROM "user" GROUP BY lower(trim(email)) HAVING count(*) > 1', "duplicate emails"),
            ('SELECT 1 FROM "user" WHERE trim(email)=\'\' OR (is_superadmin AND NOT is_admin)', "invalid accounts"),
            ('SELECT 1 FROM "user" WHERE is_superadmin GROUP BY is_superadmin HAVING count(*) > 1', "multiple superadmins"),
            ("SELECT 1 FROM workoutset GROUP BY session_id,exercise_id,set_number HAVING count(*) > 1", "duplicate sets"),
            ("SELECT 1 FROM workoutset WHERE set_number<=0 OR reps<=0 OR weight<0 OR rpe NOT BETWEEN 1 AND 10", "invalid sets"),
        ]
        for query, issue in checks:
            if conn.execute(sa.text(query)).first():
                raise RuntimeError(f"Resolve {issue} before upgrading")
        conn.execute(sa.text('UPDATE "user" SET email=lower(trim(email)) WHERE email<>lower(trim(email))'))
    else:
        op.drop_index("uq_single_superadmin", table_name="user")

    with op.batch_alter_table("user") as batch:
        if up:
            for col in ("is_admin", "is_superadmin"):
                batch.alter_column(col, existing_type=sa.Boolean(), server_default=sa.false())
            batch.create_check_constraint("ck_user_email", "email = lower(trim(email)) AND length(email) > 0")
            batch.create_check_constraint("ck_superadmin_role", "NOT is_superadmin OR is_admin")
        else:
            batch.drop_constraint("ck_user_email", type_="check")
            batch.drop_constraint("ck_superadmin_role", type_="check")
    for ddl in triggers:
        conn.exec_driver_sql(ddl)
    if up:
        op.create_index("uq_single_superadmin", "user", ["is_superadmin"], unique=True,
                        sqlite_where=sa.text("is_superadmin"), postgresql_where=sa.text("is_superadmin"))
    with op.batch_alter_table("workoutset") as batch:
        if up:
            batch.create_check_constraint("ck_workoutset_values",
                "set_number > 0 AND reps > 0 AND weight >= 0 AND rpe BETWEEN 1 AND 10")
            batch.create_unique_constraint("uq_session_exercise_set", ["session_id", "exercise_id", "set_number"])
        else:
            batch.drop_constraint("ck_workoutset_values", type_="check")
            batch.drop_constraint("uq_session_exercise_set", type_="unique")


def upgrade():
    change(True)


def downgrade():
    change(False)
