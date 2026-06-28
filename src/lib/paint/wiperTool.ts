import { nanoid } from "nanoid";
import { SMEAR_INTENSITY, WIPER_HEIGHT, WIPER_WIDTH } from "./constants";
import { normalize, randomBetween } from "./math";
import type { PaintMark, Point, SmearTrail } from "./types";

export function markUnderWiper(mark: PaintMark, center: Point) {
  const halfWidth = WIPER_WIDTH / 2;
  const halfHeight = WIPER_HEIGHT / 2;
  const nearestX = Math.max(center.x - halfWidth, Math.min(mark.x, center.x + halfWidth));
  const nearestY = Math.max(center.y - halfHeight, Math.min(mark.y, center.y + halfHeight));
  const radius = mark.size * 0.5;
  return Math.hypot(mark.x - nearestX, mark.y - nearestY) <= radius;
}

export function createSmearsForMark(mark: PaintMark, dragVector: Point, distance: number): SmearTrail[] {
  const direction = normalize(dragVector);
  const smearLength = Math.max(mark.size * 4.8, distance * SMEAR_INTENSITY);
  const trailCount = mark.type === "blob" && Math.random() > 0.72 ? 2 : 1;

  return Array.from({ length: trailCount }, (_, index) => {
    const sideOffset = (index - (trailCount - 1) / 2) * mark.size * 0.12;
    const lengthVariation = randomBetween(0.9, 1.04);
    const perpendicular = { x: -direction.y, y: direction.x };

    return {
      id: nanoid(),
      sourceMarkId: mark.id,
      color: mark.color,
      points: [
        {
          x: mark.x + perpendicular.x * sideOffset,
          y: mark.y + perpendicular.y * sideOffset,
        },
        {
          x: mark.x + direction.x * smearLength * 0.5 + perpendicular.x * sideOffset,
          y: mark.y + direction.y * smearLength * 0.5 + perpendicular.y * sideOffset + randomBetween(-3, 3),
        },
        {
          x: mark.x + direction.x * smearLength * lengthVariation + perpendicular.x * sideOffset,
          y: mark.y + direction.y * smearLength * lengthVariation + perpendicular.y * sideOffset + randomBetween(-5, 5),
        },
      ],
      width: mark.size * randomBetween(1.12, 1.46),
      opacity: randomBetween(0.56, 0.78),
      textureSeed: Math.random(),
    };
  });
}
