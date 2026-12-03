/**
 * The Glow Backdrop's GPU part: one full-screen triangle and one fragment
 * shader, plain WebGL with no library. glow-backdrop.tsx imports this file
 * dynamically, only at "full" motion and only once the backdrop is on
 * screen, so nobody downloads it who will not see it.
 */

export interface GlowColors {
  base: [number, number, number];
  light: [number, number, number];
  signal: [number, number, number];
  /** How far the light may mix into the base: keeps text on top readable. */
  maxMix: number;
}

export interface GlowRenderer {
  setLevel(level: number): void;
  /** A pulse from (x, y), 0 to 1 within the backdrop, top-left origin. */
  pulse(x: number, y: number): void;
  setRunning(running: boolean): void;
  dispose(): void;
}

const VERTEX = `
attribute vec2 a_pos;
void main() { gl_Position = vec4(a_pos, 0.0, 1.0); }
`;

// Value noise drifting slowly; brightness and drift speed follow u_level.
// A ring of signal light for the current pulse. Opaque output: the canvas
// covers the static layer underneath.
const FRAGMENT = `
precision mediump float;
uniform vec2 u_res;
uniform float u_time;
uniform float u_level;
uniform vec3 u_base;
uniform vec3 u_light;
uniform vec3 u_signal;
uniform float u_maxMix;
uniform vec2 u_pulse;
uniform float u_pulseAge;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

void main() {
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 aspect = vec2(u_res.x / u_res.y, 1.0);
  float t = u_time * (0.03 + 0.05 * u_level);
  float n = noise(uv * aspect * 1.6 + vec2(t, -0.7 * t)) * 0.6
          + noise(uv * aspect * 3.1 - vec2(1.3 * t, t)) * 0.4;
  float centre = 1.0 - smoothstep(0.0, 0.95, distance(uv, vec2(0.5, 0.6)));
  float light = clamp(centre * (0.5 + 0.5 * n) * u_level, 0.0, 1.0) * u_maxMix;
  vec3 colour = mix(u_base, u_light, light);
  if (u_pulseAge < 1.0) {
    float radius = u_pulseAge * 0.7;
    float d = abs(distance(uv * aspect, u_pulse * aspect) - radius);
    float ring = (1.0 - smoothstep(0.0, 0.07, d)) * (1.0 - u_pulseAge);
    colour = mix(colour, u_signal, ring * 0.35);
  }
  gl_FragColor = vec4(colour, 1.0);
}
`;

const PULSE_MS = 600;
// Pulses closer together than this merge into one: never more than about
// three flashes a second, however fast data arrives (WCAG 2.3.1).
const MERGE_MS = 350;
// The light is drawn at half the CSS size, with DPR capped at 1. A soft glow
// needs no more, and it keeps a frame well under 2 ms.
const SCALE = 0.5;

function compile(gl: WebGLRenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
}

export function createGlow(
  canvas: HTMLCanvasElement,
  colors: GlowColors,
  onRunning: (running: boolean) => void,
): GlowRenderer | null {
  const gl = canvas.getContext("webgl", {
    alpha: false,
    antialias: false,
    depth: false,
    powerPreference: "low-power",
  });
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.useProgram(program);

  // One triangle that covers the whole viewport.
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 3, -1, -1, 3]),
    gl.STATIC_DRAW,
  );
  const pos = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0);

  const u = (name: string) => gl.getUniformLocation(program, name);
  const uniforms = {
    res: u("u_res"),
    time: u("u_time"),
    level: u("u_level"),
    pulse: u("u_pulse"),
    pulseAge: u("u_pulseAge"),
  };
  gl.uniform3fv(u("u_base"), colors.base);
  gl.uniform3fv(u("u_light"), colors.light);
  gl.uniform3fv(u("u_signal"), colors.signal);
  gl.uniform1f(u("u_maxMix"), colors.maxMix);

  let level = 0;
  let pulseAt = -Infinity;
  let pulseX = 0.5;
  let pulseY = 0.5;
  let running = false;
  let frame = 0;
  let lost = false;

  const resize = () => {
    const width = Math.max(1, Math.round(canvas.clientWidth * SCALE));
    const height = Math.max(1, Math.round(canvas.clientHeight * SCALE));
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      gl.viewport(0, 0, width, height);
    }
    gl.uniform2f(uniforms.res, width, height);
  };
  const observer = new ResizeObserver(() => {
    resize();
    if (!running) draw(performance.now());
  });
  observer.observe(canvas);
  resize();

  function draw(now: number) {
    if (lost) return;
    gl!.uniform1f(uniforms.time, now / 1000);
    gl!.uniform1f(uniforms.level, level);
    gl!.uniform2f(uniforms.pulse, pulseX, 1 - pulseY);
    gl!.uniform1f(uniforms.pulseAge, Math.min(2, (now - pulseAt) / PULSE_MS));
    gl!.drawArrays(gl!.TRIANGLES, 0, 3);
  }

  const loop = (now: number) => {
    draw(now);
    frame = running ? requestAnimationFrame(loop) : 0;
  };

  // A paused backdrop still shows a pulse to its end, then stops again.
  let pulseFrame = 0;
  const pulseLoop = (now: number) => {
    draw(now);
    pulseFrame =
      !running && now - pulseAt < PULSE_MS
        ? requestAnimationFrame(pulseLoop)
        : 0;
  };

  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    lost = true;
    cancelAnimationFrame(frame);
    onRunning(false);
  });

  return {
    setLevel(value) {
      level = Math.max(0, Math.min(1, value));
      if (!running) draw(performance.now());
    },
    pulse(x, y) {
      const now = performance.now();
      if (now - pulseAt < MERGE_MS) return;
      pulseAt = now;
      pulseX = x;
      pulseY = y;
      if (!running && !pulseFrame)
        pulseFrame = requestAnimationFrame(pulseLoop);
    },
    setRunning(next) {
      if (lost || next === running) return;
      running = next;
      onRunning(running);
      if (running) frame = requestAnimationFrame(loop);
      else {
        cancelAnimationFrame(frame);
        frame = 0;
        draw(performance.now());
      }
    },
    dispose() {
      running = false;
      cancelAnimationFrame(frame);
      cancelAnimationFrame(pulseFrame);
      observer.disconnect();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
