"use client";

import { geoDistance, geoInterpolate } from "d3-geo";
import { useEffect, useRef, useState } from "react";
import borderLines from "./borders.generated.json";
import landDots from "./land-dots.generated.json";

/** Extra lines shown when a pin is hovered. */
export type GlobePinDetail = { title: string; meta?: string; lines?: string[] };
export type GlobePin = {
  id: string;
  lat: number;
  lng: number;
  color: string;
  label: string;
  /** Stars mark search results; dots mark everything else. */
  shape?: "dot" | "star";
  detail?: GlobePinDetail;
};
/** A route between two places. `laser` draws it as a bright beam that shoots out from `from`. */
export type GlobeArc = { from: [number, number]; to: [number, number]; color: string; laser?: boolean };
/** A place to fly to. `zoom` is a multiple of the resting size. */
export type GlobeFocus = { lat: number; lng: number; zoom: number; label?: string | null };

type Props = {
  pins: GlobePin[];
  arcs?: GlobeArc[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** Fly to this place. Dragging hands control back to the viewer until the focus changes. */
  focus?: GlobeFocus | null;
  /** Allow dragging and pin selection. Decorative globes set this to false. */
  interactive?: boolean;
  /** Show zoom buttons and zoom with the mouse wheel. */
  controls?: boolean;
  /** Emboss the "Built on Stellar" wordmark into the surface, so it turns with the land. */
  seal?: boolean;
  /** Longitude/latitude facing the viewer on first paint. */
  initialCenter?: [number, number];
  className?: string;
};

const RAD = Math.PI / 180;
const MIN_ZOOM = 1;
const MAX_ZOOM = 7;

const DOTS = landDots as number[];
const DOT_COUNT = DOTS.length / 2;
const BORDERS = borderLines as number[][];

// Per-point trigonometry never changes, so compute it once for every globe.
const dotLng = new Float32Array(DOT_COUNT);
const dotSin = new Float32Array(DOT_COUNT);
const dotCos = new Float32Array(DOT_COUNT);
for (let i = 0; i < DOT_COUNT; i++) {
  const lat = (DOTS[i * 2 + 1] ?? 0) * RAD;
  dotLng[i] = (DOTS[i * 2] ?? 0) * RAD;
  dotSin[i] = Math.sin(lat);
  dotCos[i] = Math.cos(lat);
}
const borderData = BORDERS.map((line) => {
  const count = line.length / 2;
  const lng = new Float32Array(count);
  const sin = new Float32Array(count);
  const cos = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const lat = (line[i * 2 + 1] ?? 0) * RAD;
    lng[i] = (line[i * 2] ?? 0) * RAD;
    sin[i] = Math.sin(lat);
    cos[i] = Math.cos(lat);
  }
  return { count, lng, sin, cos };
});

type Wordmark = { count: number; lng: Float32Array; sin: Float32Array; cos: Float32Array; tone: Int8Array };

// The band of the sphere the wordmark is pressed into.
const MARK_TOP = 33;
const MARK_BOTTOM = -19;
const MARK_PX_PER_DEG = 4;
// The word faces one side of the planet and Stelink's own seal the other.
const MARK_CENTRE = 22;
const SEAL_CENTRE: [number, number] = [-152, 8];
const SEAL_RADIUS = 37;
const SEAL_PX_PER_DEG = 5;

type MarkPoint = [lng: number, lat: number, tone: number];

/**
 * Keeps only what an emboss needs from a drawing: the edges that would catch
 * light (tone 1), the edges that would fall in shadow (tone -1) and a sparse
 * fill (tone 0). `locate` turns a pixel into a longitude and latitude.
 */
function emboss(
  ink: CanvasRenderingContext2D,
  width: number,
  height: number,
  locate: (x: number, y: number) => [number, number],
  out: MarkPoint[],
) {
  const data = ink.getImageData(0, 0, width, height).data;
  const solid = (x: number, y: number) => x >= 0 && x < width && y >= 0 && y < height && (data[(y * width + x) * 4 + 3] ?? 0) > 110;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!solid(x, y)) continue;
      const left = solid(x - 1, y);
      const right = solid(x + 1, y);
      const up = solid(x, y - 1);
      const down = solid(x, y + 1);
      let tone: number;
      if (left && right && up && down) {
        if (x % 3 !== 0 || y % 3 !== 0) continue;
        tone = 0;
      } else {
        // Light comes from the upper left: edges facing it shine, the opposite ones are in shadow.
        const facing = (left ? 0 : 1) + (up ? 0 : 1) - (right ? 0 : 1) - (down ? 0 : 1);
        tone = facing >= 0 ? 1 : -1;
      }
      const [lng, lat] = locate(x, y);
      out.push([lng, lat, tone]);
    }
  }
}

