const squat = {
  joints: [23, 25, 27], start: a => a >= 155, target: a => a <= 105,
  setup: "Stand side-on with your full body in view.", ready: "Stand upright.",
};
const raise = {
  joints: [23, 11, 13], start: a => a <= 25, target: a => a >= 70,
  setup: "Face the camera with your hip, shoulder and elbow visible on the working side.", ready: "Lower your arm to your side.",
};
const curl = {
  joints: [11, 13, 15], start: a => a >= 150, target: a => a <= 75,
  setup: "Stand side-on with your working arm toward the camera. Either arm works.", ready: "Lower the weight to start.",
};
const pushdown = {
  ...curl, start: a => a <= 105, target: a => a >= 155,
  ready: "Start with your elbows bent.",
};

const knee = squat.joints;
const elbow = curl.joints;
const hip = [11, 23, 25];
const ankle = [25, 27, 31];
const sideArm = "Film from the side with your working shoulder, elbow and wrist visible.";
const sideLeg = "Film from the side with your working hip, knee and ankle visible.";
const sideHip = "Film from the side with your shoulder, hip and working knee visible.";
const sideFoot = "Film from the side at ankle height with your knee, ankle and toes clearly visible.";

const catalog = new Map();
function register(names, movement) {
  for (const name of names.split("|")) catalog.set(name.toLowerCase(), movement);
}

// Angles are measured in the image plane. Each setup places the movement in that plane.
function angle(joints, from, to, setup, ready) {
  return {
    joints, setup, ready,
    start: value => from > to ? value >= from : value <= from,
    target: value => from > to ? value <= to : value >= to,
  };
}

register("Back Squat|Squat|Bodyweight Squat|Front Squat|Hack Squat|Goblet Squat|Wide-Stance Squat", squat);
register("Bulgarian Split Squat|Dumbbell Lunge", angle(knee, 150, 110,
  "Film side-on with the front leg closest to the camera. Complete one side at a time.", "Straighten your front leg."));
register("Leg Press", angle(knee, 150, 110, sideLeg, "Start with your legs extended."));
register("Leg Extension", angle(knee, 110, 155, sideLeg, "Start with your knees bent."));
register("Lying Leg Curl|Seated Leg Curl|Hamstring Curl|Stability Ball Leg Curl|Nordic Hamstring Curl",
  angle(knee, 150, 110, sideLeg, "Move through the extended position to begin."));
register("Bench Press|Push-Up|Close-Grip Bench Press|Barbell Bench Press|Incline Dumbbell Press|Incline Barbell Bench Press|Machine Chest Press",
  angle(elbow, 155, 105, sideArm, "Begin counting with your arms extended."));
register("Seated Dumbbell Shoulder Press|Overhead Press|Dumbbell Shoulder Press",
  angle(elbow, 105, 155, sideArm, "Start with the weight at shoulder height."));
register("Lat Pulldown|Single-Arm Cable Pulldown|Hammer-Grip Lat Pulldown|Rope Lat Pulldown|Pull-Up|Chin-Up|Single-Arm Dumbbell Row|Seated Cable Row|Chest-Supported Row|Inverted Row|T-Bar Row|Bent-Over Barbell Row|Seated Machine Row|Face Pull",
  angle(elbow, 150, 100, sideArm, "Start with your working arm extended."));
register("Overhead Cable Triceps Extension|Lying Triceps Extension|Dumbbell Kickback|Overhead EZ-Bar Cable Extension",
  { ...pushdown, setup: sideArm });
register("Zottman Curl|Reverse Curl", curl);
register("Dumbbell Raise", raise);
register("Straight-Arm Pulldown", angle(raise.joints, 85, 30,
  "Film side-on with your hip, shoulder and elbow visible.", "Start with your arms reaching forward."));
register("Romanian Deadlift|45-Degree Back Extension (Hyperextension)|Horizontal Back Extension|Back Extension|Machine Lumbar Extension",
  angle(hip, 155, 125, sideHip, "Begin with your torso in line with your thighs."));
register("Hip Thrust|Single-Leg Hip Thrust|Glute Bridge|Frog Pump",
  angle(hip, 145, 162, sideHip, "Lower your hips to start."));
register("Bird Dog", angle(raise.joints, 105, 150,
  "Film side-on with the reaching arm closest to the camera. Complete one side at a time.", "Start on hands and knees."));
register("Dead Bug", angle(raise.joints, 105, 150,
  "Film side-on with the moving arm closest to the camera. Complete one side at a time.", "Reach both arms toward the ceiling."));
