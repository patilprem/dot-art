import type { Signature } from "../../lib/paint/types";
import { createDefaultSignature } from "../../lib/paint/signature";

type SignaturePanelProps = {
  signature?: Signature;
  width: number;
  height: number;
  onPreview: (signature?: Signature) => void;
  onCommit: (signature?: Signature) => void;
};

export default function SignaturePanel({ signature, width, height, onPreview, onCommit }: SignaturePanelProps) {
  const current = signature ?? createDefaultSignature("", width, height);

  function update(next: Signature | undefined, commit = false) {
    onPreview(next);
    if (commit) onCommit(next);
  }

  return (
    <section className="signature-panel" aria-label="Signature settings">
      <label className="control-block">
        <span>Signature</span>
        <input
          type="text"
          value={current.text}
          placeholder="Your name"
          onChange={(event) => {
            const text = event.target.value;
            update(text ? { ...current, text } : undefined);
          }}
          onBlur={() => onCommit(current.text ? current : undefined)}
        />
      </label>
      <label className="control-block">
        <span>Signature size {current.size}px</span>
        <input
          min="18"
          max="72"
          type="range"
          value={current.size}
          onChange={(event) => update({ ...current, size: Number(event.target.value) })}
          onMouseUp={() => onCommit(current.text ? current : undefined)}
          onTouchEnd={() => onCommit(current.text ? current : undefined)}
        />
      </label>
      <label className="control-block">
        <span>Opacity {Math.round(current.opacity * 100)}%</span>
        <input
          min="20"
          max="100"
          type="range"
          value={Math.round(current.opacity * 100)}
          onChange={(event) => update({ ...current, opacity: Number(event.target.value) / 100 })}
          onMouseUp={() => onCommit(current.text ? current : undefined)}
          onTouchEnd={() => onCommit(current.text ? current : undefined)}
        />
      </label>
      <label className="control-block compact-color">
        <span>Ink</span>
        <input
          type="color"
          value={current.color}
          onChange={(event) => update({ ...current, color: event.target.value }, true)}
        />
      </label>
    </section>
  );
}
