// Match the video's intrinsic dimensions so both layers share the same object-fit.
export function drawPosePoints(canvas, points, width, height) {
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#64ffad";
  ctx.strokeStyle = "#15231d";
  const radius = Math.max(2, Math.min(width, height) * 0.008);
  ctx.lineWidth = radius / 3;
  for (const { x, y, visibility } of points ?? []) {
    if (!(visibility >= 0.5 && x >= 0 && x <= 1 && y >= 0 && y <= 1)) continue;
    ctx.beginPath();
    ctx.arc(x * width, y * height, radius, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
  }
}
