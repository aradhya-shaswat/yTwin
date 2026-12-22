import type { KeyboardEvent } from "react";
import type { SourceMode } from "@ytwin/shared-types";
import { HardDrive, Link2 } from "lucide-react";

interface SourceSwitcherProps {
  mode: SourceMode;
  disabled: boolean;
  onChange: (mode: SourceMode) => void;
}

export function SourceSwitcher({ mode, disabled, onChange }: SourceSwitcherProps) {
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
      event.preventDefault();
      onChange(mode === "youtube" ? "local" : "youtube");
    }
  };

  return (
    <div className="workbench-rail">
      <div
        className="source-tabs"
        role="tablist"
        aria-label="Audio source"
        onKeyDown={handleKeyDown}
      >
        <button
          id="tab-youtube"
          type="button"
          role="tab"
          aria-selected={mode === "youtube"}
          aria-controls="panel-youtube"
          className="source-tab"
          disabled={disabled}
          onClick={() => onChange("youtube")}
        >
          <Link2 size={14} strokeWidth={1.8} aria-hidden="true" />
          <span>YouTube URL</span>
        </button>
        <button
          id="tab-local"
          type="button"
          role="tab"
          aria-selected={mode === "local"}
          aria-controls="panel-local"
          className="source-tab"
          disabled={disabled}
          onClick={() => onChange("local")}
        >
          <HardDrive size={14} strokeWidth={1.8} aria-hidden="true" />
          <span>Local file</span>
        </button>
      </div>
      <span className="source-privacy-cue">
        {mode === "youtube"
          ? "Streamed via API · encoded locally"
          : "Never uploaded · stays on device"}
      </span>
    </div>
  );
}