function spaced(ink: CanvasRenderingContext2D, text: string, x: number, y: number, gap: number) {
  const letters = [...text];
  const total = letters.reduce((sum, letter) => sum + ink.measureText(letter).width + gap, -gap);
  let pen = x - total / 2;
  ink.textAlign = "left";
  for (const letter of letters) {
    ink.fillText(letter, pen, y);
    pen += ink.measureText(letter).width + gap;
  }
  ink.textAlign = "center";
}

/** The "Built on Stellar" lettering, laid along the equator on one side of the planet. */
function drawWord(displayFont: string, monoFont: string, out: MarkPoint[]) {
  const span = 150;
  const width = span * MARK_PX_PER_DEG;
  const height = (MARK_TOP - MARK_BOTTOM) * MARK_PX_PER_DEG;
  const strip = document.createElement("canvas");
  strip.width = width;
  strip.height = height;
  const ink = strip.getContext("2d", { willReadFrequently: true });
  if (!ink) return;
  ink.fillStyle = "#fff";
  ink.textAlign = "center";
  ink.textBaseline = "alphabetic";
  const wordWidth = 128 * MARK_PX_PER_DEG;
  ink.font = `800 100px ${displayFont}`;
  const size = (100 * wordWidth) / Math.max(1, ink.measureText("STELLAR").width);
  const x = width / 2;
  const baseline = height * 0.74;
  ink.font = `800 ${size}px ${displayFont}`;
  ink.fillText("STELLAR", x, baseline);
  ink.font = `600 ${size * 0.15}px ${monoFont}`;
  spaced(ink, "BUILT ON", x, baseline - size * 0.84, size * 0.11);
  spaced(ink, "TESTNET  ·  USDC", x, baseline + size * 0.27, size * 0.07);
  emboss(ink, width, height, (px, py) => [MARK_CENTRE - span / 2 + px / MARK_PX_PER_DEG, MARK_TOP - py / MARK_PX_PER_DEG], out);
}

/**
 * Stelink's own round seal for the far side: two rings, lettering around the
 * rim and the wordmark in the middle. It is drawn flat and then wrapped onto
 * the sphere around its centre, so it stays round from every angle.
 */
function drawSeal(displayFont: string, monoFont: string, out: MarkPoint[]) {
  const size = Math.round(SEAL_RADIUS * 2 * SEAL_PX_PER_DEG) + 8;
  const sheet = document.createElement("canvas");
  sheet.width = size;
  sheet.height = size;
  const ink = sheet.getContext("2d", { willReadFrequently: true });
  if (!ink) return;
  const mid = size / 2;
  const unit = SEAL_PX_PER_DEG;
  ink.fillStyle = "#fff";
  ink.strokeStyle = "#fff";
  ink.textAlign = "center";
  ink.textBaseline = "middle";

  for (const [radius, weight] of [
    [SEAL_RADIUS, 1.1],
    [SEAL_RADIUS - 2.4, 0.5],
    [SEAL_RADIUS - 11.5, 0.5],
    [SEAL_RADIUS - 13.2, 0.9],
  ] as [number, number][]) {
    ink.lineWidth = weight * unit;
    ink.beginPath();
    ink.arc(mid, mid, radius * unit, 0, Math.PI * 2);
    ink.stroke();
  }

  // Lettering around the rim, reading clockwise from the top.
  const rim = "BUILT ON STELLAR  ✦  TESTNET  ✦  USDC SETTLEMENT  ✦  ";
  const rimRadius = (SEAL_RADIUS - 7) * unit;
  ink.font = `700 ${5.4 * unit}px ${monoFont}`;
  const letters = [...rim];
  for (let i = 0; i < letters.length; i++) {
    const angle = (i / letters.length) * Math.PI * 2;
    ink.save();
    ink.translate(mid + Math.sin(angle) * rimRadius, mid - Math.cos(angle) * rimRadius);
    ink.rotate(angle);
    ink.fillText(letters[i] ?? "", 0, 0);
    ink.restore();
  }

  // The middle: Stelink's wordmark with a short line above and below.
  ink.font = `800 100px ${displayFont}`;
  const wordSize = (100 * (SEAL_RADIUS - 15) * 1.62 * unit) / Math.max(1, ink.measureText("stelink.").width);
  ink.font = `800 ${wordSize}px ${displayFont}`;
  ink.fillText("stelink.", mid, mid + wordSize * 0.02);
  ink.font = `600 ${wordSize * 0.2}px ${monoFont}`;
  spaced(ink, "FIND WORK", mid, mid - wordSize * 0.78, wordSize * 0.09);
  spaced(ink, "GET PAID", mid, mid + wordSize * 0.8, wordSize * 0.09);

  const [lng0, lat0] = SEAL_CENTRE;
  const sin0 = Math.sin(lat0 * RAD);
  const cos0 = Math.cos(lat0 * RAD);
  emboss(
    ink,
    size,
    size,
    (px, py) => {
      const dx = px - mid;
      const dy = mid - py;
      const distance = (Math.hypot(dx, dy) / unit) * RAD;
      const bearing = Math.atan2(dx, dy);
      const sinLat = sin0 * Math.cos(distance) + cos0 * Math.sin(distance) * Math.cos(bearing);
      const lat = Math.asin(clamp(sinLat, -1, 1));
      const lng = lng0 * RAD + Math.atan2(Math.sin(bearing) * Math.sin(distance) * cos0, Math.cos(distance) - sin0 * sinLat);
      return [lng / RAD, lat / RAD];
    },
    out,
  );
}

