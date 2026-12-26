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
  DEEP,
  EYE,
  FAR,
  fieldOfView,
  project,
  REST,
  spanOf,
  survey,
  TALL,
  TILT,
} from "./land";

export interface TerrainInput {
  /** Rows of values, back row first. */
  values: number[][];
  min: number;
  max: number;
  /** Lowest colour first. Two or more. */
  colors: string[];
  /** The body of the block, under the surface. */
  base: string;
}

export interface TerrainScene extends StageScene<TerrainInput> {
  grab(): void;
  drag(dx: number, dy: number): void;
  release(speed: number): void;
  turn(by: number): void;
  /** Ring a data point, or none. */
  mark(point: [number, number] | null): void;
  /** Which data point is under a canvas position (-1 to 1)? */
  pick(x: number, y: number): [number, number] | null;
  /** Where a data point is on the canvas, 0 to 1 from the top left. */
  place(row: number, column: number): { x: number; y: number };
}

// Points per side of the drawn surface. The data is read through a smooth
// curve that still passes exactly through every value.
const N = 144;

const VERTEX =
  HEADER +
  `
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aSide;
uniform mat4 uLens;
uniform mat3 uPose;
uniform vec3 uEye;
uniform vec2 uSpan;
uniform sampler2D uLand;
out vec3 vLocal;
out vec3 vSide;
out vec3 vWorld;
void main() {
  vec2 uv = aPosition.xz;
  float h = textureLod(uLand, uv, 0.0).r * ${TALL.toFixed(2)};
  float y = aPosition.y > 0.5 ? h : (aPosition.y > -1.5 ? -${DEEP.toFixed(2)} : -${(DEEP + 0.004).toFixed(3)});
  vec2 at = (uv * 2.0 - 1.0) * uSpan;
  if (aPosition.y < -1.5) at *= 1.55;
  vLocal = vec3(at.x, y, at.y);
  vSide = aSide;
  vWorld = uPose * vLocal;
  gl_Position = uLens * vec4(vWorld - uEye, 1.0);
}`;

