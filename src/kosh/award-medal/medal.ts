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
  type StageScene,
} from "../stage/gl";
import {
  drawField,
  outline,
  RING,
  room,
  SIZE,
  type MedalFace,
  type MedalShape,
} from "./face";

export interface MedalInput {
  face: MedalFace;
  engraving: string[];
  shape: MedalShape;
  metal: string;
  enamel: [string, string];
  earned: boolean;
}

export interface MedalScene extends StageScene<MedalInput> {
  grab(): void;
  drag(dx: number, dy: number): void;
  /** Let go, turning at `speed` radians per second. It lands on a face. */
  release(speed: number): void;
  flip(direction: number): void;
  /** True while the back faces the viewer. */
  readonly turned: boolean;
}

const VERTEX =
  HEADER +
  `
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec2 aPart;
uniform mat4 uLens;
uniform mat3 uPose;
uniform float uFar;
out vec3 vLocal;
out vec3 vWorld;
out vec3 vNormal;
out vec2 vPart;
void main() {
  vLocal = aPosition;
  vPart = aPart;
  vNormal = aNormal;
  if (aPart.x > 8.0) {
    vWorld = aPosition;
    gl_Position = uLens * vec4(aPosition + vec3(0.0, -1.12, -uFar), 1.0);
    return;
  }
  vWorld = uPose * aPosition;
  gl_Position = uLens * vec4(vWorld + vec3(0.0, 0.12, -uFar), 1.0);
}`;

