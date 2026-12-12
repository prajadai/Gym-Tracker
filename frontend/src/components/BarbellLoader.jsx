import React from "react";

export default function BarbellLoader({ label = "Loading plates…" }) {
  return (
    <div className="barbell-loader" role="status" aria-live="polite">
      <div className="barbell-rig" aria-hidden="true">
        <div className="barbell-shaft">
          <span className="barbell-stop left" />
          <span className="barbell-stop right" />
        </div>

        <div className="plate-stack left">
          <span className="plate plate-20" />
          <span className="plate plate-10" />
          <span className="plate plate-5" />
          <span className="plate plate-2_5" />
          <span className="plate plate-collar" />
        </div>

        <div className="plate-stack right">
          <span className="plate plate-20" />
          <span className="plate plate-10" />
          <span className="plate plate-5" />
          <span className="plate plate-2_5" />
          <span className="plate plate-collar" />
        </div>
      </div>
      <div className="barbell-loader-label">{label}</div>
    </div>
  );
}