import React from "react";

export default function Toast({ toast }) {


  return (
    <div role="status" aria-live="polite" aria-atomic="true" id={toast ? "toast" : undefined} className={toast?.isError ? "error" : ""}>
      {toast?.message}
    </div>
  );
}