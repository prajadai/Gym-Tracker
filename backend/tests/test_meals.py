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
        assert payload["contents"][0]["parts"][1]["inlineData"]["mimeType"] == "image/png"
        output = {"description": "Dal and rice, one bowl", "calories": 440, "contains_food": True}
        return io.BytesIO(json.dumps({"candidates": [{"content": {"parts": [{"text": json.dumps(output)}]}}]}).encode())
    monkeypatch.setattr(meal_estimator, "urlopen", provider)
    path = "/api/v1/meals/estimate"
    photo = {"photo": ("plate.png", b"\x89PNG\r\n\x1a\n", "image/png")}
    assert client.post(path, files=photo).status_code == 401
    assert client.post(path, files={"photo": ("other", b"text")}, headers=auth_headers).status_code == 415
    assert client.post(path, files=photo, headers=auth_headers).json()["calories"] == 440
    assert client.get("/api/v1/meals/?day=2026-12-14", headers=auth_headers).json()["meals"] == []
