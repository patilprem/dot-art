import { DEFAULT_COLORS } from "../../lib/paint/constants";

type ColorPaletteProps = {
  value: string;
  onChange: (color: string) => void;
};

export default function ColorPalette({ value, onChange }: ColorPaletteProps) {
  return (
    <div className="palette" aria-label="Paint colors">
      {DEFAULT_COLORS.map((color) => (
        <button
          key={color}
          type="button"
          aria-label={`Use ${color}`}
          className={`swatch ${value === color ? "is-selected" : ""}`}
          style={{ backgroundColor: color }}
          onClick={() => onChange(color)}
        />
      ))}
      <label className="custom-color" title="Custom color">
        <input type="color" value={value} onChange={(event) => onChange(event.target.value)} />
      </label>
    </div>
  );
}
