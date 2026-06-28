import type { Signature } from "./types";

export function createDefaultSignature(text: string, width: number, height: number): Signature {
  return {
    text,
    x: width - 170,
    y: height - 72,
    size: 36,
    color: "#111827",
    opacity: 0.82,
    rotation: -0.02,
  };
}
