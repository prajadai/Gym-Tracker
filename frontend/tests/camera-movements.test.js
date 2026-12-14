import assert from "node:assert/strict";
import test from "node:test";
import { createAngleTracker, createRepCounter, movementFor } from "../src/camera/movements.js";

// Synthetic image landmarks in a 640 x 480 frame with a known projected angle.
function pose(movement, degrees, side) {
  const points = [];
  function place(id, x, y) {
    points[id] = { x: x / 640, y: y / 480, visibility: 0.95 };
  }
  const radians = degrees * Math.PI / 180;
  if (movement.segments) {
    const [a, b, c, d] = movement.segments;
    place(a, 200, 200);
    place(b, 250, 200);
    place(c, 350, 200);
    place(d, 350 + 50 * Math.cos(radians), 200 + 50 * Math.sin(radians));
  } else {
    const [a, b, c] = movement.joints.map(id => id + side);
    place(a, 250, 200);
    place(b, 200, 200);
    place(c, 200 + 50 * Math.cos(radians), 200 + 50 * Math.sin(radians));
  }
  return points;
}

const examples = [
  ["Bench Press", 165, 90], ["Overhead Press", 90, 165], ["Push-Up", 170, 90],
  ["Cable Chest Fly", 145, 40], ["Reverse Pec Deck", 40, 145],
  ["Lat Pulldown", 165, 85], ["T-Bar Row", 165, 85], ["Straight-Arm Pulldown", 110, 20],
  ["Romanian Deadlift", 170, 95], ["Hip Thrust", 120, 170], ["Reverse Hyperextension", 100, 170],
  ["Front Squat", 170, 90], ["Leg Press", 165, 95], ["Leg Extension", 95, 170],
  ["Seated Leg Curl", 170, 95], ["Cable Kickback", 5, 35], ["Hanging Knee Raise", 170, 95],
  ["Machine Hip Adduction", 50, 10], ["Clamshell", 10, 50],
  ["Single-Leg Calf Raise", 105, 135], ["Wall Tibialis Raise", 115, 90],
  ["Bird Dog", 90, 165], ["Cable Crunch", 155, 95], ["Reverse Curl", 170, 60],
  ["Single-Arm Cable Lateral Raise", 10, 85], ["Rope Pushdown", 90, 170],
];

for (const [name, start, target] of examples) {
  test(name, () => {
    const movement = movementFor(name);
    assert.ok(movement);
    for (const side of [0, 1]) {
      const track = createAngleTracker(movement);
      const count = createRepCounter(movement);
      let time = 0;
      function hold(degrees) {
        const points = pose(movement, degrees, side);
        let result;
        for (let frame = 0; frame < 3; frame++) {
          result = count(track(points, 640, 480), time += 100);
        }
        return result.reps;
      }
      hold(start);
      hold((start + target) / 2);
      assert.equal(hold(start), 0);
      hold(target);
      assert.equal(hold(start), 1);
      hold(target);
      assert.equal(track([], 640, 480), null);
      count(null, time += 100);
      assert.equal(hold(start), 1);
      hold(target);
      assert.equal(hold(start), 2);
    }
  });
}
test("holds, carries and partial-rep protocols stay manual", () => {
  for (const name of ["Front Plank", "Farmer Carry", "Biceps 21s"]) assert.equal(movementFor(name), null);
});
