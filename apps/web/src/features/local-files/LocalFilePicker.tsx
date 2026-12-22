import { useRef, useState } from "react";
import type { DragEvent } from "react";
import { Upload } from "lucide-react";
import { ACCEPTED_FILE_INPUT } from "../../lib/errors.ts";

interface LocalFilePickerProps {
  disabled: boolean;
  onAddFiles: (files: File[]) => void;
}

export function LocalFilePicker({ disabled, onAddFiles }: LocalFilePickerProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    onAddFiles(Array.from(fileList));
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!disabled) setDragging(true);
  };

  const handleDragLeave = () => {
    setDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    handleFiles(event.dataTransfer.files);
  };

  return (
    <div id="panel-local" role="tabpanel" aria-labelledby="tab-local">
      <span className="section-label">Media files</span>
      <div
        className={`dropzone${dragging ? " dropzone-active" : ""}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <div className="dropzone-copy">
          <p className="dropzone-title">Drop audio or video files here, or browse from disk</p>
          <p className="dropzone-formats">
            MP4 · MOV · MKV · WebM · M4A · AAC · MP3 · WAV · FLAC · OGG
          </p>
        </div>
        <button
          type="button"
          className="btn"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          <Upload size={14} strokeWidth={1.8} aria-hidden="true" />
          <span>Choose files</span>
        </button>
        <input
          ref={inputRef}
          type="file"
          className="sr-only"
          accept={ACCEPTED_FILE_INPUT}
          multiple
          aria-label="Choose local media files"
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>
    </div>
  );
}
