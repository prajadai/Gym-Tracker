import { useEffect, useRef, useState } from "react";
import { pending } from "../api/outbox";
import { Api } from "../api/client";

export default function LogoutDialog({ onCancel, onLogout }) {
  const dialog = useRef(null);
  const [erase, setErase] = useState(false);
  const [, refresh] = useState(0);
  useEffect(() => {
    dialog.current.showModal();
    const update = () => refresh(n => n + 1);
    window.addEventListener("workout-sync", update);
    window.addEventListener("storage", update);
    return () => {
      window.removeEventListener("workout-sync", update);
      window.removeEventListener("storage", update);
    };
  }, []);
  const owner = Api.owner();
  const count = pending().length;
  const draftKey = "workout-draft:" + owner;
  const draft = !!localStorage.getItem(draftKey);
  function confirm() {
    if (erase) {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith("nextrep:" + owner + ":") || key === draftKey) localStorage.removeItem(key);
      }
    }
    onLogout();
  }
  return <dialog ref={dialog} aria-labelledby="logout-title" onCancel={onCancel}>
    <h2 id="logout-title">Log out of NextRep?</h2>
    <p role="status">{count} queued {count === 1 ? "entry" : "entries"}{draft ? " and 1 unfinished workout draft" : ""} on this device.</p>
    <label><input type="checkbox" checked={erase} onChange={e => setErase(e.target.checked)} />
      Clear my cached records and drafts from this device</label>
    {erase && (count > 0 || draft) && <p role="alert">Your unsynced entries and unfinished draft will be removed.</p>}
    <div><button autoFocus onClick={onCancel}>Cancel</button> <button onClick={confirm}>{erase ? "Clear and log out" : "Log out"}</button></div>
  </dialog>;
}
