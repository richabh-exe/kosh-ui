import {
  buildProgram,
  getContext,
  HEADER,
  perspective,
  rotation,
  spring,
  stepSpring,
  STUDIO,
  toLinear,
  type Spring,
  type StageScene,
} from "../stage/gl";
import { inflate, STRIDE, type Glyph } from "./glyph";

export interface BalloonsInput {
  text: string;
  /** One colour, or several to take turns. */
  colors: string[];
}

export interface BalloonsScene extends StageScene<BalloonsInput> {
  /** A hand passing through. Position and speed in canvas halves (-1 to 1). */
  nudge(x: number, y: number, dx: number, dy: number): void;
}

const VERTEX =
  HEADER +
  `
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec2 aSlope;
layout(location = 2) in vec3 aSeam;
uniform mat4 uLens;
uniform mat3 uPose;
uniform vec3 uOffset;
uniform vec3 uScale;
uniform float uSide;
out vec3 vWorld;
out vec3 vShape;
out vec3 vSeam;
void main() {
  vShape = vec3(aSlope, aPosition.z);
  vSeam = aSeam;
  vec3 p = vec3(aPosition.xy, aPosition.z * uSide * uScale.z);
  // The welded strip is never quite flat.
  if (aSeam.z > 0.5) p.z += sin(aSeam.y * 0.5) * 0.006 * aSeam.x;
  vWorld = uPose * (p * vec3(uScale.xy, 1.0)) + uOffset;
  gl_Position = uLens * vec4(vWorld, 1.0);
}`;

const FRAGMENT =
  HEADER +
  STUDIO +
  `
in vec3 vWorld;
in vec3 vShape;
in vec3 vSeam;
out vec4 outColor;
uniform mat3 uPose;
uniform vec3 uScale;
uniform float uSide;
uniform vec3 uFoil;
uniform float uSlack;
uniform float uFade;

void main() {
  vec3 view = normalize(-vWorld);
  vec3 n;
  float shade = 1.0;
  if (vSeam.z > 0.5) {
    // The weld: crimped flat, with ridges across it.
    n = vec3(-vShape.y, vShape.x, 0.0) * cos(vSeam.y * 2.0) * 0.26 + vec3(vShape.xy * 0.25, 1.0);
    shade = mix(0.66, 0.92, vSeam.x);
  } else {
    // z*z = film, so the surface normal needs no square root at the seam,
    // where the height falls off vertically.
    n = vec3(-vShape.xy, 2.0 * vShape.z / uScale.z);
    float steep = length(vShape.xy) + 1e-4;
    vec2 across = vec2(-vShape.y, vShape.x) / steep;
    n = normalize(n);
    // Pleats: a flat sheet pulled round a curve gathers at its edge.
    float near = exp(-vSeam.x * 15.0) * smoothstep(0.0, 0.012, vSeam.x);
    float uneven = 0.55 + 0.3 * sin(vSeam.y * 0.29 + 1.0) + 0.25 * sin(vSeam.y * 0.61);
    float fold = (cos(vSeam.y) + 0.5 * cos(vSeam.y * 2.0 + 0.8)) * uneven;
    n.xy += across * fold * near * (0.34 + uSlack * 0.5);
    // Long, shallow dents across the body, deeper when it is half full.
    vec2 q = vShape.xy * 1.7 + vWorld.xy * 2.0;
    n.xy += vec2(sin(q.y * 5.0 + q.x * 2.0), cos(q.x * 4.4 - q.y * 3.0)) * (0.018 + uSlack * 0.2);
    shade = 1.0 - 0.42 * exp(-vSeam.x * 34.0);
  }
  n.z *= uSide;
  n = normalize(uPose * n);
  if (dot(n, view) < 0.0) n = reflect(n, view);
  vec3 r = reflect(-view, n);
  float f = pow(clamp(1.0 - dot(view, n), 0.0, 1.0), 5.0);
  vec3 col = studio(r, 0.035) * 0.72 + studio(r, 0.45) * 0.42;
  col *= mix(uFoil, vec3(1.0), f * 0.55) * shade;
  outColor = vec4(develop(col) + grain(gl_FragCoord.xy), 1.0) * uFade;
}`;

