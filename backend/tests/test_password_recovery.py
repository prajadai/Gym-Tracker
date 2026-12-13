from app.config import settings


def test_recover_existing_account(client, auth_headers, test_user, monkeypatch):
    sent = []
    monkeypatch.setattr(settings, "SMTP_HOST", "smtp.example.com")
    monkeypatch.setattr(settings, "SMTP_FROM", "accounts@example.com")
    monkeypatch.setattr("app.routers.auth.send_reset_email", lambda email, token: sent.append(token))
    base = "/api/v1/auth/"
    def request(email):
        return client.post(base + "forgot-password", json={"email": email})
    assert request("missing@example.com").json() == request(test_user["email"]).json()
    assert len(sent) == 1
    request(test_user["email"])
    def reset(token):
        return client.post(base + "reset-password", json={"token": token, "password": "new-secret-password"})
    assert reset(sent[0]).status_code == 400
    assert reset(sent[1]).status_code == 200
    assert reset(sent[1]).status_code == 400
    assert client.get("/api/v1/sessions/", headers=auth_headers).status_code == 401
    for password, status in [(test_user["password"], 401), ("new-secret-password", 200)]:
        assert client.post(base + "login", data={"username": test_user["email"], "password": password}).status_code == status
