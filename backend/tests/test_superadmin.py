from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from types import SimpleNamespace

from alembic import command
from alembic.config import Config
from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, create_engine, select, text

from app import main
from app.auth.dependencies import get_current_admin, get_current_user
from app.models.user import User
from app.routers.admin import delete_user
from app.routers.auth import login


class SuperadminTest(TestCase):
    def test_protected_account(self):
        with TemporaryDirectory() as folder, patch.multiple(
            main.settings, database_url=f"sqlite:///{folder}/test.db",
            superadmin_email="root@example.com", superadmin_password="test-password",
        ):
            command.upgrade(Config("alembic.ini"), "head")
            engine = create_engine(main.settings.database_url)
            with patch.object(main, "engine", engine):
                main.sync_super_admin()
                main.sync_super_admin()
            with Session(engine) as db:
                user = db.exec(select(User)).one()
                form = SimpleNamespace(username=user.email, password="test-password")
                token = login(form, db)["access_token"]
                admin = get_current_admin(get_current_user(token, db))
                self.assertTrue(admin.is_superadmin)
                with self.assertRaises(HTTPException) as error:
                    delete_user(user.id, admin, db)
                self.assertEqual(error.exception.status_code, 403)
                for sql in ("DELETE FROM user", "UPDATE user SET is_superadmin = 0",
                            "INSERT OR REPLACE INTO user SELECT * FROM user"):
                    with self.assertRaises(IntegrityError):
                        db.exec(text(sql))
                    db.rollback()
                regular = User(username="other", email="other@example.com", hashed_password="unused")
                db.add(regular)
                db.commit()
                delete_user(regular.id, admin, db)
                self.assertTrue(db.exec(select(User)).one().is_superadmin)
            engine.dispose()
