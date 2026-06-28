import type { ReactNode } from "react";

type ToolButtonProps = {
  label: string;
  active?: boolean;
  disabled?: boolean;
  icon: ReactNode;
  onClick: () => void;
};

export default function ToolButton({ label, active, disabled, icon, onClick }: ToolButtonProps) {
  return (
    <button
      className={`tool-button ${active ? "is-active" : ""}`}
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
