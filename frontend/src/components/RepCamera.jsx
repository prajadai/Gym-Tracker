import { useEffect, useRef, useState } from "react";
import { createRepCounter, createAngleTracker } from "../camera/movements";

import { drawPosePoints } from "../camera/overlay";

export default function RepCamera({ movement, onFinish, onCancel }) {
  const overlay = useRef(null);
  const video = useRef(null);
  const [status, setStatus] = useState({ reps: 0, hint: "Opening camera…" });
  const [facing, setFacing] = useState("user");
  const counter = useRef(null);
  useEffect(() => {
    counter.current = createRepCounter(movement);
  }, [movement]);

  useEffect(() => {
    let closed = false, stream, model, frame;
    const canvas = overlay.current;
    const observe = counter.current;
    const { reps } = observe(null, 0);
    setStatus({ reps, hint: "Opening camera…" });
    const track = createAngleTracker(movement);
    function stop() {
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach(track => track.stop());
      model?.close();
      model = null;
    }
    function fail(error) {
      stop();
      if (!closed) canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
      if (!closed) setStatus(old => ({ ...old, hint: error.message || "Camera unavailable." }));
    }
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera access requires HTTPS or localhost.");
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: facing === "environment" ? { exact: facing } : { ideal: facing }, width: { ideal: 640 }, height: { ideal: 480 } },
      });
      if (closed) return stop();
      const player = video.current;
      player.srcObject = stream;
      await player.play();
      if (closed) return;
      setStatus({ reps, hint: "Loading pose tracker…" });
      const { loadPoseModel } = await import("../camera/model");
      if (closed) return;
      model = await loadPoseModel();
      if (closed) return stop();
      let previousFrame = -1, lastTime = -Infinity;
      function tick(now) {
        if (closed) return;
        try {
          if (player.readyState >= 2 && previousFrame !== player.currentTime && now - lastTime >= 90) {
            if (now - lastTime > 700) {
              observe(null, now);
            }
            previousFrame = player.currentTime;
            lastTime = now;
            const result = model.detectForVideo(player, now);
            drawPosePoints(canvas, result.landmarks[0], player.videoWidth, player.videoHeight);
            const next = observe(track(result.landmarks[0], player.videoWidth, player.videoHeight), now);
            result.close();
            setStatus(old => old.reps === next.reps && old.hint === next.hint ? old : next);
          }
          frame = requestAnimationFrame(tick);
        } catch (error) { fail(error); }
      }
      frame = requestAnimationFrame(tick);
    }
    start().catch(fail);
    return () => {
      closed = true;
      stop();
      canvas.getContext("2d").clearRect(0, 0, canvas.width, canvas.height);
    };
  }, [movement, facing]);

  return <div className="squat-camera">
    <p>{movement.setup}</p>
    <div className="camera-preview">
      <video ref={video} muted playsInline aria-label="Live exercise camera preview with pose points" />
      <canvas ref={overlay} aria-hidden="true" />
    </div>
    <p role="status"><strong>{status.reps} reps</strong> · {status.hint}</p>
    <button type="button" className="btn-secondary"
      onClick={() => setFacing(current => current === "user" ? "environment" : "user")}>
      {facing === "user" ? "Use back camera" : "Use selfie camera"}
    </button>
    <button type="button" className="btn-primary" disabled={!status.reps}
      onClick={() => onFinish(status.reps)}>Use {status.reps} reps</button>
    <button type="button" className="btn-secondary" onClick={onCancel}>Close camera</button>
  </div>;
}
