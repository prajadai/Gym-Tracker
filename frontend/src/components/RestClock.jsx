import { useEffect, useRef } from "react";

export default function RestClock({ seconds, onSkip }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    element.showModal();
    return () => element.close();
  }, []);
  const minutes = Math.floor(seconds / 60);
  return <dialog ref={dialog} className="rest-clock" aria-labelledby="rest-title"
    onCancel={event => { event.preventDefault(); onSkip(); }}>
    <div className="rest-clock-content">
      <h2 id="rest-title">Rest timer</h2>
      <div className="rest-digits" role="timer" aria-label={minutes + " minutes, " + seconds % 60 + " seconds"}>
        {minutes}:{String(seconds % 60).padStart(2, "0")}
      </div>
      <button type="button" className="btn-secondary" onClick={onSkip}>Skip rest</button>
    </div>
  </dialog>;
}
