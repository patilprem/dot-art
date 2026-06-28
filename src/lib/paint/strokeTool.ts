import { STROKE_SPACING_RATIO } from "./constants";
import { createBlobMark, randomTextureIndex } from "./blobTool";
import { interpolatePoints, randomBetween } from "./math";
import type { PaintMark, Point } from "./types";

export function createStrokeStamp(point: Point, color: string, size: number): PaintMark {
  const jitter = size * 0.08;

  return createBlobMark({
    x: point.x + randomBetween(-jitter, jitter),
    y: point.y + randomBetween(-jitter, jitter),
    color,
    size: size * randomBetween(0.9, 1.12),
    textureIndex: randomTextureIndex(),
    type: "strokeStamp",
  });
}

export function createStrokeSegment(from: Point, to: Point, color: string, size: number) {
  const spacing = size * STROKE_SPACING_RATIO;
  return interpolatePoints(from, to, spacing).map((point) => createStrokeStamp(point, color, size));
}
