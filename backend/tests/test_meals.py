def test_daily_meals(client, auth_headers, other_user_headers):
    path = "/api/v1/meals/"
    meal = {"day": "2026-12-14", "description": "Rice and dal", "calories": 420}
    def total(headers):
        return client.get(path, params={"day": meal["day"]}, headers=headers).json()["total_calories"]
    first = client.post(path, json=meal, headers=auth_headers).json()
    client.post(path, json=meal, headers=auth_headers)
    client.post(path, json={**meal, "day": "2026-12-13"}, headers=auth_headers)
    assert total(auth_headers) == 840
    assert total(other_user_headers) == 0
    item = path + str(first["id"])
    assert client.delete(item, headers=other_user_headers).status_code == 404
    assert client.put(item, json={**meal, "calories": 350}, headers=auth_headers).status_code == 200
    assert total(auth_headers) == 770
    assert client.delete(item, headers=auth_headers).status_code == 204
    assert total(auth_headers) == 420


def test_photo_estimate_requires_review(client, auth_headers, monkeypatch):
    import io
    import json
    from app.services import meal_estimator
    monkeypatch.setattr(meal_estimator.settings, "gemini_api_key", "test")
    def provider(request, timeout):
        payload = json.loads(request.data)
        assert "tea" in payload["contents"][0]["parts"][0]["text"]
        assert payload["contents"][0]["parts"][1]["inlineData"]["mimeType"] == "image/png"
        output = {"description": "Dal and rice, one bowl", "calories": 440, "contains_food": True, "protein": 15, "fat": 8, "carbs": 77}
        return io.BytesIO(json.dumps({"candidates": [{"content": {"parts": [{"text": json.dumps(output)}]}}]}).encode())
    monkeypatch.setattr(meal_estimator, "urlopen", provider)
    path = "/api/v1/meals/estimate"
    photo = {"photo": ("plate.png", b"\x89PNG\r\n\x1a\n", "image/png")}
    assert client.post(path, files=photo).status_code == 401
    assert client.post(path, files={"photo": ("other", b"text")}, headers=auth_headers).status_code == 415
    estimate = client.post(path, files=photo, data={"notes": "tea"}, headers=auth_headers).json()
    assert estimate["calories"] == 440 and estimate["protein"] == 15
    assert client.get("/api/v1/meals/?day=2026-12-14", headers=auth_headers).json()["meals"] == []


def test_nutrition_diary(client, auth_headers, other_user_headers):
    root = "/api/v1/meals/"
    day = "2026-12-16"
    entry = dict(day=day, description="Milk", kind="drink", calories=120, protein=7.5, carbs=12, fat=4)
    def read(headers):
        return client.get(root, params={"day": day}, headers=headers).json()

    for when in (day, "2026-12-14", "2026-12-13"):
        assert client.post(root, json={**entry, "day": when}, headers=auth_headers).status_code == 200
    assert client.post(root, json={**entry, "protein": -1}, headers=auth_headers).status_code == 422
    template = client.post(root+"templates", json=entry, headers=auth_headers).json()
    assert client.put(root+"goals", json={"protein": 110}, headers=auth_headers).status_code == 204
    for weight in (70, 71):
        assert client.put(root+"measurements/"+day, json={"weight_kg": weight}, headers=auth_headers).status_code == 204
    data = read(auth_headers)
    assert len(data["week"]) == 2 and len(data["meals"]) == 1
    assert data["templates"][0]["protein"] == 7.5 and data["goals"]["protein"] == 110
    assert len(data["measurements"]) == 1 and data["measurements"][0]["weight_kg"] == 71
    assert data["meals"][0]["kind"] == "drink"
    assert not any(read(other_user_headers).values())
    path = root+"templates/"+str(template["id"])
    assert client.delete(path, headers=other_user_headers).status_code == 404
    assert client.delete(path, headers=auth_headers).status_code == 204
    assert read(auth_headers)["total_calories"] == 120


