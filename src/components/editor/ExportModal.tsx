import type { MaskType } from "../../lib/paint/types";

type ExportModalProps = {
  open: boolean;
  maskType: MaskType;
  exportSize: string;
  onMaskChange: (mask: MaskType) => void;
  onSizeChange: (size: string) => void;
  onDownload: () => void;
  onClose: () => void;
};

const sizes = ["1080x1350", "1080x1080", "1080x1920"];
const masks: MaskType[] = ["none", "circle", "oval", "square"];

export default function ExportModal({
  open,
  maskType,
  exportSize,
  onMaskChange,
  onSizeChange,
  onDownload,
  onClose,
}: ExportModalProps) {
  if (!open) return null;

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="export-modal" role="dialog" aria-modal="true" aria-label="Export artwork" onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-header">
          <h2>Export PNG</h2>
          <button type="button" aria-label="Close" onClick={onClose}>
            x
          </button>
        </div>
        <label className="control-block">
          <span>Size</span>
          <select value={exportSize} onChange={(event) => onSizeChange(event.target.value)}>
            {sizes.map((size) => (
              <option key={size} value={size}>
                {size.replace("x", " x ")}
              </option>
            ))}
          </select>
        </label>
        <div className="segmented" aria-label="Artwork mask">
          {masks.map((mask) => (
            <button
              key={mask}
              type="button"
              className={maskType === mask ? "is-active" : ""}
              onClick={() => onMaskChange(mask)}
            >
              {mask}
            </button>
          ))}
        </div>
        <button className="download-button" type="button" onClick={onDownload}>
          Download artwork
        </button>
      </section>
    </div>
  );
}
