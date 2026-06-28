import type { Point } from "./types";

export function randomBetween(min: number, max: number) {
  return min + Math.random() * (max - min);
}

export function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function normalize(vector: Point): Point {
  const length = Math.hypot(vector.x, vector.y);
  if (length === 0) return { x: 1, y: 0 };
  return { x: vector.x / length, y: vector.y / length };
}

export function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

export function interpolatePoints(from: Point, to: Point, spacing: number): Point[] {
  const total = distance(from, to);
  if (total === 0) return [to];

  const steps = Math.max(1, Math.floor(total / spacing));
  return Array.from({ length: steps }, (_, index) => {
    const t = (index + 1) / steps;
    return {
      x: from.x + (to.x - from.x) * t,
      y: from.y + (to.y - from.y) * t,
    };
  });
}
