import { nanoid } from "nanoid";
import type { PaintMark } from "./types";
import { randomBetween } from "./math";

export function randomTextureIndex() {
  return Math.floor(Math.random() * 16);
}

export function createBlobMark(params: {
  x: number;
  y: number;
  color: string;
  size: number;
  textureIndex?: number;
  type?: PaintMark["type"];
}): PaintMark {
  return {
    id: nanoid(),
    type: params.type ?? "blob",
    x: params.x,
    y: params.y,
    color: params.color,
    size: params.size,
    opacity: 0.92,
    rotation: Math.random() * Math.PI * 2,
    scaleX: randomBetween(0.97, 1.03),
    scaleY: randomBetween(0.97, 1.03),
    textureIndex: params.textureIndex ?? randomTextureIndex(),
  };
}