const FRAGMENT =
  HEADER +
  STUDIO +
  `
in vec3 vLocal;
in vec3 vSide;
in vec3 vWorld;
out vec4 outColor;
uniform mat3 uPose;
uniform vec3 uEye;
uniform vec2 uSpan;
uniform sampler2D uLand;
uniform sampler2D uRamp;
uniform vec3 uBase;
uniform vec4 uMark;
uniform vec2 uCells;

vec2 toMap(vec2 at) { return at / uSpan * 0.5 + 0.5; }
float land(vec2 at) { return texture(uLand, toMap(at)).r * ${TALL.toFixed(2)}; }

// Walk toward the lamp and see how much ground is in the way. Tracking the
// closest near miss makes the edge of the shadow soft.
float sunlight(vec3 p, vec3 sun) {
  float lit = 1.0;
  float t = 0.02;
  for (int i = 0; i < 22; i++) {
    vec3 q = p + sun * t;
    if (q.y > ${TALL.toFixed(2)} * 1.05 || any(greaterThan(abs(q.xz), uSpan))) break;
    float clear = q.y - land(q.xz);
    lit = min(lit, 0.5 + 0.5 * clear / (0.09 * t + 0.004));
    if (lit <= 0.0) break;
    t += clamp(clear * 0.7, 0.018, 0.09);
  }
  lit = clamp(lit, 0.0, 1.0);
  return lit * lit * (3.0 - 2.0 * lit);
}

void main() {
  vec3 sun = normalize(transpose(uPose) * normalize(vec3(-0.62, 0.72, 0.38)));
  vec3 view = normalize(transpose(uPose) * normalize(uEye - vWorld));

  if (vSide.y < -0.5) {
    // The shadow of the block on the table.
    vec2 q = abs(vLocal.xz) - uSpan * 0.97;
    float gap = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0);
    float s = 0.30 * exp(-max(gap, 0.0) * 13.0) + 0.14 * exp(-max(gap, 0.0) * 3.6);
    s *= smoothstep(1.55, 1.1, max(abs(vLocal.x) / uSpan.x, abs(vLocal.z) / uSpan.y));
    outColor = vec4(vec3(0.012, 0.016, 0.05) * s, s);
    return;
  }

  float h = vLocal.y / ${TALL.toFixed(2)};
  vec3 col;
  if (vSide.y > 0.5) {
    const float e = 1.0 / ${N.toFixed(1)};
    vec2 m = toMap(vLocal.xz);
    float hx = texture(uLand, m + vec2(e, 0)).r - texture(uLand, m - vec2(e, 0)).r;
    float hz = texture(uLand, m + vec2(0, e)).r - texture(uLand, m - vec2(0, e)).r;
    vec3 n = normalize(vec3(-hx * ${TALL.toFixed(2)} / (4.0 * e * uSpan.x), 1.0, -hz * ${TALL.toFixed(2)} / (4.0 * e * uSpan.y)));

    // Hollows see less of the sky than peaks do.
    float around = 0.0;
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.785398;
      vec2 o = vec2(cos(a), sin(a)) * (i % 2 == 0 ? 0.10 : 0.19);
      around += max(0.0, land(clamp(vLocal.xz + o, -uSpan, uSpan)) - vLocal.y);
    }
    float open = 1.0 / (1.0 + around * 1.15);

    vec3 paint = texture(uRamp, vec2(clamp(h, 0.0, 1.0) * 0.98 + 0.01, 0.5)).rgb;
    float lamp = max(0.0, dot(n, sun));
    float lit = lamp > 0.0 ? sunlight(vLocal + n * 0.006, sun) : 0.0;
    vec3 sky = mix(vec3(0.30, 0.30, 0.36), vec3(0.62, 0.70, 0.88), n.y * 0.5 + 0.5);
    col = paint * (sky * open * 0.62 + vec3(1.9, 1.78, 1.62) * lamp * lit * 0.62);
    // A satin finish, like a milled and lacquered model.
    vec3 r = uPose * reflect(-view, n);
    col += studio(r, 0.5) * schlick(dot(view, n), 0.035) * open * (0.35 + 0.65 * lit) * 0.8;

    // Contour lines: every tenth of the range, each fifth heavier.
    float level = h * 10.0;
    float w = fwidth(level);
    float line = abs(fract(level + 0.5) - 0.5) / max(w, 1e-4);
    float strong = step(abs(mod(floor(level + 0.5), 5.0)), 0.5);
    float ink = smoothstep(1.3, 0.3, line / (0.8 + 0.7 * strong)) * smoothstep(0.5, 0.18, w);
    col *= 1.0 - ink * (0.22 + 0.2 * strong);

    // The rows and columns of the data, barely there.
    vec2 grid = m * (uCells - 1.0);
    vec2 gw = fwidth(grid);
    vec2 g2 = abs(fract(grid + 0.5) - 0.5) / max(gw, vec2(1e-4));
    col *= 1.0 - 0.07 * smoothstep(1.2, 0.2, min(g2.x, g2.y));

    // The point in hand: a ring that lies on the ground.
    float ring = length(vLocal.xz - uMark.xy);
    float rw = fwidth(ring) + 0.001;
    float mark = smoothstep(rw * 1.5, 0.0, abs(ring - 0.052) - 0.006) + smoothstep(rw, -rw, ring - 0.017);
    col = mix(col, vec3(1.05), clamp(mark, 0.0, 1.0) * uMark.w);
    col *= 1.0 - 0.35 * uMark.w * smoothstep(0.12, 0.05, ring) * (1.0 - clamp(mark, 0.0, 1.0));
  } else {
    // The cut sides, layered like the ground they stand for.
    vec3 n = vec3(vSide.x, 0.0, vSide.z);
    float top = land(vLocal.xz);
    float deep = (top - vLocal.y);
    vec3 paint = texture(uRamp, vec2(clamp(top / ${TALL.toFixed(2)}, 0.0, 1.0) * 0.98 + 0.01, 0.5)).rgb;
    vec3 body = mix(uBase, uBase * 0.72, smoothstep(0.0, 0.7, deep));
    body = mix(paint * 0.9, body, smoothstep(0.010, 0.020, deep));
    float level = h * 10.0;
    float line = abs(fract(level + 0.5) - 0.5) / fwidth(level);
    body *= 1.0 - 0.10 * smoothstep(1.2, 0.2, line);
    float lamp = max(0.0, dot(n, sun));
    vec3 r = uPose * reflect(-view, n);
    col = body * (vec3(0.50, 0.54, 0.64) + vec3(1.2, 1.12, 1.02) * lamp * 0.75);
    col += studio(r, 0.6) * schlick(dot(view, n), 0.03) * 0.5;
    col *= mix(0.72, 1.0, smoothstep(-${DEEP.toFixed(2)}, 0.05, vLocal.y));
  }
  outColor = vec4(develop(col) + grain(gl_FragCoord.xy), 1.0);
}`;

