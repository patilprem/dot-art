import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, RotateCcw } from "lucide-react";
import {
  DEFAULT_BRUSH_SIZE,
  DEFAULT_CANVAS_HEIGHT,
  DEFAULT_CANVAS_WIDTH,
  MAX_MARKS,
  MAX_SMEARS,
  WIPER_HEIGHT,
  WIPER_WIDTH,
} from "../../lib/paint/constants";
import { createBlobMark } from "../../lib/paint/blobTool";
import { downloadDataUrl } from "../../lib/paint/exportEngine";
import { applyAction, undoAction } from "../../lib/paint/history";
import { clamp, distance } from "../../lib/paint/math";
import { createDefaultSignature } from "../../lib/paint/signature";
import { createStrokeSegment } from "../../lib/paint/strokeTool";
import { markUnderWiper } from "../../lib/paint/wiperTool";
import type { EditorAction, MaskType, PaintMark, PaintProject, Point, Signature, SmearTrail, ToolType } from "../../lib/paint/types";
import EditorToolbar from "./EditorToolbar";
import ExportModal from "./ExportModal";
import SignaturePanel from "./SignaturePanel";

const dpr = () => Math.min(window.devicePixelRatio || 1, 2);

type GuideDot = Point & {
  color: string;
  size: number;
};

type GuideStroke = {
  color: string;
  size: number;
  points: Point[];
};

const cakeShape = {
  topY: 255,
  bottomY: 650,
  topLeft: 230,
  topRight: 670,
  bottomLeft: 205,
  bottomRight: 695,
  plateY: 650,
};

const cakeGuideStrokes: GuideStroke[] = [
  {
    color: "#ffd21f",
    size: 46,
    points: [
      { x: 292, y: 272 },
      { x: 330, y: 286 },
      { x: 372, y: 290 },
      { x: 414, y: 260 },
      { x: 478, y: 223 },
    ],
  },
];

function createProject(): PaintProject {
  const now = Date.now();
  return {
    id: crypto.randomUUID(),
    width: DEFAULT_CANVAS_WIDTH,
    height: DEFAULT_CANVAS_HEIGHT,
    background: "#ffffff",
    maskType: "none",
    marks: [],
    smears: [],
    createdAt: now,
    updatedAt: now,
  };
}