register("Wall Slide with Reach", angle(raise.joints, 100, 145,
  "Film from behind with your hips, shoulders and elbows visible.", "Lower your elbows to start."));
register("Cable Crunch", angle(hip, 145, 110, sideHip, "Start with your torso extended."));
register("Standing Cable Knee Drive|Hanging Knee Raise|Banded Hip Flexor March|Supine Straight-Leg Raise",
  angle(hip, 155, 115, sideHip + " Track one working leg at a time.", "Start with the working leg lowered."));
register("Seated Knee Tuck", angle(hip, 125, 85, sideHip, "Extend your legs to start."));
register("Reverse Hyperextension", angle(hip, 125, 158, sideHip, "Lower your legs to start."));
register("Side-Lying Hip Abduction|Standing Cable Hip Abduction",
  angle(hip, 167, 150, "Face the camera with your working leg clearly visible. Keep your torso still.", "Bring your legs together."));
register("Standing Cable Hip Adduction|Side-Lying Hip Adduction",
  angle(hip, 151, 168, "Face the camera with the moving leg clearly visible.", "Start with the working leg out to the side."));
register("Standing Calf Raise|Seated Calf Raise|Single-Leg Calf Raise|Leg Press Calf Raise|Donkey Calf Raise",
  angle(ankle, 116, 127, sideFoot, "Lower your heel to start."));
register("Wall Tibialis Raise|Tib Bar Raise|Seated Toe Raise|Banded Ankle Dorsiflexion",
  angle(ankle, 108, 98, sideFoot, "Lower your toes to start."));

// The angle between the two limb segments captures opening and closing even
// when the elbow or knee stays bent at a constant angle.
function pairedAngle(segments, from, to, setup, ready) {
  return { ...angle([], from, to, setup, ready), segments };
}

const thighs = [23, 25, 24, 26];
const upperArms = [11, 13, 12, 14];
register("Machine Hip Abduction|Clamshell", pairedAngle(thighs, 20, 40,
  "Aim the camera along your torso toward your knees so both thighs spread apart on screen.",
  "Bring your knees together."));
register("Machine Hip Adduction", pairedAngle(thighs, 40, 20,
  "Aim the camera down toward both thighs so their full spread is visible.", "Start with your knees apart."));
register("Cable Kickback", pairedAngle(thighs, 12, 25,
  "Film slightly off to the side so both hips and knees stay visible as you extend one leg back.", "Bring your thighs together."));
register("Cable Chest Fly|Pec Deck Fly", pairedAngle(upperArms, 125, 55,
  "Use an elevated front view looking down so both upper arms are visible as they come together.",
  "Open your arms to start."));
register("Reverse Cable Fly|Reverse Pec Deck|Rope Reverse Pullback", pairedAngle(upperArms, 55, 125,
  "Use an elevated rear view looking down so both upper arms are visible as they spread apart.",
  "Bring your arms forward to start."));

export function movementFor(name = "") {
  const exercise = name.trim().toLowerCase();
  if (catalog.has(exercise)) return catalog.get(exercise);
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
  let activeSide = null;
  return function track(points, width, height) {
    if (movement.segments) {
      const limbs = movement.segments.map(id => points?.[id]);
      if (!limbs.every(p => p && p.visibility >= 0.65 && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1)) return null;
      return segmentAngle(...limbs, width, height);
    }
    const sides = [0, 1].map(offset => movement.joints.map(id => points?.[id + offset]));
    const score = side => Math.min(...side.map(p =>
      p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1 ? (p.visibility ?? 0) : 0));
    const scores = sides.map(score);
    if (activeSide === null) {
      activeSide = scores[1] > scores[0] ? 1 : 0;
    }
    if (scores[activeSide] < 0.65) {
      // Reset the partial rep before acquiring another side on the next frame.
      activeSide = null;
      return null;
    }
    const [first, pivot, last] = sides[activeSide];
    return segmentAngle(pivot, first, pivot, last, width, height);
  };
}

function segmentAngle(originA, first, originB, last, width, height) {
  const ax = (first.x - originA.x) * width, ay = (first.y - originA.y) * height;
  const bx = (last.x - originB.x) * width, by = (last.y - originB.y) * height;
  const cosine = (ax * bx + ay * by) / (Math.hypot(ax, ay) * Math.hypot(bx, by));
  return Math.acos(Math.max(-1, Math.min(1, cosine))) * 180 / Math.PI;
}
