import { useEffect, useRef, useState } from "react";

export default function DeleteMenu({ label, children, disabled, onClick, onEdit }) {
  const [open, setOpen] = useState(false);
  const menu = useRef(null);
  const trigger = useRef(null);
  useEffect(() => {
    if (!open) return;
    function dismiss(event) {
      if (!menu.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  return (
    <span className="delete-menu" ref={menu}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          setOpen(false);
          trigger.current.focus();
        }
      }}>
      <button ref={trigger} type="button" className="btn-icon" aria-expanded={open}
        aria-label={`Actions for ${label}`} disabled={disabled}
        onClick={() => setOpen(!open)}>⋯</button>
      {open && <span className="delete-menu-panel">
        {onEdit && <button type="button" className="btn-secondary" disabled={disabled}
          onClick={() => { setOpen(false); trigger.current.focus(); onEdit(); }}>Edit</button>}
        <button type="button" className="btn-secondary" disabled={disabled}
          onClick={() => { setOpen(false); trigger.current.focus(); onClick(); }}>{children}</button>
      </span>}
    </span>
  );
}