const RIBBON_VERTEX =
  HEADER +
  `
uniform mat4 uLens;
uniform vec3 uFrom;
uniform vec3 uTo;
uniform vec2 uSway;
uniform float uWide;
out float vTurn;
out float vEdge;
void main() {
  float t = float(gl_VertexID / 2) / 47.0;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  vec3 p = mix(uFrom, uTo, vec3(t * t * (1.6 - 0.6 * t), t, t));
  float curl = t * 15.0 + uSway.y;
  p.x += sin(curl) * 0.028 * smoothstep(0.0, 0.3, t) + uSway.x * t * (1.0 - t) * 2.0;
  p.z += cos(curl) * 0.05 * t;
  vTurn = cos(curl);
  vEdge = side;
  p.x += side * uWide * (0.35 + 0.65 * abs(vTurn));
  gl_Position = uLens * vec4(p, 1.0);
}`;

const RIBBON_FRAGMENT =
  HEADER +
  STUDIO +
  `
in float vTurn;
in float vEdge;
out vec4 outColor;
uniform vec3 uFoil;
uniform float uFade;
void main() {
  vec3 col = uFoil * (0.30 + 0.62 * abs(vTurn) + 0.5 * pow(abs(vTurn), 12.0));
  float a = uFade * smoothstep(1.0, 0.7, abs(vEdge));
  outColor = vec4(develop(col) * a, a);
}`;

interface Shape {
  glyph: Glyph;
  vao: WebGLVertexArrayObject;
  buffers: WebGLBuffer[];
}

interface Balloon {
  key: string;
  character: string;
  shape: Shape;
  color: number;
  x: Spring;
  y: Spring;
  z: number;
  roll: Spring;
  turn: Spring;
  tilt: Spring;
  gas: Spring;
  scale: Spring;
  /** Seconds since it was let go, or -1 while it is held. */
  loose: number;
  delay: number;
  phase: number;
}

const FAR = 7;
const FOV = 0.42;
const HALF = Math.tan(FOV / 2) * FAR;