const FRAGMENT =
  HEADER +
  STUDIO +
  `
in vec3 vLocal;
in vec3 vWorld;
in vec3 vNormal;
in vec2 vPart;
out vec4 outColor;
uniform mat3 uPose;
uniform float uFar;
uniform float uSpread;
uniform vec3 uMetal;
uniform vec3 uInner;
uniform vec3 uOuter;
uniform float uEarned;
uniform float uRing;
uniform sampler2D uFront;
uniform sampler2D uBack;

float field(sampler2D map, vec2 p) { return texture(map, vec2(p.x, -p.y) * 0.5 + 0.5).r; }
vec2 slopeOf(sampler2D map, vec2 p) {
  const float e = 1.9 / ${SIZE.toFixed(1)} * 2.0;
  vec2 g = vec2(field(map, p + vec2(e, 0)) - field(map, p - vec2(e, 0)),
                field(map, p + vec2(0, e)) - field(map, p - vec2(0, e))) / (2.0 * e);
  return g;
}

vec3 metal(vec3 view, vec3 n, float rough) {
  vec3 r = reflect(-view, n);
  float f = pow(clamp(1.0 - dot(view, n), 0.0, 1.0), 5.0);
  return studio(r, rough) * mix(uMetal, vec3(1.0), f * 0.7);
}

// Turned on a lathe: fine rings scatter light across the grooves only, which
// is what draws the two bright wedges on a watch dial.
vec3 brushed(vec3 view, vec3 n, vec3 across, float spread) {
  vec3 c = vec3(0.0);
  for (int i = -3; i <= 3; i++) {
    float k = float(i) / 3.0;
    c += metal(view, normalize(n + across * k * spread), 0.16) * (1.0 - 0.6 * k * k);
  }
  return c / 5.13;
}

void main() {
  if (vPart.x > 8.0) {
    // The shadow narrows as the medal turns edge-on.
    vec2 p = vLocal.xy * vec2(1.0 / (0.28 + 0.72 * uSpread), 7.5);
    float s = exp(-dot(p, p) * 2.4) * 0.24 + exp(-dot(p, p) * 9.0) * 0.12;
    outColor = vec4(vec3(0.012, 0.016, 0.05) * s, s);
    return;
  }
  vec3 view = normalize(vec3(0.0, -0.12, uFar) - vWorld);
  vec2 p = vLocal.xy;
  float r = length(p);
  vec3 radial = uPose * vec3(p / max(r, 1e-4), 0.0);
  vec3 col;

  if (vPart.x < 0.5) {
    // ---- Front: raised metal, and enamel poured between it.
    float d = field(uFront, p);
    vec2 g = slopeOf(uFront, p);
    float aa = fwidth(d) * 0.8 + 0.001;
    float raised = smoothstep(-aa, aa, d);
    vec3 up = uPose * vec3(0.0, 0.0, 1.0);

    // Fine lettering gets a finer bevel, or its two slopes meet in a crease.
    float u = clamp(d / (r < uRing ? 0.021 : 0.0095), 0.0, 1.0);
    float steep = min(1.9, (1.0 - u) / sqrt(max(0.02, 1.0 - (1.0 - u) * (1.0 - u))));
    vec3 mn = normalize(uPose * vec3(-g * steep * 1.05, 1.0));
    vec3 top = metal(view, mn, 0.07);
    top = mix(top, brushed(view, up, radial, 0.34) * 1.12, 0.6 * smoothstep(0.55, 1.0, u));

    // Under the enamel: a guilloche, cut by engine turning. Waving rays fill
    // the centre, straight ones run through the band.
    float angle = atan(p.y, p.x);
    bool centre = r < uRing;
    float wave = centre ? 24.0 : 0.0;
    float rays = angle * (centre ? 48.0 : 72.0) + sin(r * wave) * 1.7;
    vec2 tangent = vec2(-p.y, p.x) / max(r, 1e-4);
    // Rays closer together than a pixel would shimmer, so they fade out.
    float calm = smoothstep(0.9, 0.25, fwidth(r) * 48.0 / max(r, 1e-3)) * smoothstep(0.0, 0.2, r);
    float cut = cos(rays) * calm;
    vec2 tilt = tangent * cut * 0.30 + p / max(r, 1e-4) * cut * cos(r * wave) * (centre ? 0.2 : 0.0);
    vec3 gn = normalize(uPose * vec3(tilt, 1.0));
    vec3 tint = mix(uOuter, uInner, centre ? 1.0 : 0.0);
    vec3 foil = studio(reflect(-view, gn), 0.24);
    float lum = dot(foil, vec3(0.3, 0.5, 0.2));
    vec3 pour = tint * (0.20 + lum * 1.15) + tint * tint * lum * 0.5;

    // The surface of the enamel is flat glass that climbs the metal walls.
    float climb = exp(min(d, 0.0) / 0.006);
    vec3 en = normalize(uPose * vec3(-g * climb * 0.28, 1.0));
    float coat = schlick(dot(view, en), 0.03) * (1.0 - 0.6 * climb);
    vec2 lamp = vec2(-0.45, 0.62) * 0.030;
    float shade = smoothstep(-0.012, 0.022, field(uFront, p + lamp));
    pour *= 1.0 - 0.55 * shade * (1.0 - raised);
    pour *= 1.0 - 0.35 * exp(min(d, 0.0) / 0.02);
    vec3 enamel = pour + studio(reflect(-view, en), 0.03) * coat;

    // Not earned yet: the same blank, before enamel and polish.
    vec3 blank = brushed(view, up, radial, 0.34) * 0.5;
    vec3 dull = mix(blank * vec3(0.30, 0.32, 0.38), brushed(view, mn, radial, 0.3) * 0.42, raised);
    dull *= 1.0 - 0.45 * shade * (1.0 - raised);
    col = mix(dull, mix(enamel, top, raised), uEarned);
    // The wall of the rim shades the edge of the field.
    col *= mix(0.62, 1.0, smoothstep(0.0, 0.05, vPart.y - r));
  } else if (vPart.x < 1.5) {
    // ---- Back: turned metal, engraved.
    vec2 q = vec2(-p.x, p.y);
    float d = field(uBack, q);
    vec2 g = slopeOf(uBack, q) * vec2(-1.0, 1.0);
    float cut = smoothstep(-0.003, 0.004, d);
    vec3 up = uPose * vec3(0.0, 0.0, -1.0);
    float groove = sin(r * 620.0) * 0.012;
    vec3 face = brushed(view, normalize(up + radial * groove), radial, 0.36);
    vec3 wall = normalize(uPose * vec3(g * 1.3 * exp(-max(d, 0.0) / 0.010), -1.0));
    vec3 cutColor = metal(view, wall, 0.2) * 0.34;
    col = mix(face, cutColor, cut) * mix(vec3(0.55, 0.57, 0.62), vec3(1.0), uEarned);
    float lip = smoothstep(0.010, 0.0, abs(d + 0.004)) * max(0.0, dot(normalize(g + 1e-5), normalize(vec2(0.45, -0.62))));
    col += lip * uMetal * 0.5;
    col *= mix(0.62, 1.0, smoothstep(0.0, 0.05, vPart.y - r));
  } else {
    // ---- Rim and edge: polished, with a reeded side like a coin.
    vec3 n = normalize(uPose * normalize(vNormal));
    if (vPart.x > 2.5) {
      vec3 along = uPose * vec3(-vNormal.y, vNormal.x, 0.0);
      n = normalize(n + along * cos(vPart.y * 150.0) * 0.55);
    }
    col = metal(view, n, 0.06) * mix(vec3(0.42, 0.44, 0.50), vec3(1.0), uEarned);
  }
  outColor = vec4(develop(col) + grain(gl_FragCoord.xy), 1.0);
}`;

