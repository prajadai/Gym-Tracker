from app.auth.security import create_access_token
from app.models.user import User


def test_admin_delete_scopes(client, session, admin_headers, auth_headers, sample_exercise):
    root = User(username="root", email="root@example.com", hashed_password="unused", is_admin=True, is_superadmin=True)
    session.add(root)
    session.commit()
    root_auth = {"Authorization": "Bearer " + create_access_token({"sub": str(root.id)})}
    eid = sample_exercise["id"]
    users = client.get("/api/v1/admin/users", headers=root_auth).json()
    uid = next(u["id"] for u in users if not u["is_admin"])
    sids = []
    for day in ("01", "02", "03"):
        sid = client.post("/api/v1/sessions/", headers=auth_headers, json={"date": f"2026-12-{day}"}).json()["id"]
        sids.append(sid)
        assert client.post(f"/api/v1/workout-sets/{sid}", headers=auth_headers, json={
            "exercise_id": eid, "weight": 20, "reps": 5, "set_number": 1}).status_code == 200

    base = "/api/v1/admin/"
    paths = [f"sessions/{sids[0]}/exercises/{eid}", f"sessions/{sids[1]}", f"users/{uid}"]
    for path in paths:
        assert client.delete(base + path, headers=admin_headers).status_code == 403
    assert client.delete(base + paths[0], headers=root_auth).status_code == 204
    assert client.get(f"/api/v1/sessions/{sids[0]}", headers=auth_headers).json()["total_sets"] == 0
    assert client.delete(base + paths[1], headers=root_auth).status_code == 200
    assert client.get(f"/api/v1/sessions/{sids[2]}", headers=auth_headers).json()["total_sets"] == 1
    assert client.delete(base + f"exercises/{eid}", headers=root_auth).status_code == 404
    assert client.get(f"/api/v1/sessions/{sids[2]}", headers=auth_headers).json()["total_sets"] == 1
    assert client.delete(base + paths[2], headers=root_auth).status_code == 200
    assert client.get(base + "overview", headers=root_auth).json()["sessions"] == 0
    assert client.delete(base + f"users/{root.id}", headers=root_auth).status_code == 403
