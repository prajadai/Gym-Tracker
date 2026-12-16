from app.services import signup_codes

SEND = "/api/v1/auth/signup-code"
VERIFY = "/api/v1/auth/verify-code"
REGISTER = "/api/v1/auth/register"
USER = {"email": "signup@example.com", "password": "test-password"}


def test_code_required_and_single_use(client, signup_code, session):
    code = signup_code(USER["email"])
    assert client.post(REGISTER, json=USER).status_code == 422
    assert client.post(SEND, json=USER).status_code == 429
    assert client.post(VERIFY, json={**USER, "code": code, "email": "other@example.com"}).status_code == 400
    proof = client.post(VERIFY, json={**USER, "code": code}).json()
    assert client.post(VERIFY, json={**USER, "code": code}).status_code == 400
    data = {**USER, **proof, "username": "Signup"}
    assert client.post(REGISTER, json={**data, "email": "other@example.com"}).status_code == 403
    assert client.post(REGISTER, json=data).status_code == 200
    assert session.get(signup_codes.SignupCode, signup_codes.digest("signup:" + USER["email"])) is None


def test_expiration_and_guess_limit(client, signup_code, monkeypatch):
    from types import SimpleNamespace
    clock = SimpleNamespace(time=lambda: 1000)
    monkeypatch.setattr(signup_codes, "time", clock)
    code = signup_code(USER["email"])
    clock.time = lambda: 1600
    assert client.post(VERIFY, json={**USER, "code": code}).status_code == 400
    new_code = signup_code(USER["email"])
    wrong = "000000" if new_code != "000000" else "111111"
    from app.routers.auth import storage
    storage.reset()
    for _ in range(5):
        assert client.post(VERIFY, json={**USER, "code": wrong}).status_code == 400
    storage.reset()
    assert client.post(VERIFY, json={**USER, "code": new_code}).status_code == 400


def test_delivery_failure_allows_retry(client, signup_code, monkeypatch):
    with monkeypatch.context() as patch:
        def fail(email, code):
            raise OSError()
        patch.setattr(signup_codes, "send_email", fail)
        assert client.post(SEND, json=USER).status_code == 503
    assert len(signup_code(USER["email"])) == 6


def test_username_conflict_allows_retry(client, verified_signup, admin_headers):
    data = {**USER, **verified_signup(USER["email"])}
    assert client.post(REGISTER, json={**data, "username": "ADMIN"}).status_code == 409
    assert client.post(REGISTER, json=data).status_code == 200
    login = "/api/v1/auth/login"
    assert client.post(login, data=data).status_code == 401
    token = client.post(login, data={"username": USER["email"], "password": USER["password"]}).json()["access_token"]
    assert client.get("/api/v1/auth/me", headers={"Authorization": "Bearer " + token}).json() == {"username": "signup"}
    users = client.get("/api/v1/admin/users", headers=admin_headers).json()
    assert all("username" in row and "email" not in row for row in users)