def test_text_only_nutrition_estimate(client, auth_headers, monkeypatch):
    import io
    import json
    from app.services import meal_estimator

    monkeypatch.setattr(meal_estimator.settings, "gemini_api_key", "test")
    def provider(request, timeout):
        parts = json.loads(request.data)["contents"][0]["parts"]
        assert len(parts) == 1 and "2 eggs" in parts[0]["text"]
        result = dict(contains_food=True, description="2 eggs", calories=140, protein=12, carbs=1, fat=10)
        return io.BytesIO(json.dumps({"candidates": [{"content": {"parts": [{"text": json.dumps(result)}]}}]}).encode())

    monkeypatch.setattr(meal_estimator, "urlopen", provider)
    path = "/api/v1/meals/estimate"
    assert client.post(path, data={"notes": " "}, headers=auth_headers).status_code == 422
    response = client.post(path, data={"notes": "2 eggs"}, headers=auth_headers)
    assert response.status_code == 200
    assert response.json()["protein"] == 12


def test_calorie_components_are_ranked_and_transient(client, auth_headers, monkeypatch):
    import io
    import json
    from app.services import meal_estimator

    result = dict(contains_food=True, description="Oatmeal", calories=495, protein=16, carbs=65, fat=19,
                  components=[{"name": name, "calories": kcal} for name, kcal in
                              [("Honey", 65), ("Oats", 180), ("Milk", 60), ("Peanut butter", 190)]])
    monkeypatch.setattr(meal_estimator.settings, "gemini_api_key", "test")
    payload = {"candidates": [{"content": {"parts": [{"text": json.dumps(result)}]}}]}
    monkeypatch.setattr(meal_estimator, "urlopen", lambda *args, **kwargs: io.BytesIO(json.dumps(payload).encode()))
    root = "/api/v1/meals/"
    estimate = client.post(root+"estimate", data={"notes": "Oatmeal"}, headers=auth_headers).json()
    assert [item["name"] for item in estimate["components"]] == ["Peanut butter", "Oats", "Honey"]
    for path in ("", "templates"):
        saved = client.post(root+path, json={**estimate, "day": "2026-12-16"}, headers=auth_headers).json()
        assert saved["calories"] == 495 and "components" not in saved
    diary = client.get(root+"?day=2026-12-16", headers=auth_headers).json()
    assert diary["total_calories"] == 495
    assert "components" not in diary["templates"][0] and "components" not in diary["meals"][0]


def test_daily_estimate_limit(client, auth_headers, other_user_headers, monkeypatch):
    from datetime import date
    from fastapi import HTTPException
    from app.routers import meals
    from app.services import meal_quota

    root = "/api/v1/meals/"
    calls = []
    def provider(image, mime, notes):
        calls.append(notes)
        if len(calls) == 1:
            raise HTTPException(502, "Provider failed")
        return dict(contains_food=True, description="Milk", calories=120, protein=7, carbs=12, fat=4)

    monkeypatch.setattr(meals.settings, "gemini_api_key", "test")
    monkeypatch.setattr(meals, "estimate_meal", provider)
    monkeypatch.setattr(meal_quota, "quota_day", lambda: date(2026, 12, 16))
    def remaining():
        return client.get(root+"estimate-usage", headers=auth_headers).json()["remaining"]

    assert client.post(root+"estimate", data={"notes": " "}, headers=auth_headers).status_code == 422
    assert remaining() == 5
    photo = {"photo": ("milk.png", b"\x89PNG\r\n\x1a\n", "image/png")}
    assert client.post(root+"estimate", files=photo, headers=auth_headers).status_code == 502
    for _ in range(4):
        assert client.post(root+"estimate", data={"notes": "Milk"}, headers=auth_headers).status_code == 200
    assert remaining() == 0
    assert client.post(root+"estimate", files=photo, headers=auth_headers).status_code == 429
    assert client.post(root+"estimate", data={"notes": "Milk", "day": "2027-01-10"}, headers=auth_headers).status_code == 429
    assert len(calls) == 5
    assert client.post(root, json={"description": "Milk", "calories": 120, "day": "2026-12-16"},
                       headers=auth_headers).status_code == 200
    assert client.post(root+"estimate", files=photo, headers=other_user_headers).status_code == 200
    monkeypatch.setattr(meal_quota, "quota_day", lambda: date(2026, 12, 17))
    assert remaining() == 5
    assert client.post(root+"estimate", files=photo, headers=auth_headers).status_code == 200
    assert remaining() == 4
