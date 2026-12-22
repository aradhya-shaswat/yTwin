export interface ProgressBarProps {
  percent: number | null;
  indeterminate?: boolean;
  tone?: "active" | "done" | "error";
  label?: string;
}

export function ProgressBar({
  percent,
  indeterminate = false,
  tone = "active",
  label = "Progress",
}: ProgressBarProps) {
  const showIndeterminate = indeterminate && percent === null;
  const clamped = percent !== null ? Math.max(0, Math.min(100, percent)) : 0;

  return (
    <div
      className="progress-track"
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={showIndeterminate ? undefined : Math.round(clamped)}
    >
      {showIndeterminate ? (
        <div className="progress-indeterminate" />
      ) : (
        <div
          className={`progress-fill${tone === "done" ? " progress-fill-done" : tone === "error" ? " progress-fill-error" : ""}`}
          style={{ width: `${clamped}%` }}
        />
      )}
    </div>
  );
}
