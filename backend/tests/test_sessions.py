def test_create_session_requires_auth(client):
    response = client.post("/api/v1/sessions/", json={"date": "2026-07-19"})
    assert response.status_code == 401


def test_create_session(client, auth_headers):
    response = client.post(
        "/api/v1/sessions/",
        json={"date": "2026-07-19", "notes": "Leg day"},
        headers=auth_headers,
    )
    assert response.status_code == 200
    data = response.json()
    assert data["date"] == "2026-07-19"
    assert data["notes"] == "Leg day"
    assert "id" in data


def test_create_session_without_notes(client, auth_headers):
    """notes is optional on the model."""
    response = client.post(
        "/api/v1/sessions/", json={"date": "2026-07-19"}, headers=auth_headers
    )
    assert response.status_code == 200
    assert response.json()["notes"] is None


def test_list_sessions_requires_auth(client):
    response = client.get("/api/v1/sessions/")
    assert response.status_code == 401


def test_list_sessions_only_returns_own(client, auth_headers, other_user_headers):
    client.post("/api/v1/sessions/", json={"date": "2026-07-19"}, headers=auth_headers)
    client.post("/api/v1/sessions/", json={"date": "2026-07-18"}, headers=other_user_headers)

    response = client.get("/api/v1/sessions/", headers=auth_headers)
    assert response.status_code == 200
    dates = [s["date"] for s in response.json()]
    assert dates == ["2026-07-19"]


def test_get_session_grouped_by_exercise(client, auth_headers, sample_exercise):
    session_resp = client.post(
        "/api/v1/sessions/", json={"date": "2026-07-19"}, headers=auth_headers
    )
    session_id = session_resp.json()["id"]

    client.post(
        f"/api/v1/workout-sets/{session_id}",
        json={
            "exercise_id": sample_exercise["id"],
            "set_number": 1,
            "weight": 100.0,
            "reps": 5,
            "rpe": 8,
        },
        headers=auth_headers,
    )
    client.post(
        f"/api/v1/workout-sets/{session_id}",
        json={
            "exercise_id": sample_exercise["id"],
            "set_number": 2,
            "weight": 105.0,
            "reps": 5,
        },
        headers=auth_headers,
    )

    response = client.get(f"/api/v1/sessions/{session_id}", headers=auth_headers)
    assert response.status_code == 200
    data = response.json()
    assert data["total_exercises"] == 1
    assert data["total_sets"] == 2
    assert data["exercises"][0]["exercise_id"] == sample_exercise["id"]
    assert data["exercises"][0]["exercise_name"] == sample_exercise["name"]
    assert len(data["exercises"][0]["sets"]) == 2


def test_get_session_not_found(client, auth_headers):
    response = client.get("/api/v1/sessions/9999", headers=auth_headers)
    assert response.status_code == 404


def test_get_session_wrong_owner_returns_404_not_403(client, auth_headers, other_user_headers):
    """Ownership checks return 404 (not 403) on non-owned resources, per the
    project's KEY DESIGN DECISIONS - this avoids leaking whether a given
    session id exists at all to a user who doesn't own it."""
    session_resp = client.post(
        "/api/v1/sessions/", json={"date": "2026-07-19"}, headers=auth_headers
    )
    session_id = session_resp.json()["id"]

    response = client.get(f"/api/v1/sessions/{session_id}", headers=other_user_headers)
    assert response.status_code == 404

def test_day_deletion_and_training_reminders(client, auth_headers, other_user_headers, sample_exercise):
    base = "/api/v1/sessions/"
    def log(day, headers, with_set=True):
        sid = client.post(base, headers=headers, json={"date": day}).json()["id"]
        if with_set:
            result = client.post(f"/api/v1/workout-sets/{sid}", headers=headers, json={
                "exercise_id": sample_exercise["id"], "set_number": 1, "weight": 20, "reps": 5})
            assert result.status_code == 200
        return sid

    log("2026-12-01", auth_headers)
    log("2026-12-08", auth_headers)
    log("2026-12-08", auth_headers)
    log("2026-12-12", auth_headers, False)
    other = log("2026-12-08", other_user_headers)
    def reminders(today):
        return client.get(base + "reminders", headers=auth_headers, params={"today": today}).json()

    assert reminders("2026-12-14") == []
    assert reminders("2026-12-15") == [{"muscle_group": "Chest", "days_since": 7}]
    assert reminders("2026-12-07") == []
    assert client.delete(base + "day/2026-12-08").status_code == 401
    assert client.delete(base + "day/2026-12-08", headers=auth_headers).status_code == 204
    assert {s["date"] for s in client.get(base, headers=auth_headers).json()} == {"2026-12-01", "2026-12-12"}
    assert client.get(base + str(other), headers=other_user_headers).json()["total_sets"] == 1
    assert reminders("2026-12-15") == [{"muscle_group": "Chest", "days_since": 14}]
