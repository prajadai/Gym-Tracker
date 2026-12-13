import { useEffect, useRef, useState } from "react";
import { createRepCounter, createAngleTracker } from "../camera/movements";

export default function RepCamera({ movement, onFinish, onCancel }) {
  const video = useRef(null);
  const [status, setStatus] = useState({ reps: 0, hint: "Opening camera…" });
  useEffect(() => {
    let closed = false, stream, model, frame;
    const observe = createRepCounter(movement);
    const track = createAngleTracker(movement);
    function stop() {
      cancelAnimationFrame(frame);
      stream?.getTracks().forEach(track => track.stop());
      model?.close();
      model = null;
    }
    function fail(error) {
      stop();
      if (!closed) setStatus(old => ({ ...old, hint: error.message || "Camera unavailable." }));
    }
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error("Camera access requires HTTPS or localhost.");
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false, video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
      });
      if (closed) return stop();
      const player = video.current;
      player.srcObject = stream;
      await player.play();
      if (closed) return;
      setStatus({ reps: 0, hint: "Loading pose tracker…" });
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
    return () => { closed = true; stop(); };
  }, [movement]);

  return <div className="squat-camera">
    <p>{movement.setup}</p>
    <video ref={video} muted playsInline aria-label="Live exercise camera preview" />
    <p role="status"><strong>{status.reps} reps</strong> · {status.hint}</p>
    <button type="button" className="btn-primary" disabled={!status.reps}
      onClick={() => onFinish(status.reps)}>Use {status.reps} reps</button>
    <button type="button" className="btn-secondary" onClick={onCancel}>Close camera</button>
  </div>;
}