/** Rasterises both marks once and stores them as points on the sphere, so they rotate and zoom with the land. */
function buildWordmark(displayFont: string, monoFont: string): Wordmark | null {
  const points: MarkPoint[] = [];
  drawWord(displayFont, monoFont, points);
  drawSeal(displayFont, monoFont, points);
  const count = points.length;
  if (count === 0) return null;
  const mark: Wordmark = {
    count,
    lng: new Float32Array(count),
    sin: new Float32Array(count),
    cos: new Float32Array(count),
    tone: new Int8Array(count),
  };
  for (let i = 0; i < count; i++) {
    const point = points[i];
    if (!point) continue;
    mark.lng[i] = point[0] * RAD;
    mark.sin[i] = Math.sin(point[1] * RAD);
    mark.cos[i] = Math.cos(point[1] * RAD);
    mark.tone[i] = point[2];
  }
  return mark;
}

type Projected = { x: number; y: number; z: number };

function project(lng: number, lat: number, cLng: number, cLat: number, out: Projected) {
  const lambda = (lng - cLng) * RAD;
  const phi = lat * RAD;
  const phi0 = cLat * RAD;
  const cosPhi = Math.cos(phi);
  out.x = cosPhi * Math.sin(lambda);
  out.y = Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * cosPhi * Math.cos(lambda);
  out.z = Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * cosPhi * Math.cos(lambda);
}

