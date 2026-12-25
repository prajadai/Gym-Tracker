"""Anonymous aggregates for the current API worker. Keep 15 one-minute buckets."""
from collections import Counter, defaultdict
from time import monotonic

buckets = defaultdict(Counter)
started = monotonic()
last_login = None


def bucket():
    minute = int(monotonic() // 60)
    for old in list(buckets):
        if old <= minute - 15:
            del buckets[old]
    return buckets[minute]


def record(path, method, status, seconds, age):
    global last_login
    if method != "POST":
        return
    stats = bucket()
    if path == "/api/v1/auth/login":
        group = "login"
        now = monotonic()
        cohort = "first" if last_login is None else "warm"
        stats[cohort + "_login_count"] += 1
        stats[cohort + "_login_ms"] += round(seconds * 1000)
        last_login = now
    elif path in ("/api/v1/sessions/commit", "/api/v1/meals/") or path.startswith("/api/v1/workout-sets/"):
        group = "save"
        if age and len(age) <= 12 and age.isascii() and age.isdigit():
            pending_seconds = int(age)
            stats["sync_attempts"] += 1
            stats["queue_seconds_total"] += pending_seconds
            if pending_seconds >= 300:
                stats["delayed_sync"] += 1
    else:
        return
    stats[group] += 1
    if status >= 400:
        stats[group + "_failed"] += 1


def summary():
    bucket()
    totals = sum(buckets.values(), Counter())
    alerts = [group for group in ("login", "save")
              if totals[group + "_failed"] >= 5 and totals[group + "_failed"] / totals[group] >= .25]
    if totals["delayed_sync"] >= 5:
        alerts.append("delayed_sync")
    return {"window_minutes": 15, "worker_uptime_seconds": int(monotonic()-started),
            "counts": dict(totals), "alerts": alerts}