// ---- The mesh --------------------------------------------------------------

const AROUND = 288;
const LIP = 0.9;
const DEPTH = 0.052;

function build(shape: MedalShape) {
  const data: number[] = [];
  const index: number[] = [];
  const point = (
    x: number,
    y: number,
    z: number,
    n: [number, number, number],
    part: number,
    extra: number,
  ) => data.push(x, y, z, ...n, part, extra) / 8 - 1;

  const ring = Array.from({ length: AROUND + 1 }, (_, i) => {
    const a = (i / AROUND) * Math.PI * 2;
    const r = outline(shape, a);
    const e = 0.004;
    const slope = (outline(shape, a + e) - outline(shape, a - e)) / (2 * e);
    // The outline's normal: the tangent turned a quarter.
    const nx = r * Math.cos(a) + slope * Math.sin(a);
    const ny = r * Math.sin(a) - slope * Math.cos(a);
    const l = Math.hypot(nx, ny);
    return { a, r, x: Math.cos(a), y: Math.sin(a), nx: nx / l, ny: ny / l };
  });

  // The two faces, as fans.
  for (const side of [1, -1]) {
    const part = side > 0 ? 0 : 1;
    const z = side * DEPTH;
    const middle = point(0, 0, z, [0, 0, side], part, LIP);
    const first = data.length / 8;
    ring.forEach((p) =>
      point(p.x * p.r * LIP, p.y * p.r * LIP, z, [0, 0, side], part, p.r * LIP),
    );
    for (let i = 0; i < AROUND; i++)
      index.push(
        middle,
        first + (side > 0 ? i : i + 1),
        first + (side > 0 ? i + 1 : i),
      );
  }

  // The rim, as a profile swept around the outline: up the inner wall, over
  // the lip, down the outside, and the same again underneath.
  const profile: {
    r: number;
    z: number;
    nr: number;
    nz: number;
    part: number;
  }[] = [];
  const half = (1 - LIP) / 2;
  const bend = 14;
  for (let i = 0; i <= bend; i++) {
    const t = (i / bend) * Math.PI;
    const c = Math.cos(t);
    const s = Math.sin(t);
    profile.push({
      r: LIP + half - half * c,
      z: DEPTH + 0.044 * s ** 0.8 - (i === bend ? 0.004 : 0),
      nr: -c,
      nz: s * 1.1 + 0.05,
      part: 2,
    });
  }
  profile.push({ r: 1, z: DEPTH - 0.004, nr: 1, nz: 0, part: 3 });
  const lower = profile.map((p) => ({ ...p, z: -p.z, nz: -p.nz })).reverse();
  const strip = [...profile, ...lower];
  for (let j = 0; j < strip.length - 1; j++) {
    const a = strip[j];
    const b = strip[j + 1];
    if (a.part !== b.part) continue;
    const start = data.length / 8;
    for (const row of [a, b])
      ring.forEach((p) => {
        const l = Math.hypot(row.nr, row.nz);
        point(
          p.x * p.r * row.r,
          p.y * p.r * row.r,
          row.z,
          [(p.nx * row.nr) / l, (p.ny * row.nr) / l, row.nz / l],
          row.part,
          p.a,
        );
      });
    for (let i = 0; i < AROUND; i++) {
      const q = start + i;
      const w = q + AROUND + 1;
      index.push(q, w, q + 1, q + 1, w, w + 1);
    }
  }

  // The shadow it casts on the page.
  const s = data.length / 8;
  for (const [x, y] of [
    [-1.3, -0.3],
    [1.3, -0.3],
    [1.3, 0.3],
    [-1.3, 0.3],
  ])
    point(x, y, 0, [0, 0, 1], 9, 0);
  const solid = index.length;
  index.push(s, s + 1, s + 2, s, s + 2, s + 3);
  return {
    vertices: new Float32Array(data),
    indices: new Uint32Array(index),
    solid,
  };
}

