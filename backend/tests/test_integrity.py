import pytest
from sqlalchemy.exc import IntegrityError
from sqlmodel import text


def test_permissions(client, auth_headers, admin_headers):
    endpoint = "/api/v1/exercises/"
    payload = {"name": "Test"}
    assert client.post(endpoint, json=payload).status_code == 401
    assert client.post(endpoint, json=payload, headers=auth_headers).status_code == 403
    assert client.post(endpoint, json={"name": "  "}, headers=admin_headers).status_code == 422
    account = {"email": "new@example.com", "password": "test-password"}
    assert client.post("/api/v1/auth/register-admin", json=account, headers=admin_headers).status_code == 403


def test_email(client, verified_signup):
    payload = {"email": " Person@EXAMPLE.COM ", "password": "password123"}
    payload.update(verified_signup(payload["email"]))
    url = "/api/v1/auth/register"
    assert client.post(url, json=payload).json()["email"] == "person@example.com"
    assert client.post(url, json={**payload, "email": "person@example.com"}).status_code == 400
    assert client.post(url, json={**payload, "email": "broken"}).status_code == 422
    assert client.post("/api/v1/auth/login", data={"username": payload["email"],
                       "password": payload["password"]}).status_code == 200


def test_throttle(client):
    for i in range(11):
        response = client.post("/api/v1/auth/login", data={"username": "unknown", "password": "bad"})
        assert response.status_code == (401 if i < 10 else 429)


def test_integrity(client, auth_headers, sample_exercise, session):
    sid = client.post("/api/v1/sessions/", json={"date": "2026-10-01"}, headers=auth_headers).json()["id"]
    url = f"/api/v1/workout-sets/{sid}"
    data = dict(exercise_id=sample_exercise["id"], set_number=1, weight=0, reps=5)

    def post(**overrides):
        return client.post(url, json={**data, **overrides}, headers=auth_headers).status_code

    assert post(exercise_id=999) == 404
    for bad in [dict(weight=-1), dict(set_number=0), dict(reps=0), dict(rpe=11), dict(rpe=0)]:
        assert post(**bad) == 422
    assert post() == 200
    assert post() == 409
    assert session.exec(text("PRAGMA foreign_keys")).scalar() == 1
    for ex, reps in [(999, 1), (sample_exercise["id"], 0)]:
        with pytest.raises(IntegrityError):
            session.exec(text("INSERT INTO workoutset(session_id, exercise_id, set_number, weight, reps) "
                              "VALUES(:sid, :ex, 2, 10, :reps)"), params=dict(sid=sid, ex=ex, reps=reps))
        session.rollback()