export async function createBalloons(
  canvas: HTMLCanvasElement,
  input: BalloonsInput,
  wake: () => void,
): Promise<BalloonsScene | null> {
  const context = getContext(canvas);
  if (!context) return null;
  const gl = context;
  const [foilProgram, ribbonProgram] = await Promise.all([
    buildProgram(gl, VERTEX, FRAGMENT),
    buildProgram(gl, RIBBON_VERTEX, RIBBON_FRAGMENT),
  ]);
  if (!foilProgram || !ribbonProgram) return null;
  const foil = foilProgram;
  const ribbon = ribbonProgram;
  const bare = gl.createVertexArray();
  let gone = false;
  // New balloons are being cut: not at rest yet, though nothing moves.
  let busy = false;

  // Any font works: the balloon is grown from the outline it draws.
  const family = getComputedStyle(canvas).fontFamily || "system-ui";
  const shapes = new Map<string, Promise<Shape | null>>();
  function shapeOf(character: string) {
    let shape = shapes.get(character);
    if (!shape) {
      shape = inflate(character, family).then((glyph) => {
        if (!glyph || gone) return null;
        const vao = gl.createVertexArray();
        const buffers = [gl.createBuffer(), gl.createBuffer()];
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
        gl.bufferData(gl.ARRAY_BUFFER, glyph.vertices, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1]);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, glyph.indices, gl.STATIC_DRAW);
        [3, 2, 3].reduce((offset, size, i) => {
          gl.enableVertexAttribArray(i);
          gl.vertexAttribPointer(
            i,
            size,
            gl.FLOAT,
            false,
            STRIDE * 4,
            offset * 4,
          );
          return offset + size;
        }, 0);
        gl.bindVertexArray(null);
        return { glyph, vao, buffers };
      });
      shapes.set(character, shape);
    }
    return shape;
  }

  let aspect = canvas.width / Math.max(1, canvas.height);
  let colors = input.colors.map(toLinear);
  let balloons: Balloon[] = [];
  let shown = "";
  let asked = input;
  let time = 0;
  let calm = 0;

  // Fixed per place, so a number looks the same every time it is drawn.
  const jitter = (i: number, salt: number) => {
    const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
    return s - Math.floor(s) - 0.5;
  };

  /** Where every character hangs, and how big the line can be. */
  function layout(line: { shape: Shape }[]) {
    const gap = 0.07;
    const widths = line.map(({ shape }) => shape.glyph.advance + gap);
    const total = widths.reduce((a, b) => a + b, -gap);
    const scale = Math.min(
      (HALF * 2 * aspect * 0.9) / Math.max(0.6, total),
      HALF * 2 * 0.56,
    );
    let x = (-total / 2) * scale;
    return line.map((_, i) => {
      const middle = x + ((widths[i] - gap) / 2) * scale;
      x += widths[i] * scale;
      return { x: middle, y: HALF * 0.17 + jitter(i, 1) * 0.12 * scale, scale };
    });
  }

  function arrange(jump = false) {
    const held = balloons.filter((b) => b.loose < 0);
    layout(held).forEach((place, i) => {
      const b = held[i];
      b.x.to = place.x;
      b.y.to = place.y;
      b.scale.to = place.scale;
      if (jump) {
        b.x.value = place.x;
        b.y.value = place.y;
        b.scale.value = place.scale;
      }
    });
  }

  async function write(next: BalloonsInput, first = false) {
    const characters = [...next.text].slice(0, 12);
    const built = await Promise.all(characters.map(shapeOf));
    if (gone || asked !== next) return;
    busy = false;
    const count = characters.length;
    const kept = new Set<Balloon>();
    const line = characters.flatMap((character, i): Balloon[] => {
      const shape = built[i];
      if (!shape) return [];
      // Keyed from the right, as numbers are read: 1,099 to 1,100 keeps its
      // first two characters and changes the rest.
      const key = String(count - i);
      const old = balloons.find(
        (b) => b.loose < 0 && b.key === key && b.character === character,
      );
      if (old && old.shape === shape) {
        kept.add(old);
        return [old];
      }
      return [
        {
          key,
          character,
          shape,
          color: i,
          x: spring(0),
          y: spring(0),
          z: jitter(i, 2) * 0.25,
          roll: spring(jitter(i, 3) * 0.2),
          turn: spring(jitter(i, 4) * 0.36),
          tilt: spring(jitter(i, 5) * 0.12 - 0.05),
          gas: spring(first ? 1 : 0),
          scale: spring(1),
          loose: -1,
          delay: first ? 0 : (balloons.length ? 0.34 : 0.05) + i * 0.06,
          phase: jitter(i, 6) * 6,
        },
      ];
    });
    const released = balloons.filter((b) => !kept.has(b));
    released.forEach((b, i) => {
      if (b.loose >= 0) return;
      b.loose = 0;
      b.delay = i * 0.04;
      b.y.velocity = 0.6;
      b.roll.velocity = jitter(i, 7) * 5;
      b.turn.velocity = jitter(i, 8) * 5;
    });
    balloons = [...released, ...line];
    const places = layout(line);
    line.forEach((b, i) => {
      if (kept.has(b)) return;
      b.x = spring(places[i].x);
      b.y = spring(places[i].y - (first ? 0 : 0.22));
      b.y.to = places[i].y;
      b.scale = spring(places[i].scale);
      if (!first) {
        b.gas.to = 1;
        b.roll.velocity = jitter(i, 9) * 4;
      }
    });
    arrange(first);
    shown = next.text;
    calm = first ? 0 : 1;
    wake();
  }
  await write(input, true);
  if (gone) return null;

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  function draw() {
    const lens = perspective(FOV, aspect);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const sorted = [...balloons].sort((a, b) => a.z - b.z);

    ribbon.use();
    gl.bindVertexArray(bare);
    gl.uniformMatrix4fv(ribbon.at("uLens"), false, lens);
    for (const b of sorted) {
      if (!b.shape.glyph.indices.length || b.gas.value < 0.05) continue;
      const s = b.scale.value;
      const [tx, ty] = b.shape.glyph.tail;
      const c = Math.cos(b.roll.value);
      const n = Math.sin(b.roll.value);
      const grow = 0.55 + 0.45 * Math.min(1, b.gas.value);
      const x = b.x.value + (tx * c - ty * n) * s * grow;
      const y = b.y.value + (tx * n + ty * c) * s * grow - 0.02 * s;
      const drop = b.loose >= 0 ? y - s * 0.9 : -HALF * 1.06;
      gl.uniform3f(ribbon.at("uFrom"), x, y, b.z - FAR);
      gl.uniform3f(ribbon.at("uTo"), x * 0.82, drop, b.z - FAR);
      gl.uniform2f(
        ribbon.at("uSway"),
        -b.x.velocity * 0.18,
        b.phase + b.x.value * 2,
      );
      gl.uniform1f(ribbon.at("uWide"), 0.011 * Math.sqrt(s));
      gl.uniform3f(ribbon.at("uFoil"), ...colors[b.color % colors.length]);
      gl.uniform1f(
        ribbon.at("uFade"),
        Math.min(1, b.gas.value * 1.4) * fade(b),
      );
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 96);
    }

    foil.use();
    gl.uniformMatrix4fv(foil.at("uLens"), false, lens);
    for (const b of sorted) {
      const gas = Math.max(0, b.gas.value);
      if (gas < 0.02 || !b.shape.glyph.indices.length) continue;
      const s = b.scale.value * (0.55 + 0.45 * Math.min(1.06, gas));
      gl.bindVertexArray(b.shape.vao);
      gl.uniformMatrix3fv(
        foil.at("uPose"),
        false,
        rotation(b.turn.value, b.tilt.value, b.roll.value),
      );
      gl.uniform3f(foil.at("uOffset"), b.x.value, b.y.value, b.z - FAR);
      gl.uniform3f(foil.at("uScale"), s, s, s * (0.06 + 0.86 * gas));
      gl.uniform1f(foil.at("uSlack"), Math.max(0, 1 - gas));
      gl.uniform3f(foil.at("uFoil"), ...colors[b.color % colors.length]);
      gl.uniform1f(foil.at("uFade"), fade(b));
      for (const side of [-1, 1]) {
        gl.uniform1f(foil.at("uSide"), side);
        gl.drawElements(
          gl.TRIANGLES,
          b.shape.glyph.indices.length,
          gl.UNSIGNED_INT,
          0,
        );
      }
    }
  }
  const fade = (b: Balloon) =>
    b.loose < 0 ? 1 : Math.max(0, Math.min(1, (2.1 - b.loose) * 2));

  return {
    update(next) {
      if (JSON.stringify(next) === JSON.stringify(asked)) return;
      asked = next;
      colors = next.colors.map(toLinear);
      busy = next.text !== shown;
      if (busy) void write(next);
    },
    nudge(px, py, dx, dy) {
      const x = px * HALF * aspect;
      const y = py * HALF;
      for (const b of balloons) {
        if (b.loose >= 0) continue;
        const s = b.scale.value;
        const near =
          Math.hypot(x - b.x.value, (y - b.y.value) * 0.7) / (s * 0.5);
        if (near > 1) continue;
        const force = 1 - near * near;
        b.x.velocity += dx * force * 9;
        b.y.velocity += dy * force * 7;
        // Hit off centre, it spins.
        b.roll.velocity +=
          ((dx * (y - b.y.value) - dy * (x - b.x.value)) / s) * -14 * force;
        b.turn.velocity += dx * force * 10;
        b.tilt.velocity -= dy * force * 8;
        calm = 1;
      }
    },
    resize(width, height) {
      gl.viewport(0, 0, width, height);
      aspect = width / Math.max(1, height);
      arrange(true);
    },
    frame(dt) {
      time += dt;
      calm = calm < 0.02 ? 0 : calm * Math.exp(-dt * 1.3);
      let moving = calm > 0;
      for (const b of balloons) {
        if (b.delay > 0) {
          b.delay -= dt;
          moving = true;
          continue;
        }
        if (b.loose >= 0) {
          // Let go: it accelerates up, then drifts at a steady speed.
          b.loose += dt;
          b.z += dt * 2.4;
          b.y.velocity += (5.2 - b.y.velocity) * dt * 2.6;
          b.y.value += b.y.velocity * dt;
          b.x.velocity += Math.sin(time * 3 + b.phase) * dt * 0.8;
          b.x.value += b.x.velocity * dt;
          b.roll.value += b.roll.velocity * dt * 0.5;
          b.turn.value += b.turn.velocity * dt * 0.5;
          moving = true;
          continue;
        }
        const step = [
          stepSpring(b.x, dt, 46, 4.2, 0.001),
          stepSpring(b.y, dt, 40, 4, 0.001),
          stepSpring(b.scale, dt, 90, 15, 0.001),
          stepSpring(b.roll, dt, 34, 3.6, 0.001),
          stepSpring(b.turn, dt, 26, 3.4, 0.001),
          stepSpring(b.tilt, dt, 30, 3.8, 0.001),
          stepSpring(b.gas, dt, 120, 13, 0.001),
        ];
        // Neighbours stir each other for a moment after a change.
        if (calm) {
          b.x.velocity += Math.sin(time * 1.9 + b.phase) * dt * 0.22 * calm;
          b.y.velocity += Math.cos(time * 1.6 + b.phase * 2) * dt * 0.3 * calm;
        }
        if (step.some(Boolean)) moving = true;
      }
      balloons = balloons.filter((b) => b.loose < 2.1);
      draw();
      return moving || busy;
    },
    dispose() {
      gone = true;
      foil.dispose();
      ribbon.dispose();
      gl.deleteVertexArray(bare);
      for (const shape of shapes.values())
        void shape.then((s) => {
          if (!s) return;
          gl.deleteVertexArray(s.vao);
          s.buffers.forEach((buffer) => gl.deleteBuffer(buffer));
        });
    },
  };
}
