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

def test_single_workout_deletion_and_training_reminders(client, auth_headers, other_user_headers, sample_exercise):
    base = "/api/v1/sessions/"
    def log(day, headers, with_set=True):
        sid = client.post(base, headers=headers, json={"date": day}).json()["id"]
        if with_set:
            result = client.post(f"/api/v1/workout-sets/{sid}", headers=headers, json={
                "exercise_id": sample_exercise["id"], "set_number": 1, "weight": 20, "reps": 5})
            assert result.status_code == 200
        return sid

    log("2026-12-01", auth_headers)
    first = log("2026-12-08", auth_headers)
    second = log("2026-12-08", auth_headers)
    log("2026-12-12", auth_headers, False)
    other = log("2026-12-08", other_user_headers)
    def reminders(today):
        return client.get(base + "reminders", headers=auth_headers, params={"today": today}).json()

    assert reminders("2026-12-14") == []
    assert reminders("2026-12-15") == [{"muscle_group": "Chest", "days_since": 7}]
    assert reminders("2026-12-07") == []
    assert client.delete(base + str(first), headers=auth_headers).status_code == 204
    assert client.get(base + str(first), headers=auth_headers).status_code == 404
    assert client.get(base + str(second), headers=auth_headers).json()["total_sets"] == 1
    assert reminders("2026-12-15") == [{"muscle_group": "Chest", "days_since": 7}]
    assert client.delete(base + str(second), headers=auth_headers).status_code == 204
    assert {s["date"] for s in client.get(base, headers=auth_headers).json()} == {"2026-12-01", "2026-12-12"}
    assert client.get(base + str(other), headers=other_user_headers).json()["total_sets"] == 1
    assert reminders("2026-12-15") == [{"muscle_group": "Chest", "days_since": 14}]


def test_merge_same_day_workouts(client, auth_headers, other_user_headers, sample_exercise):
    base = "/api/v1/sessions/"

    def workout(day, note, headers):
        result = client.post(base, headers=headers, json={"date": day, "notes": note})
        return result.json()["id"]

    target = workout("2026-12-08", "Morning", auth_headers)
    source = workout("2026-12-08", "Evening", auth_headers)
    other = workout("2026-12-08", "Private", other_user_headers)
    tomorrow = workout("2026-12-09", "Tomorrow", auth_headers)
    for sid, weight in [(target, 20), (source, 25)]:
        assert client.post(f"/api/v1/workout-sets/{sid}", headers=auth_headers, json={
            "exercise_id": sample_exercise["id"], "set_number": 1, "weight": weight, "reps": 5,
        }).status_code == 200

    def merge(source_id):
        return client.post(f"{base}{target}/merge/{source_id}", headers=auth_headers)

    assert merge(other).status_code == 404
    assert merge(tomorrow).status_code == 400
    assert merge(target).status_code == 400
    assert merge(source).json()["notes"] == "Morning\n\nEvening"
    detail = client.get(base + str(target), headers=auth_headers).json()
    assert detail["total_sets"] == 2
    assert sorted((row["set_number"], row["weight"]) for row in detail["exercises"][0]["sets"]) == [(1, 20), (2, 25)]
    assert client.get(base + str(source), headers=auth_headers).status_code == 404
    assert merge(source).status_code == 404


def test_admin_can_view_workout_analytics(client, auth_headers, admin_headers, sample_exercise):
    sid = client.post("/api/v1/sessions/", headers=auth_headers,
                      json={"date": "2026-07-31"}).json()["id"]
    eid = sample_exercise["id"]
    assert client.post(f"/api/v1/workout-sets/{sid}", headers=auth_headers, json={
        "exercise_id": eid, "set_number": 1, "weight": 40, "reps": 5, "rpe": 8,
    }).status_code == 200
    base = "/api/v1/admin"
    users = client.get(base + "/users", headers=admin_headers).json()
    uid = next(user["id"] for user in users if not user["is_admin"])
    paths = ["/overview", f"/users/{uid}/sessions", f"/users/{uid}/sessions/{sid}",
             f"/users/{uid}/progress/{eid}"]
    for path in paths:
        assert client.get(base + path, headers=auth_headers).status_code == 403
    overview, sessions, workout, progress = [
        client.get(base + path, headers=admin_headers).json() for path in paths
    ]
    assert overview["users"] == 2 and overview["volume"] == 200
    assert sessions[0]["id"] == sid
    assert workout["exercises"][0]["sets"][0]["rpe"] == 8
    assert progress["personal_best_weight"] == 40
    assert "rationale" not in progress


def test_reminders_group_related_exercises_and_exclude_core(client, auth_headers, admin_headers):
    for group, day in [("Lats", "01"), ("Middle Back", "08"), ("Calves", "01"),
                       ("Hamstrings", "02"), ("Abdominals", "01"), ("Shoulders", "03")]:
        exercise = client.post("/api/v1/exercises/", headers=admin_headers,
                               json={"name": group, "muscle_group": group}).json()
        workout = client.post("/api/v1/sessions/", headers=auth_headers,
                              json={"date": "2026-12-" + day}).json()
        assert client.post(f"/api/v1/workout-sets/{workout['id']}", headers=auth_headers,
                           json={"exercise_id": exercise["id"], "weight": 10,
                                 "set_number": 1, "reps": 5}).status_code == 200
    result = client.get("/api/v1/sessions/reminders?today=2026-12-10", headers=auth_headers)
    assert result.json() == [{"muscle_group": "Legs", "days_since": 8},
                             {"muscle_group": "Shoulder", "days_since": 7}]


def test_workout_name(client, auth_headers, other_user_headers):
    base = "/api/v1/sessions/"
    created = client.post(base, json={"name": "  Push day  ", "date": "2026-12-14"}, headers=auth_headers).json()
    assert created["name"] == "Push day"
    url = base + str(created["id"])
    assert client.patch(url, json={"name": "Private"}, headers=other_user_headers).status_code == 404
    for invalid in ["  ", "x" * 101]:
        assert client.patch(url, json={"name": invalid}, headers=auth_headers).status_code == 422
    assert client.patch(url, json={"name": "Upper body"}, headers=auth_headers).status_code == 200
    assert client.get(url, headers=auth_headers).json()["name"] == "Upper body"
    assert client.get(base, headers=auth_headers).json()[0]["name"] == "Upper body"


def test_workout_date_boundary(client, auth_headers, sample_exercise):
    from datetime import datetime, timedelta
    from uuid import uuid4
    from zoneinfo import ZoneInfo

    today = datetime.now(ZoneInfo("Asia/Kathmandu")).date()
    for endpoint, fields in [
        ("/api/v1/sessions/", {}),
        ("/api/v1/sessions/commit", {"client_id": str(uuid4()), "sets": [
            {"exercise_id": sample_exercise["id"], "set_number": 1, "weight": 20, "reps": 8}]}),
    ]:
        for day, expected in [(today + timedelta(days=1), 422), (today, 200)]:
            response = client.post(endpoint, headers=auth_headers, json={**fields, "date": day.isoformat()})
            assert response.status_code == expected, response.text
