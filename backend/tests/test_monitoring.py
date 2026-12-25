from app import monitoring


def test_failure_threshold_and_expired_window(monkeypatch):
    now = [0]
    monkeypatch.setattr(monitoring, "monotonic", lambda: now[0])
    monkeypatch.setattr(monitoring, "buckets", monitoring.defaultdict(monitoring.Counter))
    monkeypatch.setattr(monitoring, "last_login", None)
    for _ in range(5):
        monitoring.record("/api/v1/auth/login", "POST", 401, .1, None)
        monitoring.record("/api/v1/sessions/commit", "POST", 503, .1, "301")
    result = monitoring.summary()
    assert set(result["alerts"]) == {"login", "save", "delayed_sync"}
    assert result["counts"]["first_login_count"] == 1
    assert result["counts"]["warm_login_count"] == 4
    now[0] = 16 * 60
    assert monitoring.summary()["alerts"] == []
