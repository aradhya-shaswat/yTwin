import { SUPPORTED_MP3_BITRATES, type Mp3Bitrate, type OutputFormat } from "@ytwin/shared-types";

interface FormatSettingsProps {
  format: OutputFormat;
  bitrate: Mp3Bitrate;
  disabled: boolean;
  onFormatChange: (format: OutputFormat) => void;
  onBitrateChange: (bitrate: Mp3Bitrate) => void;
}

export function FormatSettings({
  format,
  bitrate,
  disabled,
  onFormatChange,
  onBitrateChange,
}: FormatSettingsProps) {
  return (
    <div className="config-grid">
      <div>
        <span className="section-label" id="output-format-label">
          Output
        </span>
        <div className="toggle-grid" role="group" aria-labelledby="output-format-label">
          <button
            type="button"
            className="toggle-cell"
            aria-pressed={format === "mp3"}
            disabled={disabled}
            onClick={() => onFormatChange("mp3")}
          >
            MP3
          </button>
          <button
            type="button"
            className="toggle-cell"
            aria-pressed={format === "wav"}
            disabled={disabled}
            onClick={() => onFormatChange("wav")}
          >
            WAV
          </button>
        </div>
      </div>

      <div>
        {format === "mp3" ? (
          <>
            <span className="section-label" id="mp3-bitrate-label">
              Bitrate (CBR kbps)
            </span>
            <div className="bitrate-group" role="group" aria-labelledby="mp3-bitrate-label">
              {SUPPORTED_MP3_BITRATES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="bitrate-btn"
                  aria-pressed={bitrate === option}
                  disabled={disabled}
                  onClick={() => onBitrateChange(option)}
                >
                  {option}
                </button>
              ))}
            </div>
            <p className="field-hint">
              Constant bitrate via libmp3lame. Selecting a higher bitrate does not restore detail
              absent from the source.
            </p>
          </>
        ) : (
          <>
            <span className="section-label">PCM specification</span>
            <div className="wav-spec">16-bit PCM LE · source sample rate · source channels</div>
            <p className="field-hint">
              Uncompressed WAV container. Does not improve quality over a compressed source file.
            </p>
          </>
        )}
      </div>
    </div>
  );
}
