"use client";

import { useEffect, useRef } from "react";

const VERTEX = `
attribute vec2 a_position;
void main() { gl_Position = vec4(a_position, 0.0, 1.0); }
`;

// Slow green water: layered noise bent by itself (domain warping), with thin
// bright ridges where light would gather on the surface.
const FRAGMENT = `
precision mediump float;
uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_mouse;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * noise(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
  return v;
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res.xy;
  vec2 p = uv * vec2(u_res.x / u_res.y, 1.0) * 2.1;
  float t = u_time * 0.055;

  // The current runs left to right and slightly downhill.
  vec2 flow = vec2(t * 1.7, t * 0.45);
  // A soft swell follows the pointer.
  vec2 m = (u_mouse - uv) * vec2(u_res.x / u_res.y, 1.0);
  p += m * 0.12 * exp(-dot(m, m) * 3.0);

  vec2 q = vec2(fbm(p - flow), fbm(p + vec2(5.2, 1.3) - flow * 0.7));
  vec2 r = vec2(fbm(p + 3.0 * q + vec2(1.7, 9.2) - flow * 1.2), fbm(p + 3.0 * q + vec2(8.3, 2.8) + t));
  float f = fbm(p + 2.7 * r - flow);

  vec3 deep = vec3(0.010, 0.028, 0.030);
  vec3 mid = vec3(0.020, 0.200, 0.150);
  vec3 lit = vec3(0.140, 0.720, 0.540);

  vec3 col = mix(deep, mid, smoothstep(0.15, 0.95, f));
  float crest = pow(smoothstep(0.42, 0.98, f), 2.4);
  col += lit * crest * 0.30;
  float ridge = pow(1.0 - abs(sin(f * 6.5 + r.x * 3.2 + t * 2.2)), 7.0);
  col += vec3(0.35, 1.0, 0.82) * ridge * 0.15 * (0.35 + q.y);

  float vignette = smoothstep(1.2, 0.15, length(uv - vec2(0.5, 0.52)));
  col *= mix(0.45, 1.0, vignette);
  gl_FragColor = vec4(col, 1.0);
}
`;

/**
 * A full-bleed animated water surface. Purely decorative. It renders at
 * reduced resolution, stops when off screen or in a background tab, and shows
 * a single still frame for people who prefer reduced motion.
 */
export function RiverBackground({ className }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    if (!gl) return; // The CSS gradient behind the canvas remains.

    function compile(type: number, source: string) {
      const shader = gl!.createShader(type);
      if (!shader) return null;
      gl!.shaderSource(shader, source);
      gl!.compileShader(shader);
      return gl!.getShaderParameter(shader, gl!.COMPILE_STATUS) ? shader : null;
    }
    const vertex = compile(gl.VERTEX_SHADER, VERTEX);
    const fragment = compile(gl.FRAGMENT_SHADER, FRAGMENT);
    const program = gl.createProgram();
    if (!vertex || !fragment || !program) return;
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);

    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const position = gl.getAttribLocation(program, "a_position");
    gl.enableVertexAttribArray(position);
    gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(program, "u_res");
    const uTime = gl.getUniformLocation(program, "u_time");
    const uMouse = gl.getUniformLocation(program, "u_mouse");

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mouse = { x: 0.5, y: 0.5, tx: 0.5, ty: 0.5 };
    let frame = 0;
    let running = false;
    let onScreen = true;
    let lastPaint = 0;
    const started = performance.now();

    function resize() {
      if (!canvas) return;
      // Water is soft, so half resolution is plenty and much cheaper.
      const scale = Math.min(window.devicePixelRatio || 1, 2) * 0.45;
      const width = Math.max(2, Math.round(canvas.clientWidth * scale));
      const height = Math.max(2, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        gl!.viewport(0, 0, width, height);
      }
      paint(performance.now());
    }

    function paint(now: number) {
      mouse.x += (mouse.tx - mouse.x) * 0.04;
      mouse.y += (mouse.ty - mouse.y) * 0.04;
      gl!.uniform2f(uRes, canvas!.width, canvas!.height);
      gl!.uniform1f(uTime, reduceMotion ? 40 : (now - started) / 1000 + 40);
      gl!.uniform2f(uMouse, mouse.x, 1 - mouse.y);
      gl!.drawArrays(gl!.TRIANGLES, 0, 6);
    }

    function loop(now: number) {
      if (!running) return;
      // About 30 frames a second is smooth enough for slow water.
      if (now - lastPaint > 32) {
        lastPaint = now;
        paint(now);
      }
      frame = requestAnimationFrame(loop);
    }

    function update() {
      const shouldRun = !reduceMotion && onScreen && document.visibilityState === "visible";
      if (shouldRun && !running) {
        running = true;
        frame = requestAnimationFrame(loop);
      } else if (!shouldRun && running) {
        running = false;
        cancelAnimationFrame(frame);
      }
    }

    const onMove = (event: PointerEvent) => {
      mouse.tx = event.clientX / window.innerWidth;
      mouse.ty = event.clientY / window.innerHeight;
    };
    const visibility = new IntersectionObserver(([entry]) => {
      onScreen = Boolean(entry?.isIntersecting);
      update();
    });
    visibility.observe(canvas);
    const sizes = new ResizeObserver(resize);
    sizes.observe(canvas);
    document.addEventListener("visibilitychange", update);
    window.addEventListener("pointermove", onMove, { passive: true });
    resize();
    update();

    return () => {
      running = false;
      cancelAnimationFrame(frame);
      visibility.disconnect();
      sizes.disconnect();
      document.removeEventListener("visibilitychange", update);
      window.removeEventListener("pointermove", onMove);
    };
  }, []);

  return <canvas ref={ref} className={`river ${className ?? ""}`} aria-hidden="true" />;
}
