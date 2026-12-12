import React from "react";

export default function Toast({ toast }) {
  if (!toast) return null;

  return (
    <div id="toast" className={toast.isError ? "error" : ""}>
      {toast.message}
    </div>
  );
}