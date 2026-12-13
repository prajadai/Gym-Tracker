import { useId } from "react";

export default function DeleteMenu({ label, children, disabled, onClick }) {
  const id = useId();
  return (
    <span className="delete-menu">
      <button type="button" className="btn-icon" popoverTarget={id}
        aria-label={`Actions for ${label}`} disabled={disabled}>⋯</button>
      <span id={id} popover="auto" className="delete-menu-panel">
        <button type="button" className="btn-secondary" disabled={disabled}
          onClick={(event) => {
            event.currentTarget.closest("[popover]").hidePopover();
            onClick();
          }}>{children}</button>
      </span>
    </span>
  );
}