// ---- The scene -------------------------------------------------------------

// A coin seen square-on is a flat circle. Resting a little turned shows the
// edge and gives the metal something to reflect.
const REST_TURN = -0.34;
const REST_TILT = -0.15;
const FAR = 6.6;
const FOV = 0.375;

export async function createMedal(
  canvas: HTMLCanvasElement,
  input: MedalInput,
  wake: () => void,
): Promise<MedalScene | null> {
  const context = getContext(canvas);
  if (!context) return null;
  const gl = context;
  const built = await buildProgram(gl, VERTEX, FRAGMENT);
  if (!built) return null;
  const program = built;

  const vao = gl.createVertexArray();
  const vertexBuffer = gl.createBuffer();
  const indexBuffer = gl.createBuffer();
  let mesh = { solid: 0, total: 0 };
  function setShape(shape: MedalShape) {
    const next = build(shape);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vertexBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, next.vertices, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, indexBuffer);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, next.indices, gl.STATIC_DRAW);
    [3, 3, 2].reduce((offset, size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 32, offset * 4);
      return offset + size;
    }, 0);
    mesh = { solid: next.solid, total: next.indices.length };
  }

  const maps = [gl.createTexture(), gl.createTexture()];
  function setField(slot: 0 | 1, field: Float32Array) {
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(gl.TEXTURE_2D, maps[slot]);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.R16F,
      SIZE,
      SIZE,
      0,
      gl.RED,
      gl.FLOAT,
      field,
    );
    for (const [key, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, key, value);
  }

  // Only the sides whose wording changed are struck again.
  interface Blank {
    input: MedalInput;
    front?: Float32Array;
    back?: Float32Array;
  }
  const same = (a: unknown, b: unknown) =>
    JSON.stringify(a) === JSON.stringify(b);
  // The lettering is struck in whatever font the page gives this element.
  const family = getComputedStyle(canvas).fontFamily || "system-ui";
  async function strike(next: MedalInput, from?: MedalInput): Promise<Blank> {
    const front =
      !from || !same([next.face, next.shape], [from.face, from.shape]);
    const back = !from || !same(next.engraving, from.engraving);
    return {
      input: next,
      front: front
        ? await drawField({ front: next.face, shape: next.shape }, family)
        : undefined,
      back: back
        ? await drawField({ back: next.engraving }, family)
        : undefined,
    };
  }
  let worn = input;
  let asked = input;
  let waiting: Blank | null = null;
  function wear(blank: Blank, first = false) {
    if (blank.front) setField(0, blank.front);
    if (blank.back) setField(1, blank.back);
    if (first || blank.input.shape !== worn.shape) setShape(blank.input.shape);
    worn = blank.input;
  }
  wear(await strike(input), true);
  let gone = false;
  // A new face is being struck: not at rest yet, though nothing moves.
  let busy = false;

  const turn = spring(REST_TURN);
  const tilt = spring(REST_TILT);
  let held = false;
  let loose = 0;

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  function draw() {
    program.use();
    gl.bindVertexArray(vao);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const at = program.at;
    gl.uniformMatrix4fv(
      at("uLens"),
      false,
      perspective(FOV, canvas.width / canvas.height),
    );
    gl.uniformMatrix3fv(at("uPose"), false, rotation(turn.value, tilt.value));
    gl.uniform1f(at("uFar"), FAR);
    gl.uniform1f(at("uSpread"), Math.abs(Math.cos(turn.value)));
    gl.uniform3f(
      at("uMetal"),
      ...toLinear(worn.earned ? worn.metal : "#c3c8d4"),
    );
    gl.uniform1f(at("uRing"), RING * room(worn.shape));
    gl.uniform3f(at("uInner"), ...toLinear(worn.enamel[0]));
    gl.uniform3f(at("uOuter"), ...toLinear(worn.enamel[1]));
    gl.uniform1f(at("uEarned"), worn.earned ? 1 : 0);
    maps.forEach((map, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, map);
      gl.uniform1i(at(i ? "uBack" : "uFront"), i);
    });
    gl.depthMask(false);
    gl.drawElements(
      gl.TRIANGLES,
      mesh.total - mesh.solid,
      gl.UNSIGNED_INT,
      mesh.solid * 4,
    );
    gl.depthMask(true);
    gl.drawElements(gl.TRIANGLES, mesh.solid, gl.UNSIGNED_INT, 0);
  }

  /** The nearest resting angle: front or back, whichever is closest. */
  const land = (angle: number) =>
    Math.round((angle - REST_TURN) / Math.PI) * Math.PI + REST_TURN;

  return {
    get turned() {
      return Math.abs(Math.round((turn.to - REST_TURN) / Math.PI)) % 2 === 1;
    },
    update(next) {
      if (same(next, asked)) return;
      asked = next;
      busy = true;
      void strike(next, worn).then((blank) => {
        // A newer change overtook this one while it was being struck.
        if (gone || asked !== next) return;
        busy = false;
        waiting = blank;
        // Two full turns for a medal just earned, one for new wording. The
        // swap happens edge-on, where neither face can be seen.
        const front =
          Math.ceil((turn.to - REST_TURN) / (Math.PI * 2) - 0.01) *
            Math.PI *
            2 +
          REST_TURN;
        const won = next.earned && !worn.earned;
        turn.to = front + Math.PI * (won ? 4 : 2);
        loose = won ? 1.5 : 1;
        wake();
      });
    },
    grab() {
      held = true;
      turn.velocity = tilt.velocity = 0;
      turn.to = turn.value;
      if (waiting) {
        wear(waiting);
        waiting = null;
      }
    },
    drag(dx, dy) {
      turn.value = turn.to = turn.value + dx * 0.0095;
      tilt.value = tilt.to = Math.max(
        -0.7,
        Math.min(0.75, tilt.value + dy * 0.006),
      );
    },
    release(speed) {
      held = false;
      turn.velocity = Math.max(-26, Math.min(26, speed));
      turn.to = land(turn.value + turn.velocity * 0.32);
      tilt.to = REST_TILT;
      loose = Math.min(1, Math.abs(turn.velocity) / 10);
    },
    flip(direction) {
      turn.to = land(turn.to) + direction * Math.PI;
      loose = 0.5;
    },
    resize(width, height) {
      gl.viewport(0, 0, width, height);
    },
    frame(dt) {
      if (!held) {
        // A long spin runs on a softer spring, so it has weight.
        const stiffness = 62 - loose * 30;
        const damping = 11.5 - loose * 3.4;
        const before = turn.value;
        const spinning = stepSpring(turn, dt, stiffness, damping, 0.0008);
        const tilting = stepSpring(tilt, dt, 80, 11, 0.0008);
        if (waiting) {
          const edge = (a: number) => Math.floor((a - Math.PI / 2) / Math.PI);
          if (edge(before) !== edge(turn.value) || !spinning) {
            wear(waiting);
            waiting = null;
          }
        }
        draw();
        return spinning || tilting || busy;
      }
      draw();
      return busy;
    },
    dispose() {
      gone = true;
      program.dispose();
      maps.forEach((map) => gl.deleteTexture(map));
      gl.deleteBuffer(vertexBuffer);
      gl.deleteBuffer(indexBuffer);
      gl.deleteVertexArray(vao);
    },
  };
}