function hexToRgba(hex: string, alpha: number) {
  const normalized = hex.replace("#", "");
  const value = Number.parseInt(normalized.length === 3 ? normalized.split("").map((c) => c + c).join("") : normalized, 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function hexToRgb(hex: string) {
  const normalized = hex.replace("#", "");
  const value = Number.parseInt(normalized.length === 3 ? normalized.split("").map((c) => c + c).join("") : normalized, 16);
  return {
    r: (value >> 16) & 255,
    g: (value >> 8) & 255,
    b: value & 255,
  };
}

function mixColor(hex: string, target: "white" | "black", amount: number, alpha = 1) {
  const base = hexToRgb(hex);
  const to = target === "white" ? 255 : 0;
  const r = Math.round(base.r + (to - base.r) * amount);
  const g = Math.round(base.g + (to - base.g) * amount);
  const b = Math.round(base.b + (to - base.b) * amount);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function organicBlobPath(ctx: CanvasRenderingContext2D, mark: PaintMark, scale = 1) {
  const points = 36;
  const radius = (mark.size * scale) / 2;
  ctx.beginPath();
  for (let i = 0; i <= points; i += 1) {
    const angle = (i / points) * Math.PI * 2;
    const noise = Math.sin(angle * (2 + (mark.textureIndex % 3))) * 0.012 + Math.cos(angle * (4 + (mark.textureIndex % 4))) * 0.009;
    const wobble = 1 + noise;
    const x = Math.cos(angle) * radius * mark.scaleX * wobble;
    const y = Math.sin(angle) * radius * mark.scaleY * wobble;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function drawMark(ctx: CanvasRenderingContext2D, mark: PaintMark, scale = 1) {
  ctx.save();
  ctx.translate(mark.x * scale, mark.y * scale);
  ctx.rotate(mark.rotation);
  ctx.globalAlpha = mark.opacity * 0.42;
  organicBlobPath(ctx, { ...mark, size: mark.size * 1.36, scaleX: mark.scaleX * 1.05, scaleY: mark.scaleY * 1.05 }, scale);
  const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, mark.size * scale * 0.88);
  halo.addColorStop(0, hexToRgba(mark.color, 0.26));
  halo.addColorStop(0.72, hexToRgba(mark.color, 0.1));
  halo.addColorStop(1, hexToRgba(mark.color, 0));
  ctx.fillStyle = halo;
  ctx.fill();

  ctx.globalAlpha = mark.opacity;
  ctx.shadowColor = "rgba(22, 18, 14, 0.24)";
  ctx.shadowBlur = 8 * scale;
  ctx.shadowOffsetX = 2 * scale;
  ctx.shadowOffsetY = 5 * scale;
  organicBlobPath(ctx, mark, scale);
  const fill = ctx.createRadialGradient(
    -mark.size * scale * 0.22,
    -mark.size * scale * 0.24,
    mark.size * scale * 0.05,
    mark.size * scale * 0.12,
    mark.size * scale * 0.18,
    mark.size * scale * 0.62,
  );
  fill.addColorStop(0, mixColor(mark.color, "white", 0.18, 0.94));
  fill.addColorStop(0.34, hexToRgba(mark.color, 0.98));
  fill.addColorStop(0.78, hexToRgba(mark.color, 1));
  fill.addColorStop(1, mixColor(mark.color, "black", 0.32, 0.94));
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.shadowColor = "transparent";

  ctx.lineWidth = Math.max(1.1, mark.size * scale * 0.08);
  ctx.strokeStyle = mixColor(mark.color, "black", 0.42, 0.28);
  ctx.stroke();

  ctx.globalAlpha = mark.opacity * 0.5;
  ctx.rotate(-mark.rotation * 0.4);
  ctx.beginPath();
  ctx.ellipse(-mark.size * scale * 0.18, -mark.size * scale * 0.24, mark.size * scale * 0.2, mark.size * scale * 0.055, -0.68, 0, Math.PI * 2);
  const shine = ctx.createLinearGradient(-mark.size * scale * 0.36, -mark.size * scale * 0.34, -mark.size * scale * 0.02, -mark.size * scale * 0.1);
  shine.addColorStop(0, "rgba(255,255,255,0.92)");
  shine.addColorStop(0.45, "rgba(255,255,255,0.7)");
  shine.addColorStop(1, "rgba(255,255,255,0.05)");
  ctx.fillStyle = shine;
  ctx.fill();

  ctx.globalAlpha = mark.opacity * 0.16;
  ctx.fillStyle = "#ffffff";
  for (let i = 0; i < 4; i += 1) {
    const a = i * 2.2 + mark.textureIndex;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * mark.size * scale * 0.2, Math.sin(a * 1.4) * mark.size * scale * 0.18, Math.max(0.9, mark.size * scale * 0.014), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawSmear(ctx: CanvasRenderingContext2D, smear: SmearTrail, scale = 1) {
  ctx.save();
  ctx.filter = "saturate(1.34)";
  ctx.globalCompositeOperation = "multiply";
  ctx.globalAlpha = smear.mode === "sheet" ? 0.12 : 0.1;
  if (smear.mode === "sheet") drawPaintSheet(ctx, { ...smear, opacity: 0.45 }, scale, false);
  else drawPaintRibbon(ctx, { ...smear, opacity: 0.42 }, scale, false);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  if (smear.mode === "sheet") drawPaintSheet(ctx, smear, scale, false);
  else drawPaintRibbon(ctx, smear, scale, false);
  ctx.restore();
}

function drawLiveSmear(ctx: CanvasRenderingContext2D, smear: SmearTrail, scale = 1) {
  ctx.save();
  if (smear.mode === "sheet") drawPaintSheet(ctx, smear, scale, true);
  else drawPaintRibbon(ctx, smear, scale, true);
  ctx.restore();
}

function quadraticPoint(start: Point, control: Point, end: Point, t: number): Point {
  const inv = 1 - t;
  return {
    x: inv * inv * start.x + 2 * inv * t * control.x + t * t * end.x,
    y: inv * inv * start.y + 2 * inv * t * control.y + t * t * end.y,
  };
}

function smearWidthAt(smear: SmearTrail, t: number) {
  const startWidth = smear.startWidth ?? smear.width * 1.08;
  const endWidth = smear.endWidth ?? smear.width * 0.48;
  const taper = startWidth * (1 - t) + endWidth * t;
  const belly = Math.sin(Math.PI * t) * startWidth * 0.08;
  return Math.max(8, taper + belly);
}

function drawPaintRibbon(ctx: CanvasRenderingContext2D, smear: SmearTrail, scale = 1, live = false) {
  const [start, control, end] = smear.points;
  ctx.save();
  ctx.globalCompositeOperation = "source-over";
  ctx.filter = live ? "none" : "saturate(1.34)";
  ctx.shadowColor = live ? "transparent" : "rgba(20, 14, 11, 0.16)";
  ctx.shadowBlur = live ? 0 : 7 * scale;
  ctx.shadowOffsetY = live ? 0 : 3 * scale;

  traceContinuousPaintMass(ctx, smear, scale);
  const fill = ctx.createLinearGradient(start.x * scale, start.y * scale, end.x * scale, end.y * scale);
  fill.addColorStop(0, mixColor(smear.color, "white", 0.07, smear.opacity * (live ? 0.9 : 1)));
  fill.addColorStop(0.2, hexToRgba(smear.color, smear.opacity));
  fill.addColorStop(0.68, hexToRgba(smear.color, smear.opacity * 0.98));
  fill.addColorStop(1, mixColor(smear.color, "black", 0.08, smear.opacity * 0.9));
  ctx.fillStyle = fill;
  ctx.globalAlpha = 1;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.globalAlpha = smear.opacity * (live ? 0.14 : 0.2);
  ctx.strokeStyle = mixColor(smear.color, "black", 0.3, 0.6);
  ctx.lineWidth = Math.max(1.2, smear.width * scale * 0.045);
  ctx.stroke();
  ctx.clip();

  ctx.filter = "none";
  const broadStreaks = Math.max(2, Math.min(6, Math.round((smear.startWidth ?? smear.width) / 24)));
  for (let stripe = 0; stripe < broadStreaks; stripe += 1) {
    const pct = broadStreaks === 1 ? 0.5 : stripe / (broadStreaks - 1);
    const offset = (pct - 0.5) * (smear.startWidth ?? smear.width) * 0.68;
    const stripeSeed = smear.textureSeed + stripe * 0.211;
    ctx.globalAlpha = smear.opacity * (live ? 0.12 : 0.18);
    ctx.lineCap = "round";
    ctx.lineWidth = Math.max(7 * scale, smear.width * scale * (0.18 + (stripeSeed % 0.1)));
    ctx.strokeStyle = stripe % 2 === 0 ? mixColor(smear.color, "white", 0.18, 0.58) : mixColor(smear.color, "black", 0.12, 0.42);
    ctx.beginPath();
    ctx.moveTo((start.x + offset * 0.8) * scale, (start.y + smear.width * 0.12) * scale);
    ctx.quadraticCurveTo(
      (control.x + offset + Math.sin(stripeSeed * 13) * smear.width * 0.12) * scale,
      (control.y + Math.sin(stripeSeed * 8) * smear.width * 0.18) * scale,
      (end.x + offset * 0.36 + Math.sin(stripeSeed * 19) * smear.width * 0.1) * scale,
      (end.y - smear.width * (0.14 + (stripeSeed % 0.2))) * scale,
    );
    ctx.stroke();
  }

  const poolWidth = smear.startWidth ?? smear.width;
  const poolHeight = Math.max(8, smear.width * 0.26);
  ctx.globalAlpha = smear.opacity * (live ? 0.68 : 0.92);
  ctx.fillStyle = mixColor(smear.color, "white", 0.05, 0.98);
  ctx.beginPath();
  ctx.ellipse(start.x * scale, (start.y + poolHeight * 0.45) * scale, poolWidth * scale * 0.56, poolHeight * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  const broadBand = poolWidth > 90;
  ctx.globalAlpha = smear.opacity * (live ? 0.16 : broadBand ? 0.11 : 0.22);
  ctx.lineCap = "round";
  ctx.lineWidth = Math.max(2, smear.width * scale * (broadBand ? 0.05 : 0.09));
  ctx.strokeStyle = "rgba(255,255,255,0.5)";
  ctx.beginPath();
  ctx.moveTo((start.x - smearWidthAt(smear, 0) * (broadBand ? 0.08 : 0.22)) * scale, (start.y + smear.width * 0.08) * scale);
  ctx.quadraticCurveTo(
    (control.x - smear.width * (broadBand ? 0.04 : 0.12)) * scale,
    (control.y + Math.sin(smear.textureSeed * 11) * 3) * scale,
    (end.x - smearWidthAt(smear, 1) * (broadBand ? 0.04 : 0.12)) * scale,
    (end.y - smear.width * 0.08) * scale,
  );
  ctx.stroke();
  ctx.restore();
}

function seededUnit(seed: number, index: number) {
  const value = Math.sin(seed * 1009 + index * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

function tracePaintSheetPath(
  ctx: CanvasRenderingContext2D,
  bounds: { x: number; y: number; width: number; height: number },
  topWave: number,
  bottomWave: number,
  leftLean: number,
  rightLean: number,
  scale = 1,
) {
  const { x, y, width, height } = bounds;
  ctx.beginPath();
  ctx.moveTo((x + leftLean) * scale, (y + topWave * 0.28) * scale);
  ctx.bezierCurveTo(
    (x + width * 0.1) * scale,
    (y - topWave * 0.28) * scale,
    (x + width * 0.23) * scale,
    (y + topWave * 0.92) * scale,
    (x + width * 0.38) * scale,
    (y + topWave * 0.5) * scale,
  );
  ctx.bezierCurveTo(
    (x + width * 0.55) * scale,
    (y - topWave * 0.38) * scale,
    (x + width * 0.76) * scale,
    (y - topWave * 0.2) * scale,
    (x + width + rightLean) * scale,
    (y + topWave * 0.34) * scale,
  );
  const rightEdge = [
    { x: x + width - 1 + rightLean * 0.65, y: y + height * 0.18 },
    { x: x + width - 6 + rightLean * 0.35, y: y + height * 0.42 },
    { x: x + width - 3 + rightLean * 0.55, y: y + height * 0.68 },
    { x: x + width - 10 + rightLean * 0.18, y: y + height - bottomWave * 0.55 },
  ];
  rightEdge.forEach((point) => ctx.lineTo(point.x * scale, point.y * scale));
  ctx.bezierCurveTo(
    (x + width * 0.76) * scale,
    (y + height + bottomWave * 0.1) * scale,
    (x + width * 0.28) * scale,
    (y + height + bottomWave * 0.22) * scale,
    (x + 9) * scale,
    (y + height - bottomWave * 0.38) * scale,
  );
  const leftEdge = [
    { x: x + 4 + leftLean * 0.35, y: y + height * 0.74 },
    { x: x + 2 + leftLean * 0.55, y: y + height * 0.48 },
    { x: x + 8 + leftLean * 0.25, y: y + height * 0.24 },
    { x: x + leftLean, y: y + topWave * 0.28 },
  ];
  leftEdge.forEach((point) => ctx.lineTo(point.x * scale, point.y * scale));
  ctx.closePath();
}

function strokePaintSourceRidge(
  ctx: CanvasRenderingContext2D,
  bounds: { x: number; y: number; width: number; height: number },
  color: string,
  opacity: number,
  topWave: number,
  scale = 1,
) {
  const { x, y, width } = bounds;
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = opacity * 0.78;
  ctx.shadowColor = "rgba(24, 18, 10, 0.2)";
  ctx.shadowBlur = 5 * scale;
  ctx.shadowOffsetY = 3 * scale;
  ctx.strokeStyle = mixColor(color, "black", 0.1, 0.9);
  ctx.lineWidth = Math.max(16, width * 0.13) * scale;
  ctx.beginPath();
  ctx.moveTo((x + width * 0.08) * scale, (y + topWave * 0.25) * scale);
  ctx.bezierCurveTo(
    (x + width * 0.2) * scale,
    (y + topWave * 0.3) * scale,
    (x + width * 0.3) * scale,
    (y + topWave * 0.82) * scale,
    (x + width * 0.42) * scale,
    (y + topWave * 0.52) * scale,
  );
  ctx.bezierCurveTo(
    (x + width * 0.55) * scale,
    (y + topWave * 0.12) * scale,
    (x + width * 0.72) * scale,
    (y + topWave * 0.05) * scale,
    (x + width * 0.9) * scale,
    (y + topWave * 0.34) * scale,
  );
  ctx.stroke();
  ctx.shadowColor = "transparent";

  ctx.strokeStyle = mixColor(color, "white", 0.12, 0.96);
  ctx.lineWidth = Math.max(12, width * 0.095) * scale;
  ctx.stroke();

  ctx.globalAlpha = opacity * 0.32;
  ctx.strokeStyle = "rgba(255,255,255,0.72)";
  ctx.lineWidth = Math.max(3, width * 0.025) * scale;
  ctx.beginPath();
  ctx.moveTo((x + width * 0.16) * scale, (y + topWave * 0.02) * scale);
  ctx.quadraticCurveTo((x + width * 0.5) * scale, (y + topWave * 0.38) * scale, (x + width * 0.82) * scale, (y + topWave * 0.1) * scale);
  ctx.stroke();
  ctx.restore();
}

function drawPaintSheet(ctx: CanvasRenderingContext2D, smear: SmearTrail, scale = 1, live = false) {
  if (!smear.bounds) return;
  const { x, y, width, height } = smear.bounds;
  const seed = smear.textureSeed;
  const topWave = smear.waveTop ? Math.min(64, Math.max(22, height * 0.12)) : height * 0.045;
  const bottomWave = Math.min(26, Math.max(10, height * 0.035));
  const leftLean = Math.sin(seed * 11) * 7;
  const rightLean = Math.sin(seed * 17) * 7;

  ctx.save();
  ctx.globalAlpha = smear.opacity * (live ? 0.76 : 1);
  ctx.shadowColor = live ? "transparent" : "rgba(28, 18, 14, 0.14)";
  ctx.shadowBlur = live ? 0 : 8 * scale;
  ctx.shadowOffsetY = live ? 0 : 4 * scale;
  tracePaintSheetPath(ctx, smear.bounds, topWave, bottomWave, leftLean, rightLean, scale);

  const fill = ctx.createLinearGradient(x * scale, y * scale, x * scale, (y + height) * scale);
  fill.addColorStop(0, mixColor(smear.color, "white", 0.08, 0.98));
  fill.addColorStop(0.2, hexToRgba(smear.color, 0.99));
  fill.addColorStop(0.68, hexToRgba(smear.color, 0.94));
  fill.addColorStop(0.9, mixColor(smear.color, "white", 0.06, 0.82));
  fill.addColorStop(1, mixColor(smear.color, "white", 0.2, 0.68));
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.clip();

  const filmBands = live ? Math.max(8, Math.round(width / 22)) : Math.max(34, Math.round(width / 5));
  for (let i = 0; i < filmBands; i += 1) {
    const left = x + seededUnit(seed, i) * width;
    const bandWidth = (2.5 + seededUnit(seed, i + 51) * 9) * scale;
    const alpha = (0.055 + seededUnit(seed, i + 87) * 0.09) * smear.opacity;
    const band = ctx.createLinearGradient(left * scale, y * scale, left * scale, (y + height) * scale);
    band.addColorStop(0, mixColor(smear.color, "white", 0.24, alpha * 0.8));
    band.addColorStop(0.34, hexToRgba(smear.color, alpha));
    band.addColorStop(0.78, hexToRgba(smear.color, alpha * 0.72));
    band.addColorStop(1, mixColor(smear.color, "white", 0.26, alpha * 0.34));
    ctx.globalAlpha = 1;
    ctx.fillStyle = band;
    ctx.fillRect(
      (left + Math.sin(seed * 9 + i) * 4) * scale,
      (y + topWave * seededUnit(seed, i + 22) * 0.8) * scale,
      bandWidth,
      (height * (0.72 + seededUnit(seed, i + 33) * 0.33)) * scale,
    );
  }

  const dryGaps = live ? Math.max(5, Math.round(width / 34)) : Math.max(24, Math.round(width / 9));
  for (let i = 0; i < dryGaps; i += 1) {
    const px = x + seededUnit(seed, i + 140) * width;
    const gapWidth = Math.max(1.3, (0.8 + seededUnit(seed, i + 141) * 5.5) * scale);
    const gapAlpha = (0.075 + seededUnit(seed, i + 142) * 0.13) * (live ? 0.45 : 1);
    ctx.globalAlpha = gapAlpha;
    ctx.strokeStyle = "rgba(255,255,255,0.82)";
    ctx.lineWidth = gapWidth;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo((px + Math.sin(i) * 6) * scale, (y + height * (0.12 + seededUnit(seed, i + 143) * 0.16)) * scale);
    ctx.bezierCurveTo(
      (px + Math.sin(seed * 8 + i) * 12) * scale,
      (y + height * 0.4) * scale,
      (px + Math.sin(seed * 13 + i) * 10) * scale,
      (y + height * 0.72) * scale,
      (px + Math.sin(seed * 19 + i) * 8) * scale,
      (y + height * (0.88 + seededUnit(seed, i + 144) * 0.1)) * scale,
    );
    ctx.stroke();
  }

  const streaks = live ? Math.max(4, Math.round(width / 50)) : Math.max(12, Math.round(width / 20));
  for (let i = 0; i < streaks; i += 1) {
    const t = (i + 0.5) / streaks;
    const px = x + width * t + Math.sin(seed * 17 + i) * 8;
    const stripeSeed = seed + i * 0.23;
    ctx.globalAlpha = smear.opacity * (live ? 0.07 : 0.14);
    ctx.strokeStyle = i % 3 === 0 ? mixColor(smear.color, "white", 0.34, 0.56) : mixColor(smear.color, "black", 0.18, 0.34);
    ctx.lineWidth = Math.max(3, width * scale * 0.011);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(px * scale, (y + topWave * (0.5 + Math.sin(i) * 0.18)) * scale);
    ctx.bezierCurveTo(
      (px + Math.sin(stripeSeed * 5) * 8) * scale,
      (y + height * 0.32) * scale,
      (px + Math.sin(stripeSeed * 9) * 12) * scale,
      (y + height * 0.68) * scale,
      (px + Math.sin(stripeSeed * 12) * 7) * scale,
      (y + height * 0.94) * scale,
    );
    ctx.stroke();
  }

  const scratches = live ? 0 : Math.max(18, Math.round(width / 10));
  for (let i = 0; i < scratches; i += 1) {
    const px = x + width * seededUnit(seed, i + 820);
    ctx.globalAlpha = (0.06 + seededUnit(seed, i + 821) * 0.1) * smear.opacity;
    ctx.strokeStyle = seededUnit(seed, i + 822) > 0.45 ? "rgba(255,255,255,0.68)" : mixColor(smear.color, "black", 0.24, 0.28);
    ctx.lineWidth = Math.max(0.8, (0.7 + seededUnit(seed, i + 823) * 1.8) * scale);
    ctx.beginPath();
    ctx.moveTo((px + Math.sin(seed * 14 + i) * 3) * scale, (y + height * 0.22) * scale);
    ctx.lineTo((px + Math.sin(seed * 22 + i) * 7) * scale, (y + height * (0.72 + seededUnit(seed, i + 824) * 0.24)) * scale);
    ctx.stroke();
  }

  const speckles = live ? 0 : Math.max(140, Math.round((width * height) / 290));
  for (let i = 0; i < speckles; i += 1) {
    const frac = seededUnit(seed, i + 230);
    const frac2 = seededUnit(seed, i + 431);
    ctx.globalAlpha = smear.opacity * (0.022 + seededUnit(seed, i + 612) * 0.06);
    ctx.fillStyle = seededUnit(seed, i + 701) > 0.58 ? "rgba(255,255,255,0.5)" : mixColor(smear.color, "black", 0.16, 0.36);
    ctx.beginPath();
    ctx.arc((x + frac * width) * scale, (y + frac2 * height) * scale, Math.max(0.45, (0.45 + seededUnit(seed, i + 512) * 1.1) * scale), 0, Math.PI * 2);
    ctx.fill();
  }

  const endFade = ctx.createLinearGradient(0, (y + height * 0.62) * scale, 0, (y + height) * scale);
  endFade.addColorStop(0, "rgba(255,255,255,0)");
  endFade.addColorStop(0.7, `rgba(255,255,255,${live ? 0.08 : 0.13})`);
  endFade.addColorStop(1, `rgba(255,255,255,${live ? 0.14 : 0.24})`);
  ctx.globalAlpha = 1;
  ctx.fillStyle = endFade;
  ctx.fillRect((x - width * 0.08) * scale, (y + height * 0.58) * scale, width * 1.16 * scale, height * 0.48 * scale);

  const bottomDryGaps = live ? Math.max(3, Math.round(width / 55)) : Math.max(10, Math.round(width / 18));
  for (let i = 0; i < bottomDryGaps; i += 1) {
    const px = x + width * seededUnit(seed, i + 1040);
    ctx.globalAlpha = (0.08 + seededUnit(seed, i + 1041) * 0.12) * (live ? 0.55 : 1);
    ctx.strokeStyle = "rgba(255,255,255,0.78)";
    ctx.lineWidth = Math.max(2, (2 + seededUnit(seed, i + 1042) * 5) * scale);
    ctx.beginPath();
    ctx.moveTo(px * scale, (y + height * 0.7) * scale);
    ctx.lineTo((px + Math.sin(seed * 17 + i) * 5) * scale, (y + height * 0.98) * scale);
    ctx.stroke();
  }

  ctx.globalAlpha = smear.opacity * (live ? 0.06 : 0.13);
  ctx.strokeStyle = mixColor(smear.color, "black", 0.16, 0.34);
  ctx.lineWidth = Math.max(5, width * scale * 0.045);
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo((x + width * 0.08) * scale, (y + height - bottomWave * 0.32) * scale);
  ctx.bezierCurveTo(
    (x + width * 0.28) * scale,
    (y + height + bottomWave * 0.04) * scale,
    (x + width * 0.72) * scale,
    (y + height + bottomWave * 0.02) * scale,
    (x + width * 0.92) * scale,
    (y + height - bottomWave * 0.3) * scale,
  );
  ctx.stroke();

  ctx.globalAlpha = smear.opacity * (live ? 0.08 : 0.12);
  ctx.strokeStyle = "rgba(255,255,255,0.42)";
  ctx.lineWidth = Math.max(5, width * scale * 0.08);
  ctx.beginPath();
  ctx.moveTo((x + width * 0.1) * scale, (y + height * 0.16) * scale);
  ctx.quadraticCurveTo((x + width * 0.42) * scale, (y + height * 0.04) * scale, (x + width * 0.82) * scale, (y + height * 0.15) * scale);
  ctx.stroke();
  ctx.restore();

  strokePaintSourceRidge(ctx, smear.bounds, smear.color, smear.opacity * (live ? 0.72 : 0.92), topWave, scale);
}

function traceContinuousPaintMass(ctx: CanvasRenderingContext2D, smear: SmearTrail, scale = 1) {
  const [start, control, end] = smear.points;
  const samples = 18;
  const left: Point[] = [];
  const right: Point[] = [];

  for (let i = 0; i <= samples; i += 1) {
    const t = i / samples;
    const point = quadraticPoint(start, control, end, t);
    const dx = 2 * (1 - t) * (control.x - start.x) + 2 * t * (end.x - control.x);
    const dy = 2 * (1 - t) * (control.y - start.y) + 2 * t * (end.y - control.y);
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const edgeNoise = Math.sin((t * 5.7 + smear.textureSeed * 8) * Math.PI) * smear.width * 0.045;
    const width = smearWidthAt(smear, t) + edgeNoise;
    left.push({ x: point.x + nx * width * 0.5, y: point.y + ny * width * 0.5 });
    right.push({ x: point.x - nx * width * 0.5, y: point.y - ny * width * 0.5 });
  }

  const bottomSag = Math.max(4, smear.width * (0.16 + smear.textureSeed * 0.08));
  const rightEnd = right[right.length - 1];
  ctx.beginPath();
  left.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x * scale, point.y * scale);
    else ctx.lineTo(point.x * scale, point.y * scale);
  });
  ctx.quadraticCurveTo(
    (end.x + Math.sin(smear.textureSeed * 19) * smear.width * 0.18) * scale,
    (end.y + bottomSag) * scale,
    rightEnd.x * scale,
    rightEnd.y * scale,
  );
  [...right].reverse().forEach((point) => ctx.lineTo(point.x * scale, point.y * scale));
  ctx.quadraticCurveTo(start.x * scale, (start.y - smear.width * 0.14) * scale, left[0].x * scale, left[0].y * scale);
  ctx.closePath();
}

function drawRaisedPaintGroup(ctx: CanvasRenderingContext2D, group: PaintMark[], scale = 1) {
  const points = [...group].sort((a, b) => a.x - b.x || a.y - b.y);
  const color = points[0].color;
  const avgSize = points.reduce((sum, mark) => sum + mark.size, 0) / points.length;
  const avgOpacity = points.reduce((sum, mark) => sum + mark.opacity, 0) / points.length;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.globalAlpha = avgOpacity;
  ctx.shadowColor = "rgba(22, 18, 14, 0.22)";
  ctx.shadowBlur = 8 * scale;
  ctx.shadowOffsetX = 2 * scale;
  ctx.shadowOffsetY = 5 * scale;
  ctx.strokeStyle = color;
  ctx.lineWidth = avgSize * scale * 1.08;
  ctx.beginPath();
  points.forEach((point, index) => {
    if (index === 0) ctx.moveTo(point.x * scale, point.y * scale);
    else {
      const previous = points[index - 1];
      const midX = ((previous.x + point.x) / 2) * scale;
      const midY = ((previous.y + point.y) / 2) * scale;
      ctx.quadraticCurveTo(previous.x * scale, previous.y * scale, midX, midY);
    }
  });
  const last = points[points.length - 1];
  ctx.lineTo(last.x * scale, last.y * scale);
  ctx.stroke();
  ctx.shadowColor = "transparent";

  const fill = ctx.createLinearGradient(0, (last.y - avgSize) * scale, 0, (last.y + avgSize) * scale);
  fill.addColorStop(0, mixColor(color, "white", 0.22, 0.96));
  fill.addColorStop(0.42, hexToRgba(color, 0.98));
  fill.addColorStop(1, mixColor(color, "black", 0.16, 0.94));
  ctx.strokeStyle = fill;
  ctx.lineWidth = avgSize * scale * 0.86;
  ctx.beginPath();
  points.forEach((point, index) => {
    const y = point.y - avgSize * 0.03;
    if (index === 0) ctx.moveTo(point.x * scale, y * scale);
    else {
      const previous = points[index - 1];
      const midX = ((previous.x + point.x) / 2) * scale;
      const midY = ((previous.y + y) / 2) * scale;
      ctx.quadraticCurveTo(previous.x * scale, (previous.y - avgSize * 0.03) * scale, midX, midY);
    }
  });
  ctx.lineTo(last.x * scale, (last.y - avgSize * 0.03) * scale);
  ctx.stroke();

  ctx.globalAlpha = avgOpacity * 0.34;
  ctx.strokeStyle = "rgba(255,255,255,0.72)";
  ctx.lineWidth = Math.max(3, avgSize * scale * 0.16);
  ctx.beginPath();
  points.slice(2, -2).forEach((point, index) => {
    const y = point.y - avgSize * 0.32;
    if (index === 0) ctx.moveTo(point.x * scale, y * scale);
    else ctx.lineTo(point.x * scale, y * scale);
  });
  ctx.stroke();
  ctx.restore();
}

function drawPaintMarks(ctx: CanvasRenderingContext2D, marks: PaintMark[], scale = 1) {
  const visibleMarks = marks.filter((mark) => !mark.smeared);
  const groupedIds = new Set<string>();
  groupPaintMasses(visibleMarks)
    .filter((group) => group.length > 2 && group.every((mark) => mark.type === "strokeStamp"))
    .forEach((group) => {
      group.forEach((mark) => groupedIds.add(mark.id));
      drawRaisedPaintGroup(ctx, group, scale);
    });

  visibleMarks.forEach((mark) => {
    if (!groupedIds.has(mark.id)) drawMark(ctx, mark, scale);
  });
}

function createSqueegeeBands(marks: PaintMark[], dragVector: Point, travel: number): SmearTrail[] {
  if (!marks.length) return [];
  const downward = Math.abs(dragVector.y) >= Math.abs(dragVector.x);
  const direction = downward ? Math.sign(dragVector.y || 1) : 1;
  const pressure = clamp(travel / 520, 0.28, 1);
  const groups = groupPaintMasses(marks);

  const smears = groups
    .filter((group) => group.length > 0)
    .sort((a, b) => {
      const ay = a.reduce((sum, mark) => sum + mark.y, 0) / a.length;
      const by = b.reduce((sum, mark) => sum + mark.y, 0) / b.length;
      return ay - by;
    })
    .map((group, index) => {
      const totalVolume = group.reduce(
        (sum, mark) => sum + mark.size * mark.size * mark.opacity * (mark.type === "blob" ? 1.45 : 0.9),
        0,
      );
      const avgX = group.reduce((sum, mark) => sum + mark.x * mark.size, 0) / group.reduce((sum, mark) => sum + mark.size, 0);
      const avgY = group.reduce((sum, mark) => sum + mark.y * mark.size, 0) / group.reduce((sum, mark) => sum + mark.size, 0);
      const maxSize = Math.max(...group.map((mark) => mark.size));
      const volumeRoot = Math.sqrt(totalVolume);
      const volumeRatio = clamp(volumeRoot / 92, 0.12, 1);
      const minX = Math.min(...group.map((mark) => mark.x - mark.size * 0.62));
      const maxX = Math.max(...group.map((mark) => mark.x + mark.size * 0.62));
      const minY = Math.min(...group.map((mark) => mark.y - mark.size * 0.44));
      const sourceWidth = Math.max(maxX - minX, maxSize);
      const seed = (avgX * 0.013 + avgY * 0.017 + group[0].textureIndex * 0.19 + index * 0.037) % 1;
      const runVariation = 0.72 + ((Math.sin(seed * 37) + 1) / 2) * 0.42;
      const runLength = clamp(
        (volumeRoot * 4.9 + travel * (0.28 + pressure * 0.48)) * runVariation,
        maxSize * 2.2,
        travel * 1.18,
      );
      const isPaintFilm = group.length > 1 || sourceWidth > maxSize * 1.75 || totalVolume > 1500;
      const baseWidth = isPaintFilm ? sourceWidth * (1.12 + pressure * 0.22) + maxSize * 0.5 : maxSize * (1.34 + pressure * 0.28);
      const width = clamp(baseWidth, isPaintFilm ? 72 : 24, isPaintFilm ? 360 : 72);
      const startWidth = clamp(width * (1.25 + pressure * 0.36 + volumeRatio * 0.22), isPaintFilm ? 54 : 28, isPaintFilm ? 320 : 94);
      const endWidth = clamp(startWidth * (0.2 + volumeRatio * 0.26), 8, startWidth * 0.52);
      const sheetHeight = clamp(runLength * 0.9, maxSize * 3.8, travel * 1.12);
      const bottomDrift = Math.sin(seed * Math.PI * 2) * Math.max(5, width * 0.18);
      const start: Point = {
        x: avgX + Math.sin(seed * 23) * width * 0.03,
        y: avgY - maxSize * (0.2 + pressure * 0.08),
      };
      const end: Point = {
        x: start.x + bottomDrift,
        y: clamp(avgY + runLength * direction + Math.sin(seed * 17) * (maxSize * 0.56 + width * 0.14), 40, 760),
      };
      const control: Point = {
        x: start.x + Math.sin(seed * 13) * width * 0.08,
        y: start.y + (end.y - start.y) * (0.44 + Math.sin(seed * 7) * 0.04),
      };

      const smear: SmearTrail = {
        id: crypto.randomUUID(),
        sourceMarkId: group[0].id,
        color: group[0].color,
        mode: isPaintFilm ? "sheet" : "ribbon",
        bounds: isPaintFilm
          ? {
              x: minX - maxSize * (0.34 + pressure * 0.2),
              y: minY - maxSize * 0.04,
              width: sourceWidth + maxSize * (0.68 + pressure * 0.4),
              height: sheetHeight,
            }
          : undefined,
        waveTop: isPaintFilm,
        points: [start, control, end],
        width,
        startWidth,
        endWidth,
        opacity: clamp(0.84 + volumeRatio * 0.14, 0.86, 0.98),
        textureSeed: seed,
      };
      return smear;
    });

  return smears.sort((a, b) => {
    const aSheet = a.mode === "sheet" ? 1 : 0;
    const bSheet = b.mode === "sheet" ? 1 : 0;
    if (aSheet !== bSheet) return aSheet - bSheet;
    return a.points[0].y - b.points[0].y;
  });
}

function groupPaintMasses(marks: PaintMark[]) {
  const remaining = [...marks].sort((a, b) => a.y - b.y || a.x - b.x);
  const groups: PaintMark[][] = [];

  while (remaining.length) {
    const seed = remaining.shift()!;
    const group = [seed];
    let changed = true;
    while (changed) {
      changed = false;
      for (let index = remaining.length - 1; index >= 0; index -= 1) {
        const candidate = remaining[index];
        const connected = group.some((mark) => {
          if (mark.color !== candidate.color) return false;
          const gap = distance(mark, candidate);
          const reach = Math.max(44, (mark.size + candidate.size) * (mark.type === "strokeStamp" || candidate.type === "strokeStamp" ? 1.55 : 1.15));
          return gap <= reach && Math.abs(mark.y - candidate.y) <= Math.max(54, (mark.size + candidate.size) * 1.25);
        });
        if (connected) {
          group.push(candidate);
          remaining.splice(index, 1);
          changed = true;
        }
      }
    }
    groups.push(group);
  }

  return groups;
}

function drawSignature(ctx: CanvasRenderingContext2D, signature?: Signature, scale = 1) {
  if (!signature?.text) return;
  ctx.save();
  ctx.translate(signature.x * scale, signature.y * scale);
  ctx.rotate(signature.rotation);
  ctx.globalAlpha = signature.opacity;
  ctx.fillStyle = signature.color;
  ctx.font = `${signature.size * scale}px "Brush Script MT", "Segoe Script", cursive`;
  ctx.fillText(signature.text, 0, 0);
  ctx.restore();
}

function createGuideDots(): GuideDot[] {
  return [
    { x: 292, y: 272, color: "#ffd21f", size: 58 },
    { x: 330, y: 286, color: "#ffd21f", size: 50 },
    { x: 372, y: 290, color: "#ffd21f", size: 46 },
    { x: 414, y: 260, color: "#ffd21f", size: 44 },
    { x: 478, y: 223, color: "#ffd21f", size: 35 },
  ];
}

const guideDots = createGuideDots();

function drawGuideDots(ctx: CanvasRenderingContext2D, dots: GuideDot[], scale = 1) {
  ctx.save();
  cakeGuideStrokes.forEach((stroke) => {
    ctx.beginPath();
    stroke.points.forEach((point, index) => {
      if (index === 0) ctx.moveTo(point.x * scale, point.y * scale);
      else ctx.lineTo(point.x * scale, point.y * scale);
    });
    ctx.strokeStyle = hexToRgba(stroke.color, 0.22);
    ctx.lineWidth = stroke.size * scale;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.stroke();
  });
  dots.forEach((dot) => {
    ctx.beginPath();
    ctx.arc(dot.x * scale, dot.y * scale, (dot.size * scale) / 2, 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(dot.color, 0.08);
    ctx.fill();
    ctx.lineWidth = Math.max(1, 1.6 * scale);
    ctx.setLineDash([3 * scale, 5 * scale]);
    ctx.strokeStyle = hexToRgba(dot.color, 0.42);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.beginPath();
    ctx.arc(dot.x * scale, dot.y * scale, Math.max(1.5, 2.2 * scale), 0, Math.PI * 2);
    ctx.fillStyle = hexToRgba(dot.color, 0.48);
    ctx.fill();
  });
  ctx.restore();
}

function nearestGuidePoint(point: Point) {
  const nearest = guideDots.reduce(
    (best, dot) => {
      const gap = distance(point, dot);
      return gap < best.gap ? { dot, gap } : best;
    },
    { dot: guideDots[0], gap: Number.POSITIVE_INFINITY },
  );
  return nearest.gap <= 34 ? nearest.dot : undefined;
}

function clipToCakeBody(ctx: CanvasRenderingContext2D, scale = 1) {
  ctx.beginPath();
  ctx.moveTo(cakeShape.topLeft * scale, cakeShape.topY * scale);
  ctx.lineTo(cakeShape.topRight * scale, cakeShape.topY * scale);
  ctx.lineTo(cakeShape.bottomRight * scale, cakeShape.bottomY * scale);
  ctx.lineTo(cakeShape.bottomLeft * scale, cakeShape.bottomY * scale);
  ctx.closePath();
  ctx.clip();
}

function drawArtwork(ctx: CanvasRenderingContext2D, project: PaintProject, scale = 1, wiper?: Point, guide?: GuideDot[], clipCake = false) {
  ctx.clearRect(0, 0, project.width * scale, project.height * scale);
  ctx.fillStyle = project.background;
  ctx.fillRect(0, 0, project.width * scale, project.height * scale);
  if (guide) drawGuideDots(ctx, guide, scale);
  if (clipCake) {
    ctx.save();
    clipToCakeBody(ctx, scale);
  }
  project.smears.forEach((smear) => drawSmear(ctx, smear, scale));
  drawPaintMarks(ctx, project.marks, scale);
  if (clipCake) ctx.restore();
  drawSignature(ctx, project.signature, scale);

  if (wiper) {
    drawWiperOverlay(ctx, wiper, scale);
  }
}

function drawWiperOverlay(ctx: CanvasRenderingContext2D, wiper: Point, scale = 1, smears: SmearTrail[] = []) {
  ctx.save();
  ctx.translate(wiper.x * scale, wiper.y * scale);
  ctx.fillStyle = "rgba(255,255,255,0.82)";
  ctx.strokeStyle = "rgba(17,24,39,0.32)";
  ctx.lineWidth = 1.5 * scale;
  ctx.shadowColor = "rgba(17,24,39,0.18)";
  ctx.shadowBlur = 14 * scale;
  ctx.fillRect((-WIPER_WIDTH * scale) / 2, (-WIPER_HEIGHT * scale) / 2, WIPER_WIDTH * scale, WIPER_HEIGHT * scale);
  ctx.strokeRect((-WIPER_WIDTH * scale) / 2, (-WIPER_HEIGHT * scale) / 2, WIPER_WIDTH * scale, WIPER_HEIGHT * scale);
  if (smears.length) {
    const byColor = new Map<string, number>();
    smears.forEach((smear) => byColor.set(smear.color, (byColor.get(smear.color) ?? 0) + (smear.startWidth ?? smear.width)));
    const colors = Array.from(byColor.entries()).sort((a, b) => b[1] - a[1]).slice(0, 5);
    let offset = (-WIPER_WIDTH * scale) / 2 + 18 * scale;
    colors.forEach(([paintColor, volume], index) => {
      const segment = clamp(volume * scale * 0.85, 34 * scale, 150 * scale);
      const grad = ctx.createLinearGradient(offset, (WIPER_HEIGHT * scale) / 2 - 12 * scale, offset, (WIPER_HEIGHT * scale) / 2 + 10 * scale);
      grad.addColorStop(0, hexToRgba(paintColor, 0.9));
      grad.addColorStop(1, mixColor(paintColor, "black", 0.12, 0.72));
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect?.(offset, (WIPER_HEIGHT * scale) / 2 - 10 * scale, segment, 16 * scale, 8 * scale);
      if (!ctx.roundRect) {
        ctx.rect(offset, (WIPER_HEIGHT * scale) / 2 - 10 * scale, segment, 16 * scale);
      }
      ctx.fill();
      offset += segment * (0.76 + index * 0.02);
    });
  }
  ctx.restore();
}

function createReferenceDotSet() {
  const yellow = "#ffd21f";
  const curve = [
    { x: 302, y: 274 },
    { x: 330, y: 286 },
    { x: 358, y: 292 },
    { x: 386, y: 283 },
    { x: 414, y: 260 },
    { x: 442, y: 235 },
    { x: 470, y: 228 },
  ];
  const marks: PaintMark[] = [
    createBlobMark({ x: 292, y: 272, color: yellow, size: 58, type: "strokeStamp" }),
    createBlobMark({ x: 314, y: 281, color: yellow, size: 50, type: "strokeStamp" }),
  ];

  curve.slice(1).forEach((point, index) => {
    const from = curve[index];
    const length = distance(from, point);
    const steps = Math.max(2, Math.ceil(length / 12));
    for (let step = 1; step <= steps; step += 1) {
      const t = step / steps;
      const ease = t * t * (3 - 2 * t);
      marks.push(
        createBlobMark({
          x: from.x + (point.x - from.x) * ease,
          y: from.y + (point.y - from.y) * ease,
          color: yellow,
          size: 42 + Math.sin((index + t) * Math.PI) * 7,
          type: "strokeStamp",
        }),
      );
    }
  });

  marks.push(createBlobMark({ x: 478, y: 223, color: yellow, size: 35, type: "strokeStamp" }));
  return marks;
}

function sampleWiperPath(start: Point, end: Point, spacing = 14) {
  const travel = Math.max(distance(start, end), 1);
  const steps = Math.max(2, Math.ceil(travel / spacing));
  return Array.from({ length: steps + 1 }, (_, index) => {
    const t = index / steps;
    return {
      x: start.x + (end.x - start.x) * t,
      y: start.y + (end.y - start.y) * t,
    };
  });
}

export default function PaintEditor() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const baseCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const undoStack = useRef<EditorAction[]>([]);
  const redoStack = useRef<EditorAction[]>([]);
  const lastPoint = useRef<Point | null>(null);
  const dragMarks = useRef<PaintMark[]>([]);
  const wiperStart = useRef<Point | null>(null);
  const wiperAffected = useRef<Set<string>>(new Set());
  const wiperTouchedMarks = useRef<PaintMark[]>([]);
  const wiperLiveSmears = useRef<SmearTrail[]>([]);
  const wiperCurrentPoint = useRef<Point | undefined>();
  const wiperLastPhysicsPoint = useRef<Point | undefined>();
  const wiperLastPhysicsAt = useRef(0);
  const animationFrame = useRef<number | undefined>();
  const signatureBefore = useRef<Signature | undefined>();
  const projectRef = useRef<PaintProject | undefined>();
  const [project, setProject] = useState(createProject);
  const [tool, setTool] = useState<ToolType>("blob");
  const [color, setColor] = useState("#ff6b35");
  const [brushSize, setBrushSize] = useState(DEFAULT_BRUSH_SIZE);
  const [canvasSize, setCanvasSize] = useState(640);
  const [wiper, setWiper] = useState<Point | undefined>();
  const [isExportOpen, setIsExportOpen] = useState(false);
  const [maskType, setMaskType] = useState<MaskType>("none");
  const [exportSize, setExportSize] = useState("1080x1350");
  const [historyTick, setHistoryTick] = useState(0);
  const [showGuide, setShowGuide] = useState(true);

  const scale = canvasSize / project.width;
  const atLimit = project.marks.length >= MAX_MARKS || project.smears.length >= MAX_SMEARS;

  useEffect(() => {
    projectRef.current = project;
  }, [project]);

  const commitAction = useCallback((action: EditorAction) => {
    setProject((current) => applyAction(current, action));
    undoStack.current.push(action);
    redoStack.current = [];
    setHistoryTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    function resize() {
      if (!wrapRef.current) return;
      const available = wrapRef.current.getBoundingClientRect();
      setCanvasSize(Math.floor(Math.max(320, Math.min(available.width - 64, available.height - 64, 860))));
    }
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = dpr();
    canvas.width = canvasSize * ratio;
    canvas.height = canvasSize * ratio;
    canvas.style.width = `${canvasSize}px`;
    canvas.style.height = `${canvasSize}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    renderBaseCanvas();
    drawLiveCanvas(wiper);
  }, [canvasSize, project, scale, wiper, showGuide]);

  function renderBaseCanvas() {
    if (!baseCanvasRef.current) baseCanvasRef.current = document.createElement("canvas");
    const baseCanvas = baseCanvasRef.current;
    baseCanvas.width = canvasSize;
    baseCanvas.height = canvasSize;
    const baseCtx = baseCanvas.getContext("2d");
    if (!baseCtx) return;
    baseCtx.setTransform(1, 0, 0, 1, 0, 0);
    drawArtwork(baseCtx, projectRef.current ?? project, scale, undefined, showGuide ? guideDots : undefined);
  }

  function drawLiveCanvas(nextWiper?: Point) {
    const canvas = canvasRef.current;
    const baseCanvas = baseCanvasRef.current;
    if (!canvas || !baseCanvas) return;
    const ratio = dpr();
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, canvasSize, canvasSize);
    ctx.drawImage(baseCanvas, 0, 0);
    wiperLiveSmears.current.forEach((smear) => drawLiveSmear(ctx, smear, scale));
    if (nextWiper) drawWiperOverlay(ctx, nextWiper, scale, wiperLiveSmears.current);
  }

  function requestLiveDraw(nextWiper?: Point) {
    wiperCurrentPoint.current = nextWiper;
    if (animationFrame.current) return;
    animationFrame.current = window.requestAnimationFrame(() => {
      animationFrame.current = undefined;
      drawLiveCanvas(wiperCurrentPoint.current);
    });
  }

  function canvasPoint(event: React.PointerEvent<HTMLCanvasElement>): Point {
    const rect = event.currentTarget.getBoundingClientRect();
    return {
      x: clamp((event.clientX - rect.left) / scale, 0, project.width),
      y: clamp((event.clientY - rect.top) / scale, 0, project.height),
    };
  }

  function handlePointerDown(event: React.PointerEvent<HTMLCanvasElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const rawPoint = canvasPoint(event);
    const snappedPoint = showGuide ? nearestGuidePoint(rawPoint) : undefined;
    const point = snappedPoint ?? rawPoint;
    if (tool === "blob") {
      commitAction({
        type: "ADD_MARKS",
        marks: [createBlobMark({ ...point, color: snappedPoint?.color ?? color, size: snappedPoint?.size ?? brushSize })],
      });
    }
    if (tool === "stroke") {
      lastPoint.current = point;
      dragMarks.current = [createBlobMark({ ...point, color, size: brushSize, type: "strokeStamp" })];
    }
    if (tool === "wiper") {
      wiperStart.current = point;
      wiperAffected.current = new Set();
      wiperTouchedMarks.current = [];
      wiperLiveSmears.current = [];
      wiperCurrentPoint.current = point;
      wiperLastPhysicsPoint.current = point;
      wiperLastPhysicsAt.current = 0;
      renderBaseCanvas();
      setWiper(point);
    }
    if (tool === "signature" && project.signature) {
      signatureBefore.current = project.signature;
      setProject((current) => ({ ...current, signature: { ...current.signature!, x: point.x, y: point.y } }));
    }
  }

  function handlePointerMove(event: React.PointerEvent<HTMLCanvasElement>) {
    const point = canvasPoint(event);
    if (tool === "stroke" && lastPoint.current) {
      const marks = createStrokeSegment(lastPoint.current, point, color, brushSize);
      dragMarks.current.push(...marks);
      lastPoint.current = point;
      setProject((current) => ({ ...current, marks: [...current.marks, ...marks] }));
    }
    if (tool === "wiper" && wiperStart.current) {
      const currentProject = projectRef.current ?? project;
      const start = wiperStart.current;
      const dragVector = { x: point.x - start.x, y: point.y - start.y };
      const travel = Math.max(distance(start, point), brushSize);
      const now = performance.now();
      const lastPhysicsPoint = wiperLastPhysicsPoint.current;
      const movedEnough = !lastPhysicsPoint || distance(lastPhysicsPoint, point) >= 26;
      const waitedEnough = now - wiperLastPhysicsAt.current >= 70;
      if (movedEnough || waitedEnough) {
        wiperLastPhysicsPoint.current = point;
        wiperLastPhysicsAt.current = now;
        const sweep = sampleWiperPath(lastPhysicsPoint ?? start, point, 34);
        const affected = currentProject.marks.filter(
          (mark) =>
            !mark.smeared &&
            !wiperAffected.current.has(mark.id) &&
            sweep.some((center) => markUnderWiper(mark, center)),
        );
        if (affected.length) {
          affected.forEach((mark) => wiperAffected.current.add(mark.id));
          wiperTouchedMarks.current = [...wiperTouchedMarks.current, ...affected];
          wiperLiveSmears.current = createSqueegeeBands(wiperTouchedMarks.current, dragVector, travel);
        }
      }
      requestLiveDraw(point);
    }
    if (tool === "signature" && signatureBefore.current) {
      setProject((current) => (current.signature ? { ...current, signature: { ...current.signature, x: point.x, y: point.y } } : current));
    }
  }

  function handlePointerUp(event: React.PointerEvent<HTMLCanvasElement>) {
    const point = canvasPoint(event);
    if (tool === "stroke" && dragMarks.current.length) {
      const marks = dragMarks.current;
      dragMarks.current = [];
      lastPoint.current = null;
      setProject((current) => ({ ...current, marks: current.marks.filter((mark) => !marks.some((stamp) => stamp.id === mark.id)) }));
      commitAction({ type: "ADD_MARKS", marks });
    }
    if (tool === "wiper" && wiperStart.current) {
      const currentProject = projectRef.current ?? project;
      const start = wiperStart.current;
      const dragVector = { x: point.x - start.x, y: point.y - start.y };
      const travel = Math.max(distance(start, point), brushSize);
      const sweep = sampleWiperPath(start, point);
      const affected = currentProject.marks.filter(
        (mark) =>
          !mark.smeared &&
          !wiperAffected.current.has(mark.id) &&
          sweep.some((center) => markUnderWiper(mark, center)),
      );
      const finalTouchedMarks = [...wiperTouchedMarks.current, ...affected];
      const affectedIds = Array.from(new Set([...Array.from(wiperAffected.current), ...affected.map((mark) => mark.id)]));
      const finalBands = createSqueegeeBands(finalTouchedMarks, dragVector, travel);
      if (finalBands.length) {
        commitAction({
          type: "ADD_SMEARS",
          smears: finalBands,
          affectedMarkIds: affectedIds,
        });
      }
      wiperStart.current = null;
      wiperAffected.current = new Set();
      wiperTouchedMarks.current = [];
      wiperLiveSmears.current = [];
      wiperCurrentPoint.current = undefined;
      wiperLastPhysicsPoint.current = undefined;
      wiperLastPhysicsAt.current = 0;
      setWiper(undefined);
    }
    if (tool === "signature" && signatureBefore.current) {
      const previous = signatureBefore.current;
      const next = project.signature;
      signatureBefore.current = undefined;
      if (next) commitAction({ type: "UPDATE_SIGNATURE", previous, next });
    }
  }

  function undo() {
    const action = undoStack.current.pop();
    if (!action) return;
    setProject((current) => undoAction(current, action));
    redoStack.current.push(action);
    setHistoryTick((tick) => tick + 1);
  }

  function redo() {
    const action = redoStack.current.pop();
    if (!action) return;
    setProject((current) => applyAction(current, action));
    undoStack.current.push(action);
    setHistoryTick((tick) => tick + 1);
  }

  function clearCanvas() {
    commitAction({ type: "CLEAR_CANVAS", previousProject: project });
  }

  function presetDots() {
    const nextProject = createProject();
    nextProject.marks = createReferenceDotSet();
    setProject(nextProject);
    undoStack.current = [];
    redoStack.current = [];
    setHistoryTick((tick) => tick + 1);
    setShowGuide(false);
    setTool("wiper");
  }

  function previewSignature(next?: Signature) {
    setProject((current) => ({ ...current, signature: next }));
  }

  function commitSignature(next?: Signature) {
    commitAction({ type: "UPDATE_SIGNATURE", previous: project.signature, next });
  }

  const exportArtwork = useCallback(() => {
    const [width, height] = exportSize.split("x").map(Number);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.fillStyle = "#fbfaf7";
    ctx.fillRect(0, 0, width, height);
    const margin = Math.round(width * 0.085);
    const artSize = Math.min(width - margin * 2, height - margin * 2 - 120);
    const x = (width - artSize) / 2;
    const y = (height - artSize) / 2 - 24;
    ctx.save();
    ctx.shadowColor = "rgba(17, 24, 39, 0.17)";
    ctx.shadowBlur = 34;
    ctx.shadowOffsetY = 18;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x, y, artSize, artSize);
    ctx.restore();
    ctx.save();
    if (maskType !== "none") {
      ctx.beginPath();
      if (maskType === "circle") ctx.arc(width / 2, y + artSize / 2, artSize / 2, 0, Math.PI * 2);
      if (maskType === "oval") ctx.ellipse(width / 2, y + artSize / 2, artSize * 0.48, artSize * 0.34, 0, 0, Math.PI * 2);
      if (maskType === "square") ctx.rect(x, y, artSize, artSize);
      ctx.clip();
    }
    ctx.translate(x, y);
    drawArtwork(ctx, { ...project, maskType }, artSize / project.width, undefined, undefined, false);
    ctx.restore();
    downloadDataUrl(canvas.toDataURL("image/png"), "squeegee-art.png");
    setIsExportOpen(false);
  }, [exportSize, maskType, project]);

  const signatureValue = useMemo(() => project.signature ?? createDefaultSignature("", project.width, project.height), [project]);

  return (
    <main className="editor-app">
      <header className="editor-topbar">
        <a className="brand" href="/">
          Squeegee
        </a>
        <div className="top-actions">
          {atLimit ? <span className="limit-note">Canvas is getting heavy</span> : null}
          <button type="button" onClick={clearCanvas}>
            <RotateCcw size={18} />
            New
          </button>
          <button className="primary-action" type="button" onClick={() => setIsExportOpen(true)}>
            <Download size={18} />
            Export
          </button>
        </div>
      </header>
      <div className="editor-body">
        <EditorToolbar
          activeTool={tool}
          color={color}
          brushSize={brushSize}
          canUndo={undoStack.current.length > 0}
          canRedo={redoStack.current.length > 0}
          onToolChange={setTool}
          onColorChange={setColor}
          onBrushSizeChange={setBrushSize}
          onUndo={undo}
          onRedo={redo}
          onClear={clearCanvas}
          onExport={() => setIsExportOpen(true)}
          onPresetDots={presetDots}
          showGuide={showGuide}
          onToggleGuide={() => setShowGuide((value) => !value)}
        />
        <section className="canvas-stage" ref={wrapRef}>
          <div className="canvas-frame">
            <canvas
              ref={canvasRef}
              aria-label="Paint canvas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            />
          </div>
        </section>
        <aside className="right-panel">
          <div className="panel-block">
            <span className="panel-kicker">Reference</span>
            <video src="/reference/dots-drawing.mp4" muted loop playsInline controls />
            <video src="/reference/dots-drawing-2.mp4" muted loop playsInline controls />
          </div>
          <SignaturePanel
            signature={project.signature ?? signatureValue}
            width={project.width}
            height={project.height}
            onPreview={previewSignature}
            onCommit={commitSignature}
          />
        </aside>
      </div>
      <ExportModal
        open={isExportOpen}
        maskType={maskType}
        exportSize={exportSize}
        onMaskChange={setMaskType}
        onSizeChange={setExportSize}
        onDownload={exportArtwork}
        onClose={() => setIsExportOpen(false)}
      />
      <span className="history-ping" aria-hidden="true">
        {historyTick}
      </span>
    </main>
  );
}