function shortestDelta(from: number, to: number) {
  return ((((to - from) % 360) + 540) % 360) - 180;
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

/**
 * The Earth, drawn on canvas from open geographic data: land as depth-shaded
 * dots, coastlines and borders as fine lines, and projects as glowing pins.
 * It can fly to a city and zoom in. It accompanies a list that carries the
 * same information, so the canvas itself is hidden from assistive technology.
 */
export function Globe({
  pins,
  arcs = [],
  selectedId = null,
  onSelect,
  focus = null,
  interactive = true,
  controls = false,
  seal = false,
  initialCenter = [20, 22],
  className,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; label: string; detail?: GlobePinDetail } | null>(null);

  // Latest props for the animation loop, which is set up only once.
  const live = useRef({ pins, arcs, selectedId, onSelect, interactive, controls, seal, focus });
  const view = useRef({
    lng: initialCenter[0],
    lat: initialCenter[1],
    zoom: 1,
    targetZoom: 1,
    following: Boolean(focus),
    dragging: false,
    hoverId: null as string | null,
    focusKey: "",
    idleUntil: 0,
  });

  useEffect(() => {
    live.current = { pins, arcs, selectedId, onSelect, interactive, controls, seal, focus };
    const key = focus ? `${focus.lat},${focus.lng},${focus.zoom}` : "";
    const state = view.current;
    if (key !== state.focusKey) {
      // A new destination: take over the camera again.
      state.focusKey = key;
      state.following = Boolean(focus);
      state.targetZoom = focus ? focus.zoom : 1;
    }
  });

  function zoomBy(factor: number) {
    const state = view.current;
    state.targetZoom = clamp(state.targetZoom * factor, MIN_ZOOM, MAX_ZOOM);
    state.idleUntil = performance.now() + 6000;
  }

  function resetView() {
    const state = view.current;
    state.targetZoom = live.current.focus?.zoom ?? 1;
    state.following = Boolean(live.current.focus);
    state.idleUntil = 0;
  }

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wrap || !canvas || !ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const state = view.current;
    const scratch: Projected = { x: 0, y: 0, z: 0 };
    let width = 0;
    let height = 0;
    let dpr = 1;
    let frame = 0;
    let timer = 0;
    let last = performance.now();
    let visible = true;
    let hits: { id: string; x: number; y: number; label: string; detail?: GlobePinDetail }[] = [];
    let wordmark: Wordmark | null = null;
    const beamStart = new Map<string, number>();
    const interpolators = new Map<string, (t: number) => [number, number]>();
    const displayFont = getComputedStyle(document.documentElement).getPropertyValue("--font-display") || "sans-serif";
    const monoFont = getComputedStyle(document.documentElement).getPropertyValue("--font-mono") || "monospace";

    function resize() {
      if (!wrap || !canvas) return;
      const box = wrap.getBoundingClientRect();
      width = Math.max(120, box.width);
      height = Math.max(120, box.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      if (reduceMotion) draw(performance.now());
    }

    /** The wordmark, pressed into the surface: light edges, shadow edges and a faint body. */
    function drawWordmark(cx: number, cy: number, r: number, alpha: number, sin0: number, cos0: number, cLng: number) {
      if (!ctx || !wordmark || alpha <= 0.01) return;
      const mark = wordmark;
      const size = clamp((r * RAD) / MARK_PX_PER_DEG * 1.1, 1, 2.6);
      const half = size / 2;
      // Border rails above and below the band, like the rim of a die.
      for (const [rail, shift, colour] of [
        [MARK_TOP + 1.4, 0.9, `rgba(0,0,0,${0.3 * alpha})`],
        [MARK_TOP + 1.4, -0.6, `rgba(214,255,240,${0.13 * alpha})`],
        [MARK_BOTTOM - 1.4, 0.9, `rgba(0,0,0,${0.3 * alpha})`],
        [MARK_BOTTOM - 1.4, -0.6, `rgba(214,255,240,${0.13 * alpha})`],
      ] as [number, number, string][]) {
        ctx.strokeStyle = colour;
        ctx.lineWidth = 1;
        ctx.beginPath();
        let pen = false;
        for (let lng = MARK_CENTRE - 78; lng <= MARK_CENTRE + 78; lng += 3) {
          project(lng, rail, state.lng, state.lat, scratch);
          if (scratch.z <= 0.05) {
            pen = false;
            continue;
          }
          if (pen) ctx.lineTo(cx + scratch.x * r + shift, cy - scratch.y * r + shift);
          else ctx.moveTo(cx + scratch.x * r + shift, cy - scratch.y * r + shift);
          pen = true;
        }
        ctx.stroke();
      }
      for (const pass of [0, -1, 1]) {
        ctx.fillStyle =
          pass === 1
            ? `rgba(214,250,238,${0.3 * alpha})`
            : pass === -1
              ? `rgba(0,3,4,${0.5 * alpha})`
              : `rgba(150,235,212,${0.045 * alpha})`;
        const grow = pass === 0 ? size * 2.4 : size;
        const offset = pass === 0 ? grow / 2 : half;
        for (let i = 0; i < mark.count; i++) {
          if (mark.tone[i] !== pass) continue;
          const lambda = (mark.lng[i] ?? 0) - cLng;
          const cosPhi = mark.cos[i] ?? 0;
          const sinPhi = mark.sin[i] ?? 0;
          const cosLambda = Math.cos(lambda);
          const z = sin0 * sinPhi + cos0 * cosPhi * cosLambda;
          if (z <= 0.06) continue;
          const px = cx + cosPhi * Math.sin(lambda) * r;
          if (px < -4 || px > width + 4) continue;
          const py = cy - (cos0 * sinPhi - sin0 * cosPhi * cosLambda) * r;
          if (py < -4 || py > height + 4) continue;
          ctx.fillRect(px - offset, py - offset, grow, grow);
        }
      }
    }

    function draw(now: number) {
      if (!ctx) return;
      const { pins: currentPins, arcs: currentArcs, selectedId: currentSelected, focus: currentFocus } = live.current;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      // Camera: follow the focus, otherwise drift slowly while nobody is interacting.
      if (!state.dragging) {
        if (state.following && currentFocus) {
          const ease = Math.min(1, dt * 2.6);
          state.lng += shortestDelta(state.lng, currentFocus.lng) * ease;
          state.lat += (clamp(currentFocus.lat, -70, 70) - state.lat) * ease;
        } else if (!reduceMotion && !state.hoverId && now > state.idleUntil && state.zoom < 1.25) {
          state.lng += dt * 4;
        }
      }
      state.zoom += (state.targetZoom - state.zoom) * Math.min(1, dt * 3.2);
      if (Math.abs(state.targetZoom - state.zoom) < 0.001) state.zoom = state.targetZoom;

      const r0 = Math.min(width, height) * 0.43;
      const r = r0 * state.zoom;
      const cx = width / 2;
      const cy = height / 2;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      // Atmosphere.
      const halo = ctx.createRadialGradient(cx, cy, r * 0.93, cx, cy, r * 1.16);
      halo.addColorStop(0, "rgba(69,230,176,0.20)");
      halo.addColorStop(0.4, "rgba(34,195,201,0.07)");
      halo.addColorStop(1, "rgba(34,195,201,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.16, 0, Math.PI * 2);
      ctx.fill();

      // Ocean, lit from the upper left.
      const body = ctx.createRadialGradient(cx - r * 0.42, cy - r * 0.46, r * 0.04, cx, cy, r);
      body.addColorStop(0, "#17323a");
      body.addColorStop(0.45, "#0c1c22");
      body.addColorStop(1, "#050b0e");
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();

      const phi0 = state.lat * RAD;
      const sin0 = Math.sin(phi0);
      const cos0 = Math.cos(phi0);
      const cLng = state.lng * RAD;

      // Graticule: a faint grid every 30 degrees.
      ctx.strokeStyle = "rgba(120,220,200,0.055)";
      ctx.lineWidth = 1;
      for (let lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        let pen = false;
        for (let lng = -180; lng <= 180; lng += 6) {
          project(lng, lat, state.lng, state.lat, scratch);
          if (scratch.z <= 0) {
            pen = false;
            continue;
          }
          if (pen) ctx.lineTo(cx + scratch.x * r, cy - scratch.y * r);
          else ctx.moveTo(cx + scratch.x * r, cy - scratch.y * r);
          pen = true;
        }
        ctx.stroke();
      }
      for (let lng = -180; lng < 180; lng += 30) {
        ctx.beginPath();
        let pen = false;
        for (let lat = -84; lat <= 84; lat += 6) {
          project(lng, lat, state.lng, state.lat, scratch);
          if (scratch.z <= 0) {
            pen = false;
            continue;
          }
          if (pen) ctx.lineTo(cx + scratch.x * r, cy - scratch.y * r);
          else ctx.moveTo(cx + scratch.x * r, cy - scratch.y * r);
          pen = true;
        }
        ctx.stroke();
      }

      // Land, as depth-shaded dots.
      const dot = clamp((Math.min(width, height) / 420) * Math.sqrt(state.zoom), 1, 3.4);
      ctx.fillStyle = "#a6f3df";
      const margin = dot + 2;
      for (let i = 0; i < DOT_COUNT; i++) {
        const lambda = (dotLng[i] ?? 0) - cLng;
        const cosPhi = dotCos[i] ?? 0;
        const sinPhi = dotSin[i] ?? 0;
        const cosLambda = Math.cos(lambda);
        const z = sin0 * sinPhi + cos0 * cosPhi * cosLambda;
        if (z <= 0.02) continue;
        const px = cx + cosPhi * Math.sin(lambda) * r;
        if (px < -margin || px > width + margin) continue;
        const py = cy - (cos0 * sinPhi - sin0 * cosPhi * cosLambda) * r;
        if (py < -margin || py > height + margin) continue;
        ctx.globalAlpha = 0.1 + z * 0.5;
        ctx.fillRect(px - dot / 2, py - dot / 2, dot, dot);
      }
      ctx.globalAlpha = 1;

      // Coastlines and borders: faint from afar, clearer as you fly in.
      const lineAlpha = clamp(0.1 + (state.zoom - 1) * 0.22, 0.1, 0.5);
      ctx.strokeStyle = `rgba(150,240,220,${lineAlpha})`;
      ctx.lineWidth = clamp(0.6 + (state.zoom - 1) * 0.25, 0.6, 1.3);
      ctx.beginPath();
      for (const line of borderData) {
        let pen = false;
        for (let i = 0; i < line.count; i++) {
          const lambda = (line.lng[i] ?? 0) - cLng;
          const cosPhi = line.cos[i] ?? 0;
          const sinPhi = line.sin[i] ?? 0;
          const cosLambda = Math.cos(lambda);
          const z = sin0 * sinPhi + cos0 * cosPhi * cosLambda;
          if (z <= 0.02) {
            pen = false;
            continue;
          }
          const px = cx + cosPhi * Math.sin(lambda) * r;
          const py = cy - (cos0 * sinPhi - sin0 * cosPhi * cosLambda) * r;
          if (pen) ctx.lineTo(px, py);
          else ctx.moveTo(px, py);
          pen = true;
        }
      }
      ctx.stroke();

      if (live.current.seal) drawWordmark(cx, cy, r, clamp(2.5 - state.zoom, 0.16, 1), sin0, cos0, cLng);

      // Shading: darken toward the limb and add a soft highlight.
      const shade = ctx.createRadialGradient(cx - r * 0.25, cy - r * 0.3, r * 0.3, cx, cy, r);
      shade.addColorStop(0, "rgba(0,0,0,0)");
      shade.addColorStop(0.75, "rgba(2,6,8,0.18)");
      shade.addColorStop(1, "rgba(2,6,8,0.72)");
      ctx.fillStyle = shade;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
      const shine = ctx.createRadialGradient(cx - r * 0.5, cy - r * 0.55, 0, cx - r * 0.5, cy - r * 0.55, r * 0.7);
      shine.addColorStop(0, "rgba(210,255,245,0.09)");
      shine.addColorStop(1, "rgba(210,255,245,0)");
      ctx.fillStyle = shine;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);

      ctx.restore();

      // Rim light.
      const rim = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      rim.addColorStop(0, "rgba(160,255,225,0.55)");
      rim.addColorStop(0.5, "rgba(69,230,176,0.18)");
      rim.addColorStop(1, "rgba(34,195,201,0.05)");
      ctx.strokeStyle = rim;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();

      // Routes between places. Plain arcs carry a travelling pulse; lasers shoot out from their origin.
      const liveKeys = new Set<string>();
      for (let a = 0; a < currentArcs.length; a++) {
        const arc = currentArcs[a];
        if (!arc) continue;
        const key = `${arc.from.join(",")}>${arc.to.join(",")}`;
        let interpolate = interpolators.get(key);
        if (!interpolate) {
          interpolate = geoInterpolate(arc.from, arc.to);
          interpolators.set(key, interpolate);
        }
        // Short hops stay close to the ground, long ones rise higher.
        const height0 = Math.min(0.1, geoDistance(arc.from, arc.to) * 0.22);
        let reach = 1;
        if (arc.laser) {
          liveKeys.add(key);
          let started = beamStart.get(key);
          if (started === undefined) {
            started = now + a * 90;
            beamStart.set(key, started);
          }
          reach = reduceMotion ? 1 : clamp((now - started) / 900, 0, 1);
          if (reach <= 0) continue;
        }
        const steps = 44;
        const last = Math.max(1, Math.round(steps * reach));
        ctx.beginPath();
        let pen = false;
        for (let s = 0; s <= last; s++) {
          const [lng, lat] = interpolate(s / steps);
          project(lng, lat, state.lng, state.lat, scratch);
          if (scratch.z <= 0.02) {
            pen = false;
            continue;
          }
          // Lift the arc off the surface so it reads as a route, not a border.
          const lift = 1 + Math.sin((s / steps) * Math.PI) * height0;
          const px = cx + scratch.x * r * lift;
          const py = cy - scratch.y * r * lift;
          if (pen) ctx.lineTo(px, py);
          else ctx.moveTo(px, py);
          pen = true;
        }
        if (arc.laser) {
          ctx.lineCap = "round";
          ctx.strokeStyle = arc.color;
          ctx.shadowColor = arc.color;
          ctx.shadowBlur = 16;
          ctx.globalAlpha = 0.28;
          ctx.lineWidth = 4.5;
          ctx.stroke();
          ctx.globalAlpha = 0.95;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.shadowBlur = 0;
          // A bright core that streams outward.
          ctx.strokeStyle = "#f2fffa";
          ctx.globalAlpha = 0.85;
          ctx.lineWidth = 1;
          ctx.setLineDash([5, 13]);
          ctx.lineDashOffset = reduceMotion ? 0 : -now / 28;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 1;
          ctx.lineCap = "butt";
          continue;
        }
        ctx.strokeStyle = arc.color;
        ctx.lineWidth = 1.1;
        ctx.globalAlpha = 0.5;
        ctx.stroke();
        ctx.globalAlpha = 1;

        if (!reduceMotion) {
          const t = (now / 3200 + a * 0.37) % 1;
          const [lng, lat] = interpolate(t);
          project(lng, lat, state.lng, state.lat, scratch);
          if (scratch.z > 0.02) {
            const lift = 1 + Math.sin(t * Math.PI) * height0;
            ctx.fillStyle = "#eafff6";
            ctx.shadowColor = arc.color;
            ctx.shadowBlur = 10;
            ctx.beginPath();
            ctx.arc(cx + scratch.x * r * lift, cy - scratch.y * r * lift, 2.2, 0, Math.PI * 2);
            ctx.fill();
            ctx.shadowBlur = 0;
          }
        }
      }
      // Forget beams that are gone, so they shoot again if they come back.
      for (const key of beamStart.keys()) if (!liveKeys.has(key)) beamStart.delete(key);

      // The place we flew to: a beacon and its name.
      if (currentFocus && state.following) {
        project(currentFocus.lng, currentFocus.lat, state.lng, state.lat, scratch);
        if (scratch.z > 0.2) {
          const fx = cx + scratch.x * r;
          const fy = cy - scratch.y * r;
          const beat = reduceMotion ? 0.5 : (now / 2400) % 1;
          ctx.strokeStyle = "rgba(234,255,246,0.6)";
          ctx.lineWidth = 1;
          for (const offset of [0, 0.5]) {
            const t = (beat + offset) % 1;
            ctx.globalAlpha = (1 - t) * 0.5;
            ctx.beginPath();
            ctx.arc(fx, fy, 10 + t * 46 * Math.sqrt(state.zoom), 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.globalAlpha = 1;
          if (currentFocus.label && state.zoom > 1.4) {
            const text = currentFocus.label.toUpperCase();
            ctx.font = `600 11px ${monoFont}`;
            const w = ctx.measureText(text).width + 16;
            const lx = clamp(fx + 16, 6, width - w - 6);
            const ly = clamp(fy - 34, 6, height - 28);
            ctx.fillStyle = "rgba(6,12,15,0.86)";
            ctx.strokeStyle = "rgba(69,230,176,0.5)";
            ctx.beginPath();
            ctx.roundRect(lx, ly, w, 22, 6);
            ctx.fill();
            ctx.stroke();
            ctx.fillStyle = "#d9fff3";
            ctx.textAlign = "left";
            ctx.textBaseline = "middle";
            ctx.fillText(text, lx + 8, ly + 11.5);
          }
        }
      }

      // Pins.
      hits = [];
      for (let p = 0; p < currentPins.length; p++) {
        const pin = currentPins[p];
        if (!pin) continue;
        project(pin.lng, pin.lat, state.lng, state.lat, scratch);
        if (scratch.z <= 0.05) continue;
        const px = cx + scratch.x * r;
        const py = cy - scratch.y * r;
        if (px < -20 || px > width + 20 || py < -20 || py > height + 20) continue;
        const active = pin.id === currentSelected || pin.id === state.hoverId;
        const base = active ? 6 : 4;
        const pulse = reduceMotion ? 0.5 : (now / 1800 + p * 0.23) % 1;

        ctx.strokeStyle = pin.color;
        ctx.globalAlpha = (1 - pulse) * 0.55;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(px, py, base + pulse * 12, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.fillStyle = pin.color;
        ctx.shadowColor = pin.color;
        ctx.shadowBlur = active ? 22 : 12;
        ctx.beginPath();
        if (pin.shape === "star") {
          const outer = active ? 11 : 8.5;
          const turn = reduceMotion ? 0 : Math.sin(now / 900 + p) * 0.12;
          for (let k = 0; k < 10; k++) {
            const angle = -Math.PI / 2 + turn + (k * Math.PI) / 5;
            const radius = k % 2 === 0 ? outer : outer * 0.44;
            const sx = px + Math.cos(angle) * radius;
            const sy = py + Math.sin(angle) * radius;
            if (k === 0) ctx.moveTo(sx, sy);
            else ctx.lineTo(sx, sy);
          }
          ctx.closePath();
        } else {
          ctx.arc(px, py, base, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        ctx.beginPath();
        ctx.arc(px, py, pin.shape === "star" ? 1.7 : base * 0.32, 0, Math.PI * 2);
        ctx.fill();

        if (pin.id === currentSelected) {
          ctx.strokeStyle = "#eafff6";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(px, py, (pin.shape === "star" ? 10 : base) + 4.5, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (pin.label) hits.push({ id: pin.id, x: px, y: py, label: pin.label, detail: pin.detail });
      }
    }

    function loop(now: number) {
      if (visible) draw(now);
      frame = requestAnimationFrame(loop);
    }

    function pinAt(event: PointerEvent) {
      if (!canvas) return undefined;
      const box = canvas.getBoundingClientRect();
      const x = event.clientX - box.left;
      const y = event.clientY - box.top;
      let best: (typeof hits)[number] | undefined;
      let bestDistance = 17;
      for (const hit of hits) {
        const distance = Math.hypot(hit.x - x, hit.y - y);
        if (distance < bestDistance) {
          best = hit;
          bestDistance = distance;
        }
      }
      return best;
    }

    let down: { x: number; y: number; lng: number; lat: number; moved: boolean } | null = null;

    function onPointerDown(event: PointerEvent) {
      if (!live.current.interactive || !canvas) return;
      down = { x: event.clientX, y: event.clientY, lng: state.lng, lat: state.lat, moved: false };
      canvas.setPointerCapture(event.pointerId);
    }

    function onPointerMove(event: PointerEvent) {
      if (!live.current.interactive || !canvas) return;
      if (down) {
        const dx = event.clientX - down.x;
        const dy = event.clientY - down.y;
        if (!down.moved && Math.hypot(dx, dy) > 4) {
          down.moved = true;
          state.dragging = true;
          // The viewer is steering now.
          state.following = false;
          canvas.style.cursor = "grabbing";
        }
        if (down.moved) {
          const degreesPerPixel = 115 / (Math.min(width, height) * state.zoom);
          state.lng = down.lng - dx * degreesPerPixel;
          state.lat = clamp(down.lat + dy * degreesPerPixel, -75, 75);
          setTooltip(null);
        }
        return;
      }
      const hit = pinAt(event);
      state.hoverId = hit?.id ?? null;
      canvas.style.cursor = hit ? "pointer" : "grab";
      setTooltip(hit ? { x: hit.x, y: hit.y, label: hit.label, detail: hit.detail } : null);
    }

    function onPointerUp(event: PointerEvent) {
      if (!down) return;
      const wasClick = !down.moved;
      down = null;
      state.dragging = false;
      state.idleUntil = performance.now() + 6000;
      if (canvas) canvas.style.cursor = "grab";
      if (wasClick) {
        const hit = pinAt(event);
        if (hit) live.current.onSelect?.(hit.id);
      }
    }

    function onPointerLeave() {
      state.hoverId = null;
      setTooltip(null);
    }

    function onWheel(event: WheelEvent) {
      if (!live.current.controls) return;
      event.preventDefault();
      state.targetZoom = clamp(state.targetZoom * Math.exp(-event.deltaY * 0.0016), MIN_ZOOM, MAX_ZOOM);
      state.idleUntil = performance.now() + 6000;
    }

    const observer = new ResizeObserver(resize);
    observer.observe(wrap);
    const onVisibility = () => {
      visible = document.visibilityState === "visible";
    };
    document.addEventListener("visibilitychange", onVisibility);
    canvas.addEventListener("pointerdown", onPointerDown);
    canvas.addEventListener("pointermove", onPointerMove);
    canvas.addEventListener("pointerup", onPointerUp);
    canvas.addEventListener("pointercancel", onPointerUp);
    canvas.addEventListener("pointerleave", onPointerLeave);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    resize();
    // The wordmark is cut from the web fonts, so wait for them before pressing it.
    const pressWordmark = () => {
      if (live.current.seal && !wordmark) wordmark = buildWordmark(displayFont, monoFont);
      if (reduceMotion) draw(performance.now());
    };
    if (document.fonts?.ready) {
      void Promise.all([document.fonts.load(`800 40px ${displayFont}`), document.fonts.load(`600 20px ${monoFont}`)])
        .catch(() => undefined)
        .then(() => document.fonts.ready)
        .then(pressWordmark);
    } else pressWordmark();
    if (reduceMotion) {
      // No ambient motion, but still settle on a new destination and redraw on interaction.
      timer = window.setInterval(() => draw(performance.now()), 100);
    } else {
      frame = requestAnimationFrame(loop);
    }
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(timer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
      canvas.removeEventListener("wheel", onWheel);
    };
  }, []);

  return (
    <div className={`globe ${className ?? ""}`}>
      <div ref={wrapRef} className="globe-stage" aria-hidden="true">
        <canvas ref={canvasRef} className="globe-canvas" style={{ cursor: interactive ? "grab" : "default" }} />
        {tooltip && (
          <span className={`globe-tip ${tooltip.detail ? "is-rich" : ""} ${tooltip.y < 190 ? "is-below" : ""}`} style={{ left: tooltip.x, top: tooltip.y }}>
            {tooltip.detail ? (
              <>
                <b>{tooltip.detail.title}</b>
                {tooltip.detail.meta && <i>{tooltip.detail.meta}</i>}
                {tooltip.detail.lines?.map((line) => (
                  <span key={line}>{line}</span>
                ))}
              </>
            ) : (
              tooltip.label
            )}
          </span>
        )}
      </div>
      {controls && (
        <div className="globe-controls" role="group" aria-label="Globe zoom">
          <button type="button" onClick={() => zoomBy(1.5)} aria-label="Zoom in">
            +
          </button>
          <button type="button" onClick={() => zoomBy(1 / 1.5)} aria-label="Zoom out">
            −
          </button>
          <button type="button" onClick={resetView} aria-label="Reset view" className="globe-reset">
            ⟲
          </button>
        </div>
      )}
    </div>
  );
}