function build() {
  const vertices: number[] = [];
  const indices: number[] = [];
  const add = (
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
  ) => vertices.push(x, y, z, sx, sy, sz) / 6 - 1;
  const quad = (a: number, b: number, c: number, d: number) =>
    indices.push(a, b, c, c, b, d);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) add(i / (N - 1), 1, j / (N - 1), 0, 1, 0);
  for (let j = 0; j < N - 1; j++)
    for (let i = 0; i < N - 1; i++) {
      const a = j * N + i;
      quad(a, a + N, a + 1, a + N + 1);
    }
  for (const [sx, sz] of [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ]) {
    let last = -1;
    for (let i = 0; i < N; i++) {
      const t = i / (N - 1);
      const x = sx ? (sx + 1) / 2 : t;
      const z = sz ? (sz + 1) / 2 : t;
      const top = add(x, 1, z, sx, 0, sz);
      add(x, -1, z, sx, 0, sz);
      if (last >= 0) quad(last, last + 1, top, top + 1);
      last = top;
    }
  }
  const floor = [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
  ].map(([x, z]) => add(x, -2, z, 0, -1, 0));
  const solid = indices.length;
  quad(floor[0], floor[1], floor[2], floor[3]);
  return {
    vertices: new Float32Array(vertices),
    indices: new Uint32Array(indices),
    solid,
  };
}

