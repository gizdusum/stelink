"use client";

import { geoInterpolate } from "d3-geo";
import { useEffect, useRef, useState } from "react";
import landDots from "./land-dots.generated.json";

export type GlobePin = { id: string; lat: number; lng: number; color: string; label: string };
export type GlobeArc = { from: [number, number]; to: [number, number]; color: string };

type Props = {
  pins: GlobePin[];
  arcs?: GlobeArc[];
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  /** Allow dragging and pin selection. Decorative globes set this to false. */
  interactive?: boolean;
  /** Longitude/latitude facing the viewer on first paint. */
  initialCenter?: [number, number];
  className?: string;
};

const RAD = Math.PI / 180;
const DOTS = landDots as number[];
const DOT_COUNT = DOTS.length / 2;

// Per-dot trigonometry never changes, so compute it once for every globe.
const dotLng = new Float32Array(DOT_COUNT);
const dotSin = new Float32Array(DOT_COUNT);
const dotCos = new Float32Array(DOT_COUNT);
for (let i = 0; i < DOT_COUNT; i++) {
  const lat = (DOTS[i * 2 + 1] ?? 0) * RAD;
  dotLng[i] = (DOTS[i * 2] ?? 0) * RAD;
  dotSin[i] = Math.sin(lat);
  dotCos[i] = Math.cos(lat);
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

/**
 * A dotted, draggable globe drawn on canvas. It is a visual companion to a
 * list that carries the same information, so it is hidden from assistive tech.
 */
export function Globe({
  pins,
  arcs = [],
  selectedId = null,
  onSelect,
  interactive = true,
  initialCenter = [20, 22],
  className,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [tooltip, setTooltip] = useState<{ x: number; y: number; label: string } | null>(null);

  // Latest props for the animation loop, which is set up only once.
  const live = useRef({ pins, arcs, selectedId, onSelect, interactive });
  useEffect(() => {
    live.current = { pins, arcs, selectedId, onSelect, interactive };
  });

  const view = useRef({ lng: initialCenter[0], lat: initialCenter[1], dragging: false, hoverId: null as string | null });

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wrap || !canvas || !ctx) return;

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const state = view.current;
    const scratch: Projected = { x: 0, y: 0, z: 0 };
    let size = 0;
    let dpr = 1;
    let frame = 0;
    let last = performance.now();
    let visible = true;
    let hits: { id: string; x: number; y: number; label: string }[] = [];
    const interpolators = new Map<string, (t: number) => [number, number]>();

    function resize() {
      if (!wrap || !canvas) return;
      const box = wrap.getBoundingClientRect();
      size = Math.max(120, Math.min(box.width, box.height));
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
      canvas.style.width = `${size}px`;
      canvas.style.height = `${size}px`;
      if (reduceMotion) draw(performance.now());
    }

    function draw(now: number) {
      if (!ctx) return;
      const { pins: currentPins, arcs: currentArcs, selectedId: currentSelected } = live.current;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      // Ease toward the selected pin, otherwise drift slowly.
      const target = currentSelected ? currentPins.find((pin) => pin.id === currentSelected) : undefined;
      if (!state.dragging) {
        if (target) {
          state.lng += shortestDelta(state.lng, target.lng) * Math.min(1, dt * 3);
          state.lat += (Math.max(-55, Math.min(55, target.lat)) - state.lat) * Math.min(1, dt * 3);
        } else if (!reduceMotion && !state.hoverId) {
          state.lng += dt * 5;
        }
      }

      const r = size * 0.44;
      const cx = size / 2;
      const cy = size / 2;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);

      // Atmosphere halo.
      const halo = ctx.createRadialGradient(cx, cy, r * 0.92, cx, cy, r * 1.14);
      halo.addColorStop(0, "rgba(69,230,176,0.16)");
      halo.addColorStop(0.45, "rgba(34,195,201,0.05)");
      halo.addColorStop(1, "rgba(34,195,201,0)");
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(cx, cy, r * 1.14, 0, Math.PI * 2);
      ctx.fill();

      // Sphere body, lit from the upper left.
      const body = ctx.createRadialGradient(cx - r * 0.38, cy - r * 0.42, r * 0.05, cx, cy, r);
      body.addColorStop(0, "#13262c");
      body.addColorStop(0.55, "#0b171c");
      body.addColorStop(1, "#060c0f");
      ctx.fillStyle = body;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(69,230,176,0.22)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Land, as depth-shaded dots.
      const phi0 = state.lat * RAD;
      const sin0 = Math.sin(phi0);
      const cos0 = Math.cos(phi0);
      const cLng = state.lng * RAD;
      const dot = Math.max(1.1, size / 330);
      ctx.fillStyle = "#9eeedb";
      for (let i = 0; i < DOT_COUNT; i++) {
        const lambda = (dotLng[i] ?? 0) - cLng;
        const cosPhi = dotCos[i] ?? 0;
        const sinPhi = dotSin[i] ?? 0;
        const cosLambda = Math.cos(lambda);
        const z = sin0 * sinPhi + cos0 * cosPhi * cosLambda;
        if (z <= 0.02) continue;
        const x = cosPhi * Math.sin(lambda);
        const y = cos0 * sinPhi - sin0 * cosPhi * cosLambda;
        ctx.globalAlpha = 0.12 + z * 0.5;
        ctx.fillRect(cx + x * r - dot / 2, cy - y * r - dot / 2, dot, dot);
      }
      ctx.globalAlpha = 1;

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
        const steps = 40;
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

      // Pins.
      hits = [];
      for (let p = 0; p < currentPins.length; p++) {
        const pin = currentPins[p];
        if (!pin) continue;
        project(pin.lng, pin.lat, state.lng, state.lat, scratch);
        if (scratch.z <= 0.05) continue;
        const px = cx + scratch.x * r;
        const py = cy - scratch.y * r;
        const active = pin.id === currentSelected || pin.id === state.hoverId;
        const base = active ? 5.5 : 3.6;
        const pulse = reduceMotion ? 0.5 : (now / 1800 + p * 0.23) % 1;

        ctx.strokeStyle = pin.color;
        ctx.globalAlpha = (1 - pulse) * 0.55;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(px, py, base + pulse * 11, 0, Math.PI * 2);
        ctx.stroke();

        ctx.globalAlpha = 1;
        ctx.fillStyle = pin.color;
        ctx.shadowColor = pin.color;
        ctx.shadowBlur = active ? 18 : 10;
        ctx.beginPath();
        ctx.arc(px, py, base, 0, Math.PI * 2);
        ctx.fill();
        ctx.shadowBlur = 0;

        if (pin.id === currentSelected) {
          ctx.strokeStyle = "#eafff6";
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(px, py, base + 4, 0, Math.PI * 2);
          ctx.stroke();
        }
        hits.push({ id: pin.id, x: px, y: py, label: pin.label });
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
      let bestDistance = 16;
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
      state.dragging = true;
      canvas.setPointerCapture(event.pointerId);
    }

    function onPointerMove(event: PointerEvent) {
      if (!live.current.interactive || !canvas) return;
      if (down) {
        const dx = event.clientX - down.x;
        const dy = event.clientY - down.y;
        if (Math.hypot(dx, dy) > 4) down.moved = true;
        const degreesPerPixel = 140 / Math.max(size, 1);
        state.lng = down.lng - dx * degreesPerPixel;
        state.lat = Math.max(-70, Math.min(70, down.lat + dy * degreesPerPixel));
        setTooltip(null);
        if (reduceMotion) draw(performance.now());
        return;
      }
      const hit = pinAt(event);
      state.hoverId = hit?.id ?? null;
      canvas.style.cursor = hit ? "pointer" : "grab";
      setTooltip(hit ? { x: hit.x, y: hit.y, label: hit.label } : null);
      if (reduceMotion) draw(performance.now());
    }

    function onPointerUp(event: PointerEvent) {
      if (!down) return;
      const wasClick = !down.moved;
      down = null;
      state.dragging = false;
      if (wasClick) {
        const hit = pinAt(event);
        if (hit) live.current.onSelect?.(hit.id);
      }
    }

    function onPointerLeave() {
      state.hoverId = null;
      setTooltip(null);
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
    resize();
    if (reduceMotion) {
      // Still ease to a newly selected pin, just without ambient motion.
      const settle = window.setInterval(() => draw(performance.now()), 120);
      return () => {
        window.clearInterval(settle);
        observer.disconnect();
        document.removeEventListener("visibilitychange", onVisibility);
        canvas.removeEventListener("pointerdown", onPointerDown);
        canvas.removeEventListener("pointermove", onPointerMove);
        canvas.removeEventListener("pointerup", onPointerUp);
        canvas.removeEventListener("pointercancel", onPointerUp);
        canvas.removeEventListener("pointerleave", onPointerLeave);
      };
    }
    frame = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("pointerleave", onPointerLeave);
    };
  }, []);

  return (
    <div ref={wrapRef} className={`globe ${className ?? ""}`} aria-hidden="true">
      <div className="globe-stage">
        <canvas ref={canvasRef} className="globe-canvas" style={{ cursor: interactive ? "grab" : "default" }} />
        {tooltip && (
          <span className="globe-tip" style={{ left: tooltip.x, top: tooltip.y }}>
            {tooltip.label}
          </span>
        )}
      </div>
    </div>
  );
}
