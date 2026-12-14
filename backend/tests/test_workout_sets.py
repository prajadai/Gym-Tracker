def test_create_workout_set_requires_auth(client, sample_exercise):
    response = client.post(
        "/api/v1/workout-sets/9999",
        json={"exercise_id": sample_exercise["id"], "set_number": 1, "weight": 100.0, "reps": 5},
    )
    assert response.status_code == 401


def test_create_workout_set(client, auth_headers, sample_exercise):
    session_id = client.post(
        "/api/v1/sessions/", json={"date": "2026-07-19"}, headers=auth_headers
    ).json()["id"]

    response = client.post(
        f"/api/v1/workout-sets/{session_id}",
        json={"exercise_id": sample_exercise["id"], "set_number": 1, "weight": 100.0, "reps": 5, "rpe": 8},
        headers=auth_headers,
    )
    assert response.status_code == 200
    data = response.json()
    assert data["exercise_id"] == sample_exercise["id"]
    assert data["set_number"] == 1
    assert data["weight"] == 100.0
    assert data["reps"] == 5
    assert data["rpe"] == 8
    assert "id" in data


def test_create_workout_set_without_rpe(client, auth_headers, sample_exercise):
    """rpe is optional on the model."""
    session_id = client.post(
        "/api/v1/sessions/", json={"date": "2026-07-19"}, headers=auth_headers
    ).json()["id"]

    response = client.post(
        f"/api/v1/workout-sets/{session_id}",
        json={"exercise_id": sample_exercise["id"], "set_number": 1, "weight": 100.0, "reps": 5},
        headers=auth_headers,
    )
    assert response.status_code == 200
    assert response.json()["rpe"] is None


def test_create_workout_set_session_not_found(client, auth_headers, sample_exercise):
    response = client.post(
        "/api/v1/workout-sets/9999",
        json={"exercise_id": sample_exercise["id"], "set_number": 1, "weight": 100.0, "reps": 5},
        headers=auth_headers,
    )
    assert response.status_code == 404


def test_create_workout_set_wrong_owner_returns_404(
    client, auth_headers, other_user_headers, sample_exercise
):
    session_id = client.post(
        "/api/v1/sessions/", json={"date": "2026-07-19"}, headers=auth_headers
    ).json()["id"]

    response = client.post(
        f"/api/v1/workout-sets/{session_id}",
        json={"exercise_id": sample_exercise["id"], "set_number": 1, "weight": 100.0, "reps": 5},
        headers=other_user_headers,
    )
    assert response.status_code == 404


def test_list_workout_sets_requires_auth(client):
    response = client.get("/api/v1/workout-sets/9999")
    assert response.status_code == 401


def test_list_workout_sets(client, auth_headers, sample_exercise):
    session_id = client.post(
        "/api/v1/sessions/", json={"date": "2026-07-19"}, headers=auth_headers
    ).json()["id"]

    client.post(
        f"/api/v1/workout-sets/{session_id}",
        json={"exercise_id": sample_exercise["id"], "set_number": 1, "weight": 100.0, "reps": 5},
        headers=auth_headers,
    )
    client.post(
        f"/api/v1/workout-sets/{session_id}",
        json={"exercise_id": sample_exercise["id"], "set_number": 2, "weight": 102.5, "reps": 5},
        headers=auth_headers,
    )

    response = client.get(f"/api/v1/workout-sets/{session_id}", headers=auth_headers)
    assert response.status_code == 200
    data = response.json()
    assert len(data) == 2
    assert {s["set_number"] for s in data} == {1, 2}


def test_list_workout_sets_session_not_found(client, auth_headers):
    response = client.get("/api/v1/workout-sets/9999", headers=auth_headers)
    assert response.status_code == 404


def test_list_workout_sets_wrong_owner_returns_404(client, auth_headers, other_user_headers):
    session_id = client.post(
        "/api/v1/sessions/", json={"date": "2026-07-19"}, headers=auth_headers
    ).json()["id"]

    response = client.get(f"/api/v1/workout-sets/{session_id}", headers=other_user_headers)
    assert response.status_code == 404

def test_delete_own_records(client, auth_headers, other_user_headers, sample_exercise):
    sid = client.post("/api/v1/sessions/", headers=auth_headers, json={"date": "2026-12-12"}).json()["id"]
    url = f"/api/v1/workout-sets/{sid}"
    for n in (1, 2):
        row = client.post(url, headers=auth_headers, json={
            "exercise_id": sample_exercise["id"], "set_number": n, "weight": 10, "reps": 8,
        }).json()
    set_url = f"{url}/{row['id']}"
    session_url = f"/api/v1/sessions/{sid}"
    for target in (set_url, session_url):
        assert client.delete(target).status_code == 401
        assert client.delete(target, headers=other_user_headers).status_code == 404
    assert client.delete(set_url, headers=auth_headers).status_code == 204
    assert len(client.get(url, headers=auth_headers).json()) == 1
    assert client.delete(session_url, headers=auth_headers).status_code == 204
    assert client.get(session_url, headers=auth_headers).status_code == 404


def test_timed_bodyweight_and_previous_workout(client, session, auth_headers, other_user_headers):
    from app.models.exercise import Exercise
    hold = Exercise(name="Dead Hang")
    push = Exercise(name="Push-Up", equipment="Bodyweight")
    session.add_all([hold, push])
    session.commit()
    hold_id, push_id = hold.id, push.id
    def workout(day):
        return client.post("/api/v1/sessions/", json={"date": day}, headers=auth_headers).json()["id"]
    previous = workout("2026-12-12")
    current = workout("2026-12-13")
    future = workout("2026-12-14")
    def log(sid, exercise, **fields):
        return client.post(f"/api/v1/workout-sets/{sid}", headers=auth_headers,
                           json={"exercise_id": exercise, "set_number": 1, **fields})
    assert log(previous, hold_id, duration_seconds=45).json()["reps"] is None
    assert log(future, hold_id, duration_seconds=60).status_code == 200
    assert log(current, hold_id, reps=5).status_code == 422
    assert log(current, push_id, reps=10).json()["weight"] == 0
    assert log(current, hold_id, duration_seconds=30).status_code == 200
    path = f"/api/v1/workout-sets/{current}/previous/{hold_id}"
    assert [s["duration_seconds"] for s in client.get(path, headers=auth_headers).json()] == [45]
    assert client.get(path, headers=other_user_headers).status_code == 404
    assert client.get(f"/api/v1/exercises/{hold_id}").json()["logging_mode"] == "timed"
    history = client.get(f"/api/v1/analytics/progress/{hold_id}", headers=auth_headers).json()["history"]
    assert [point["total_seconds"] for point in history] == [45, 30, 60]
