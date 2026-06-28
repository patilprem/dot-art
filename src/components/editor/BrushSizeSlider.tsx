import { MAX_BRUSH_SIZE, MIN_BRUSH_SIZE } from "../../lib/paint/constants";

type BrushSizeSliderProps = {
  value: number;
  onChange: (value: number) => void;
};

export default function BrushSizeSlider({ value, onChange }: BrushSizeSliderProps) {
  return (
    <label className="control-block">
      <span>Size {value}px</span>
      <input
        min={MIN_BRUSH_SIZE}
        max={MAX_BRUSH_SIZE}
        type="range"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
    </label>
  );
}
