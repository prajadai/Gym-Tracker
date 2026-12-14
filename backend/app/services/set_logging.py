def logging_mode(name: str, equipment: str | None) -> str:
    name = name.lower().strip()
    if name in {"plank", "front plank", "side plank", "copenhagen plank", "dead hang",
                "superman hold"} or name.startswith("isometric "):
        return "timed"
    if "bodyweight" in (equipment or "").lower() or name in {
        "push-up", "push-up plus", "scapular push-up", "pull-up", "chin-up", "inverted row",
        "crunch", "reverse crunch", "bicycle crunch", "hanging knee raise", "bird dog",
        "frog pump", "clamshell", "single-leg calf raise", "nordic hamstring curl",
        "seated knee tuck", "supine straight-leg raise", "bulgarian split squat",
    }:
        return "bodyweight"
    return "weighted"
