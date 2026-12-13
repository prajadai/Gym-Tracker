const squat = {
  joints: [23, 25, 27], start: a => a >= 155, target: a => a <= 105,
  setup: "Stand side-on with your full body in view.", ready: "Stand upright.",
};
const raise = {
  joints: [23, 11, 13], start: a => a <= 25, target: a => a >= 70,
  setup: "Face the camera with your right hip, shoulder and elbow visible.", ready: "Lower your arm to your side.",
};
const curl = {
  joints: [11, 13, 15], start: a => a >= 150, target: a => a <= 75,
  setup: "Stand side-on with your right arm toward the camera.", ready: "Lower the weight to start.",
};
const pushdown = {
  ...curl, start: a => a <= 105, target: a => a >= 155,
  ready: "Start with your elbows bent.",
};

export function movementFor(name = "") {
  const exercise = name.trim().toLowerCase();
  if (["back squat", "squat", "bodyweight squat"].includes(exercise)) return squat;
  if (/\blateral raises?$/.test(exercise)) return raise;
  if (/\bpush[ -]?downs?$/.test(exercise)) return pushdown;
  if (/\bcurls?$/.test(exercise) && /\b(biceps?|hammer|barbell|dumbbell|cable|bayesian|preacher|concentration|spider|ez.bar|straight bar)\b/.test(exercise)
      && !/leg|wrist|hamstring/.test(exercise)) return curl;
  return null;
}

// Require a stable top, bottom, then top again before counting one rep.
export function createRepCounter(movement) {
  let phase = "start";
  let candidate = "";
  let since = 0;
  let reps = 0;
  return function observe(angle, time) {
    if (!Number.isFinite(angle)) {
      phase = "start";
      candidate = "";
      return { reps, hint: movement.setup };
    }
    const position = movement.start(angle) ? "top" : movement.target(angle) ? "bottom" : "moving";
    if (position !== candidate) {
      candidate = position;
      since = time;
    }
    if (time - since >= 140) {
      if (position === "top") {
        if (phase === "down") reps++;
        phase = "ready";
      } else if (position === "bottom" && phase === "ready") phase = "down";
    }
    return { reps, hint: phase === "start" ? movement.ready :
      phase === "down" ? "Return to the starting position." : "Tracking." };
  };
}

export function createAngleTracker(movement) {
  const offsets = movement === squat ? [0, 1] : [1];
  return function track(points, width, height) {
    const sides = offsets.map(offset => movement.joints.map(id => points?.[id + offset]));
    const score = side => Math.min(...side.map(p =>
      p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 ? (p.visibility ?? 0) : 0));
    const side = sides.sort((a, b) => score(b) - score(a))[0];
    if (score(side) < 0.65) return null;
    const [first, pivot, last] = side;
    const ax = (first.x - pivot.x) * width, ay = (first.y - pivot.y) * height;
    const bx = (last.x - pivot.x) * width, by = (last.y - pivot.y) * height;
    const cosine = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by));
    return Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI;
  };
}
