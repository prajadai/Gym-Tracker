export default function ProgressRing({ ratio, children }) {
  const percent = Math.min(100, Math.max(0, (ratio ?? 0) * 100));
  return <div className="progress-ring" style={{ "--fill": percent + "%" }}>
    <div>{children}</div>
  </div>;
}