export async function createTerrain(
  canvas: HTMLCanvasElement,
  input: TerrainInput,
): Promise<TerrainScene | null> {
  const context = getContext(canvas);
  if (!context) return null;
  const gl = context;
  const built = await buildProgram(gl, VERTEX, FRAGMENT);
  if (!built) return null;
  const program = built;
  const mesh = build();
  const vao = gl.createVertexArray();
  const buffers = [gl.createBuffer(), gl.createBuffer()];
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0]);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buffers[1]);
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  for (const i of [0, 1]) {
    gl.enableVertexAttribArray(i);
    gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
  }
  const maps = [gl.createTexture(), gl.createTexture()];
  maps.forEach((map, i) => {
    gl.activeTexture(gl.TEXTURE0 + i);
    gl.bindTexture(gl.TEXTURE_2D, map);
    for (const [key, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ])
      gl.texParameteri(gl.TEXTURE_2D, key, value);
  });

  // Every point of the ground is its own spring, so new data can arrive
  // while the last change is still moving.
  let goal = survey(input.values, input.min, input.max, N, N);
  const land = goal.slice();
  const speed = new Float32Array(land.length);
  let shifting = false;
  const linear = new Float32Array(N * N);
  function upload() {
    // Texel centres line up with vertices.
    linear.set(land);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, maps[0]);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, N, N, 0, gl.RED, gl.FLOAT, linear);
  }
  function paint(colors: string[]) {
    const stops = colors.map(toLinear);
    const wide = 128;
    const ramp = new Float32Array(wide * 4);
    for (let i = 0; i < wide; i++) {
      const x = (i / (wide - 1)) * (stops.length - 1);
      const k = Math.min(Math.max(0, stops.length - 2), Math.floor(x));
      const a = stops[k];
      const b = stops[Math.min(stops.length - 1, k + 1)];
      // Blend in a perceptual space, or the middle of a ramp goes muddy.
      for (let c = 0; c < 3; c++)
        ramp[i * 4 + c] =
          (Math.cbrt(a[c]) + (Math.cbrt(b[c]) - Math.cbrt(a[c])) * (x - k)) **
          3;
      ramp[i * 4 + 3] = 1;
    }
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, maps[1]);
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA16F,
      wide,
      1,
      0,
      gl.RGBA,
      gl.FLOAT,
      ramp,
    );
  }
  upload();
  paint(input.colors);

  let shown = input;
  const cells = () => [
    Math.max(2, ...shown.values.map((row) => row.length)),
    Math.max(2, shown.values.length),
  ];
  const span = () => {
    const [columns, rows] = cells();
    return spanOf(rows, columns);
  };
  const spin = spring(REST);
  const tilt = spring(TILT);
  const mark = spring(0);
  const markX = spring(0);
  const markZ = spring(0);
  let held = false;
  let aspect = canvas.width / Math.max(1, canvas.height);
  const reach = () => fieldOfView(aspect);

  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  const spot = (row: number, column: number) => {
    const [columns, rows] = cells();
    const [w, d] = span();
    return [
      ((column / Math.max(1, columns - 1)) * 2 - 1) * w,
      ((row / Math.max(1, rows - 1)) * 2 - 1) * d,
    ];
  };
  const heightAt = (x: number, z: number) => {
    const [w, d] = span();
    const i = Math.round((x / w / 2 + 0.5) * (N - 1));
    const j = Math.round((z / d / 2 + 0.5) * (N - 1));
    if (i < 0 || j < 0 || i >= N || j >= N) return -9;
    return land[j * N + i] * TALL;
  };

  function draw() {
    program.use();
    gl.bindVertexArray(vao);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    const at = program.at;
    const [w, d] = span();
    const [columns, rows] = cells();
    gl.uniformMatrix4fv(at("uLens"), false, perspective(reach(), aspect));
    gl.uniformMatrix3fv(at("uPose"), false, rotation(spin.value, tilt.value));
    gl.uniform3f(at("uEye"), ...EYE);
    gl.uniform2f(at("uSpan"), w, d);
    gl.uniform2f(at("uCells"), columns, rows);
    gl.uniform3f(at("uBase"), ...toLinear(shown.base));
    gl.uniform4f(at("uMark"), markX.value, markZ.value, 0, mark.value);
    maps.forEach((map, i) => {
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, map);
    });
    gl.uniform1i(at("uLand"), 0);
    gl.uniform1i(at("uRamp"), 1);
    gl.depthMask(false);
    gl.drawElements(
      gl.TRIANGLES,
      mesh.indices.length - mesh.solid,
      gl.UNSIGNED_INT,
      mesh.solid * 4,
    );
    gl.depthMask(true);
    gl.drawElements(gl.TRIANGLES, mesh.solid, gl.UNSIGNED_INT, 0);
  }

  return {
    update(next) {
      const same = (a: unknown, b: unknown) =>
        JSON.stringify(a) === JSON.stringify(b);
      if (!same(next.colors, shown.colors)) paint(next.colors);
      if (
        !same(
          [next.values, next.min, next.max],
          [shown.values, shown.min, shown.max],
        )
      ) {
        goal = survey(next.values, next.min, next.max, N, N);
        shifting = true;
      }
      shown = next;
    },
    mark(point) {
      mark.to = point ? 1 : 0;
      if (point) {
        const [x, z] = spot(...point);
        markX.to = x;
        markZ.to = z;
        if (mark.value < 0.05) {
          markX.value = x;
          markZ.value = z;
        }
      }
    },
    grab() {
      held = true;
      spin.velocity = tilt.velocity = 0;
      spin.to = spin.value;
    },
    drag(dx, dy) {
      spin.value = spin.to = spin.value + dx * 0.008;
      tilt.value = tilt.to = Math.max(
        0.2,
        Math.min(1.35, tilt.value + dy * 0.006),
      );
    },
    release(velocity) {
      held = false;
      spin.velocity = Math.max(-8, Math.min(8, velocity));
      spin.to = spin.value + spin.velocity * 0.22;
    },
    turn(by) {
      spin.to += by;
    },
    pick(px, py) {
      const slope = Math.tan(reach() / 2);
      const m = rotation(spin.value, tilt.value);
      // Into the block's own space: the transpose undoes a rotation.
      const back = (v: number[]) =>
        [0, 1, 2].map(
          (c) => m[c * 3] * v[0] + m[c * 3 + 1] * v[1] + m[c * 3 + 2] * v[2],
        );
      const o = back([...EYE]);
      const d = back([px * slope * aspect, py * slope, -1]);
      const [w, deep] = span();
      for (let t = FAR - 2.4; t < FAR + 2.4; t += 0.012) {
        const [x, y, z] = o.map((v, i) => v + d[i] * t);
        if (Math.abs(x) > w * 1.03 || Math.abs(z) > deep * 1.03) continue;
        if (
          y <
          heightAt(
            Math.max(-w, Math.min(w, x)),
            Math.max(-deep, Math.min(deep, z)),
          )
        ) {
          const [columns, rows] = cells();
          return [
            Math.max(
              0,
              Math.min(rows - 1, Math.round((z / deep / 2 + 0.5) * (rows - 1))),
            ),
            Math.max(
              0,
              Math.min(
                columns - 1,
                Math.round((x / w / 2 + 0.5) * (columns - 1)),
              ),
            ),
          ];
        }
      }
      return null;
    },
    place(row, column) {
      const [x, z] = spot(row, column);
      const y = Math.max(0, heightAt(x, z));
      return project([x, y, z], spin.value, tilt.value, aspect);
    },
    resize(width, height) {
      gl.viewport(0, 0, width, height);
      aspect = width / Math.max(1, height);
    },
    frame(dt) {
      if (shifting) {
        shifting = false;
        const h = dt / Math.max(1, Math.ceil(dt / 0.008));
        for (let left = dt; left > 1e-6; left -= h)
          for (let i = 0; i < land.length; i++) {
            speed[i] += (190 * (goal[i] - land[i]) - 21 * speed[i]) * h;
            land[i] += speed[i] * h;
          }
        for (let i = 0; i < land.length && !shifting; i++)
          if (
            Math.abs(goal[i] - land[i]) > 0.0008 ||
            Math.abs(speed[i]) > 0.008
          )
            shifting = true;
        if (!shifting) {
          land.set(goal);
          speed.fill(0);
        }
        upload();
      }
      const turning = !held && stepSpring(spin, dt, 60, 13, 0.0006);
      const step = [
        stepSpring(mark, dt, 320, 34, 0.002),
        stepSpring(markX, dt, 420, 40, 0.001),
        stepSpring(markZ, dt, 420, 40, 0.001),
      ];
      draw();
      return shifting || turning || step.some(Boolean);
    },
    dispose() {
      program.dispose();
      maps.forEach((map) => gl.deleteTexture(map));
      buffers.forEach((buffer) => gl.deleteBuffer(buffer));
      gl.deleteVertexArray(vao);
    },
  };
}
