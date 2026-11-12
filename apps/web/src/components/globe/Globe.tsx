"use client";

import { geoInterpolate } from "d3-geo";
import { useEffect, useRef, useState } from "react";
import borderLines from "./borders.generated.json";
import landDots from "./land-dots.generated.json";

export type GlobePin = { id: string; lat: number; lng: number; color: string; label: string };
export type GlobeArc = { from: [number, number]; to: [number, number]; color: string };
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
  /** Draw the embossed "Built on Stellar" seal on the sphere. */
  seal?: boolean;
  /** Longitude/latitude facing the viewer on first paint. */
  initialCenter?: [number, number];
  className?: string;
};

const RAD = Math.PI / 180;
const MIN_ZOOM = 1;
const MAX_ZOOM = 5;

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
  const [tooltip, setTooltip] = useState<{ x: number; y: number; label: string } | null>(null);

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
    let hits: { id: string; x: number; y: number; label: string }[] = [];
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

    function drawSeal(cx: number, cy: number, r0: number, alpha: number) {
      if (!ctx || alpha <= 0.01) return;
      const radius = r0 * 0.4;
      const x = cx + r0 * 0.36;
      const y = cy + r0 * 0.4;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.21);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";

      // A blind emboss: the same shapes drawn twice, a dark copy shifted down
      // and right and a light copy shifted up and left, like a pressed seal.
      const passes: [number, number, string][] = [
        [1.4, 1.4, `rgba(0,0,0,${0.5 * alpha})`],
        [-1, -1, `rgba(214,255,240,${0.34 * alpha})`],
      ];
      for (const [dx, dy, color] of passes) {
        ctx.save();
        ctx.translate(dx, dy);
        ctx.strokeStyle = color;
        ctx.fillStyle = color;
        ctx.lineWidth = Math.max(1, radius * 0.022);
        ctx.beginPath();
        ctx.arc(0, 0, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.lineWidth = Math.max(0.8, radius * 0.01);
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.93, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, radius * 0.63, 0, Math.PI * 2);
        ctx.stroke();

        // Ticks around the rim, like the milled edge of a seal.
        for (let i = 0; i < 72; i++) {
          const a = (i / 72) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * radius * 0.955, Math.sin(a) * radius * 0.955);
          ctx.lineTo(Math.cos(a) * radius * 0.985, Math.sin(a) * radius * 0.985);
          ctx.stroke();
        }

        // Text running around the ring.
        const ring = "BUILT ON STELLAR  ·  TESTNET  ·  BUILT ON STELLAR  ·  TESTNET  ·  ";
        ctx.font = `600 ${radius * 0.115}px ${monoFont}`;
        const step = (Math.PI * 2) / ring.length;
        for (let i = 0; i < ring.length; i++) {
          ctx.save();
          ctx.rotate(i * step - Math.PI / 2);
          ctx.translate(0, -radius * 0.78);
          ctx.fillText(ring[i] ?? "", 0, 0);
          ctx.restore();
        }

        // Centre wording.
        ctx.font = `600 ${radius * 0.1}px ${monoFont}`;
        ctx.fillText("BUILT ON", 0, -radius * 0.27);
        ctx.font = `800 ${radius * 0.25}px ${displayFont}`;
        ctx.fillText("STELLAR", 0, radius * 0.005);
        ctx.font = `600 ${radius * 0.085}px ${monoFont}`;
        ctx.fillText("USDC · TESTNET", 0, radius * 0.29);
        ctx.restore();
      }
      ctx.restore();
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

      if (live.current.seal) drawSeal(cx, cy, r0, clamp(1.9 - state.zoom, 0, 1));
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

      // Arcs between places, with a travelling pulse.
      for (let a = 0; a < currentArcs.length; a++) {
        const arc = currentArcs[a];
        if (!arc) continue;
        const key = `${arc.from.join(",")}>${arc.to.join(",")}`;
        let interpolate = interpolators.get(key);
        if (!interpolate) {
          interpolate = geoInterpolate(arc.from, arc.to);
          interpolators.set(key, interpolate);
        }
        ctx.strokeStyle = arc.color;
        ctx.lineWidth = 1.1;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        let pen = false;
        const steps = 44;
        for (let s = 0; s <= steps; s++) {
          const [lng, lat] = interpolate(s / steps);
          project(lng, lat, state.lng, state.lat, scratch);
          if (scratch.z <= 0.02) {
            pen = false;
            continue;
          }
          // Lift the arc off the surface so it reads as a route, not a border.
          const lift = 1 + Math.sin((s / steps) * Math.PI) * 0.1;
          const px = cx + scratch.x * r * lift;
          const py = cy - scratch.y * r * lift;
          if (pen) ctx.lineTo(px, py);
          else ctx.moveTo(px, py);
          pen = true;
        }
        ctx.stroke();
        ctx.globalAlpha = 1;

        if (!reduceMotion) {
          const t = (now / 3200 + a * 0.37) % 1;
          const [lng, lat] = interpolate(t);
          project(lng, lat, state.lng, state.lat, scratch);
          if (scratch.z > 0.02) {
            const lift = 1 + Math.sin(t * Math.PI) * 0.1;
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
        ctx.shadowBlur = active ? 20 : 11;
        ctx.beginPath();
        ctx.arc(px, py, base, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = "rgba(255,255,255,0.85)";
        ctx.beginPath();
        ctx.arc(px, py, base * 0.32, 0, Math.PI * 2);
        ctx.fill();

        if (pin.id === currentSelected) {
          ctx.strokeStyle = "#eafff6";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(px, py, base + 4.5, 0, Math.PI * 2);
          ctx.stroke();
        }
        if (pin.label) hits.push({ id: pin.id, x: px, y: py, label: pin.label });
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
      setTooltip(hit ? { x: hit.x, y: hit.y, label: hit.label } : null);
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
    // Web fonts may arrive after the first frame; the seal uses them.
    void document.fonts?.ready.then(() => reduceMotion && draw(performance.now()));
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
          <span className="globe-tip" style={{ left: tooltip.x, top: tooltip.y }}>
            {tooltip.label}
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
