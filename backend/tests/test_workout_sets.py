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


def test_replay_three_sets_and_meal(client, auth_headers, sample_exercise):
    session = client.post("/api/v1/sessions/", json={"date": "2026-07-19"}, headers=auth_headers).json()
    path = f"/api/v1/workout-sets/{session['id']}"
    for number in range(1, 4):
        payload = {"exercise_id": sample_exercise["id"], "weight": 20, "reps": 8,
                   "set_number": number, "client_id": f"offline-{number}"}
        first = client.post(path, json=payload, headers=auth_headers)
        replay = client.post(path, json=payload, headers=auth_headers)
        assert first.status_code == replay.status_code == 200
        assert first.json()["id"] == replay.json()["id"]
    assert len(client.get(path, headers=auth_headers).json()) == 3
    meal = {"description": "Milk", "calories": 120, "kind": "drink", "day": "2026-07-19", "client_id": "milk"}
    first, second = [client.post("/api/v1/meals/", json=meal, headers=auth_headers) for _ in range(2)]
    assert first.status_code == second.status_code == 200
    assert first.json()["id"] == second.json()["id"]


def test_logout_revokes_refresh(client, test_user):
    login = client.post("/api/v1/auth/login", data={"username": test_user["email"], "password": test_user["password"]})
    secret = {"refresh_token": login.json()["refresh_token"]}
    assert client.post("/api/v1/auth/refresh", json=secret).status_code == 200
    assert client.post("/api/v1/auth/logout", json=secret).status_code == 204
    assert client.post("/api/v1/auth/refresh", json=secret).status_code == 401


def test_commit_workout_atomically_and_replay(client, auth_headers, sample_exercise):
    from uuid import uuid4

    url = "/api/v1/sessions/commit"
    row = {"exercise_id": sample_exercise["id"], "weight": 20, "reps": 8, "set_number": 1}
    draft = {"client_id": str(uuid4()), "date": "2026-12-22", "sets": [row, row]}
    assert client.post(url, json=draft, headers=auth_headers).status_code == 409
    assert client.get("/api/v1/sessions/", headers=auth_headers).json() == []
    draft["sets"][1] = {**row, "set_number": 2}
    saved = client.post(url, json=draft, headers=auth_headers)
    assert saved.status_code == 200
    assert client.post(url, json=draft, headers=auth_headers).json() == saved.json()
    detail = client.get("/api/v1/sessions/" + str(saved.json()["id"]), headers=auth_headers)
    assert detail.json()["total_sets"] == 2


def test_exercise_table_commits_once_or_rolls_back(client, auth_headers, sample_exercise):
    from uuid import uuid4
    session = client.post("/api/v1/sessions/", json={"date":"2026-12-24"}, headers=auth_headers).json()
    path = f"/api/v1/workout-sets/{session['id']}"
    sets = [{"client_id":str(uuid4()), "exercise_id":sample_exercise["id"], "set_number":i,
             "weight":20, "reps":8} for i in range(1,4)]
    payload = {"client_id":str(uuid4()), "sets":sets}
    first = client.post(path + "/batch", json=payload, headers=auth_headers)
    assert first.status_code == 200
    assert client.post(path + "/batch", json=payload, headers=auth_headers).json() == first.json()
    conflict = [dict(row, client_id=str(uuid4()), set_number=i) for i,row in zip([4,5,1],sets)]
    assert client.post(path + "/batch", json={**payload,"sets":conflict}, headers=auth_headers).status_code == 409
    assert len(client.get(path, headers=auth_headers).json()) == 3
