import {
  buildProgram,
  COVER,
  getContext,
  HEADER,
  spring,
  stepSpring,
  STUDIO,
  toLinear,
  type StageScene,
} from "../stage/gl";

export interface OrbInput {
  /** How full, 0 to 1. */
  level: number;
  /** The liquid where it is deep, and where light comes through it. */
  deep: string;
  bright: string;
}

export interface OrbScene extends StageScene<OrbInput> {
  /** Shove the liquid. Units are roughly "orb radii per second". */
  push(x: number, z: number): void;
}

const BUBBLES = 12;
// The camera looks down a little, so the surface reads as a disc.
const PITCH = 0.27;
const DISTANCE = 5.4;
// Half the field of view, as a slope. Fits the orb and its shadow.
const LENS = 0.229;

/**
 * Nothing here is a mesh. A sphere of glass around a sphere of liquid is two
 * equations, so every pixel follows its own ray: into the glass, bent; into
 * the liquid, bent again and coloured by how far it travels; off the surface,
 * or out of the back. That is what makes the rim turn the room upside down.
 */
const FRAGMENT =
  HEADER +
  STUDIO +
  `
in vec2 vUv;
out vec4 outColor;
uniform vec2 uSize;
uniform vec3 uEye;
uniform mat3 uView;
uniform float uLevel;
uniform vec2 uTilt;
uniform float uRipple;
uniform float uTime;
uniform vec3 uDeep;
uniform vec3 uBright;
uniform vec4 uBubbles[${BUBBLES}];

const float GLASS = 1.5, WATER = 1.33, INNER = 0.945;
const vec3 LIGHT = vec3(-0.40, 0.78, 0.48);

float surface(vec2 p, out vec2 slope) {
  // Three crossing waves and a ring, all faded by the same agitation.
  vec3 k = vec3(7.0 * p.x + 3.0 * p.y, 8.0 * p.y - 4.0 * p.x, 11.0 * p.x - 5.0 * p.y)
    + uTime * vec3(6.0, 7.3, 9.1);
  vec3 s = sin(k), c = cos(k);
  float r = length(p) + 1e-4, a = 13.0 * r - uTime * 11.0, fade = exp(-r * 1.4);
  float h = 0.50 * s.x + 0.34 * s.y + 0.22 * s.z + 0.8 * cos(a) * fade;
  slope = 0.50 * c.x * vec2(7.0, 3.0) + 0.34 * c.y * vec2(-4.0, 8.0)
    + 0.22 * c.z * vec2(11.0, -5.0)
    + (p / r) * 0.8 * fade * (-13.0 * sin(a) - 1.4 * cos(a));
  slope = slope * uRipple + uTilt;
  return uLevel + dot(uTilt, p) + h * uRipple;
}

// How far along the ray the surface is, or -1.
float meet(vec3 o, vec3 d, float far, out vec2 slope) {
  float t = (uLevel + dot(uTilt, o.xz) - o.y) / (d.y - dot(uTilt, d.xz));
  slope = uTilt;
  if (t < -0.05 || t > far + 0.05) return -1.0;
  for (int i = 0; i < 3; i++) {
    vec3 p = o + d * t;
    float gap = p.y - surface(p.xz, slope);
    float rate = d.y - dot(slope, d.xz);
    t -= clamp(gap / (abs(rate) < 0.08 ? sign(rate) * 0.08 + 1e-5 : rate), -0.2, 0.2);
  }
  return (t > 0.0 && t < far) ? t : -1.0;
}

float leave(vec3 o, vec3 d, float r) {
  float b = dot(o, d);
  return -b + sqrt(max(0.0, b * b - dot(o, o) + r * r));
}

// The colour of light that crossed the liquid from a to b.
vec3 liquid(vec3 a, vec3 b, vec3 d) {
  float dist = length(b - a);
  vec3 n = normalize(b);
  // Leaving through the back wall, the ray bends again: the lens at work.
  vec3 out1 = refract(d, -n, WATER);
  float trapped = dot(out1, out1) < 0.01 ? 1.0 : 0.0;
  vec3 room = studio(trapped > 0.5 ? reflect(d, -n) : out1, 0.6);
  vec3 absorb = -log(clamp(mix(uBright, uDeep, 0.5), 0.015, 0.95));
  vec3 through = room * exp(-absorb * dist * 0.9) * (1.0 - 0.6 * trapped);
  // Light gathers where the orb focuses it, opposite the lamp.
  float focus = max(0.0, dot(n, -normalize(LIGHT)));
  float depth = clamp((uLevel - b.y) * 0.75, 0.0, 1.0);
  float side = length(b.xz);
  vec3 body = mix(uBright * 0.55, uDeep * 0.62, smoothstep(0.0, 0.9, depth));
  body = mix(body, uDeep * 0.42, smoothstep(0.35, 0.95, side) * 0.7);
  body += uBright * (0.78 * pow(focus, 4.5) + 0.22 * pow(focus, 1.5));
  return mix(through, body, 1.0 - exp(-dist * 1.25));
}

vec3 bubbles(vec3 col, vec3 o, vec3 d, float far) {
  for (int i = 0; i < ${BUBBLES}; i++) {
    vec4 b = uBubbles[i];
    if (b.w <= 0.0) continue;
    vec3 to = b.xyz - o;
    float t = dot(to, d);
    if (t < 0.0 || t > far) continue;
    vec3 off = o + d * t - b.xyz;
    float r = length(off) / b.w;
    if (r > 1.0) continue;
    float rim = smoothstep(0.35, 0.96, r) * smoothstep(1.0, 0.92, r);
    float glint = smoothstep(0.36, 0.10, length(off / b.w - vec3(-0.34, 0.42, 0.3)));
    col = mix(col, uBright * 1.1 + 0.16, rim * 0.6) + glint * 0.7;
  }
  return col;
}

// What a ray meets: a colour, how much of the page it hides, and light added
// on top of both. Kept apart so clear glass can shine without going grey.
struct Seen { vec3 color; float hide; vec3 add; };

Seen inside(vec3 o, vec3 d) {
  float far = leave(o, d, INNER);
  vec2 slope;
  bool wet = o.y < surface(o.xz, slope);
  float hit = meet(o, d, far, slope);
  vec3 end = o + d * far;

  if (wet) {
    if (hit < 0.0) return Seen(bubbles(liquid(o, end, d), o, d, far), 1.0, vec3(0.0));
    // Up through the surface from below. Mostly a mirror at this angle.
    vec3 s = o + d * hit, n = normalize(vec3(-slope.x, 1.0, -slope.y));
    vec3 up = refract(d, -n, WATER), down = reflect(d, -n);
    float f = dot(up, up) < 0.01 ? 1.0 : schlick(abs(dot(up, n)), 0.02);
    vec3 mirror = liquid(s, s + down * leave(s, down, INNER), down);
    vec3 col = mix(uBright * 0.5, mirror, f);
    col = mix(col, uBright * 0.42, 1.0 - exp(-hit));
    return Seen(bubbles(col, o, d, hit), 1.0, vec3(0.0));
  }

  // Air. The back wall adds a faint second reflection, which is what tells
  // the eye the orb is hollow, and darkens where the ray skims it.
  if (hit < 0.0) {
    vec3 n = normalize(end);
    float c = abs(dot(d, n));
    vec3 back = studio(reflect(d, -n), 0.05) * schlick(c, 0.03) * 0.3;
    float skim = 0.03 + 0.42 * pow(1.0 - c, 3.0);
    // A thin film clings above the waterline.
    float line = end.y - (uLevel + dot(uTilt, end.xz));
    float wetted = exp(-max(line, 0.0) * 34.0) * 0.42;
    return Seen(mix(vec3(0.16, 0.19, 0.27), uBright * 0.8, wetted / (wetted + skim)), max(skim, wetted), back);
  }

  vec3 s = o + d * hit, n = normalize(vec3(-slope.x, 1.0, -slope.y));
  float f = schlick(abs(dot(d, n)), 0.02);
  vec3 up = reflect(d, n), down = refract(d, n, 1.0 / WATER);
  float room = leave(s, down, INNER);
  vec3 col = liquid(s, s + down * room, down) * 1.05 + uBright * 0.2;
  col = bubbles(col, s, down, room);
  col = mix(col, studio(up, 0.14) * mix(vec3(1.0), uBright, 0.45), f * 0.8);
  // The meniscus: liquid climbs the glass and catches a line of light.
  float wall = sqrt(max(0.0, INNER * INNER - s.y * s.y)) - length(s.xz);
  col += (uBright * 0.8 + 0.12) * exp(-max(wall, 0.0) * 34.0) * 0.7;
  return Seen(col, 1.0, vec3(0.0));
}

Seen ground(vec3 o, vec3 d) {
  if (d.y > -0.001) return Seen(vec3(0.0), 0.0, vec3(0.0));
  vec3 p = o + d * ((-1.0 - o.y) / d.y);
  float r = length(p.xz - vec2(0.05, -0.05));
  float reach = smoothstep(1.5, 0.7, length(p.xz * vec2(0.98, 0.9)));
  float shadow = (0.46 * exp(-r * r * 9.0) + 0.20 * exp(-r * r * 2.0)) * reach;
  // Coloured light focused through the liquid onto the table.
  vec2 c = p.xz - vec2(0.44, -0.26);
  float glow = exp(-dot(c, c) * 2.4) * smoothstep(-1.0, 0.2, uLevel) * reach * 0.5;
  float hide = clamp(shadow + glow, 0.0, 1.0);
  return Seen(mix(vec3(0.01, 0.012, 0.03), uBright, glow / max(hide, 1e-4)), hide, vec3(0.0));
}

void main() {
  vec2 p = (vUv * 2.0 - 1.0) * vec2(uSize.x / uSize.y, 1.0);
  p.y -= 0.06;
  vec3 d = uView * normalize(vec3(p * ${LENS}, -1.0));
  vec3 o = uEye;

  float b = dot(o, d), miss = sqrt(max(0.0, dot(o, o) - b * b));
  float pixel = ${(2 * LENS * DISTANCE).toFixed(3)} / uSize.y;
  float cover = clamp((1.0 - miss) / pixel + 0.5, 0.0, 1.0);
  Seen g0 = ground(o, d);
  vec4 page = vec4(develop(g0.color) * g0.hide, g0.hide);

  if (cover > 0.0) {
    float t = -b - sqrt(max(0.0, 1.0 - miss * miss));
    vec3 q = o + d * t, n = normalize(q);
    float edge = smoothstep(0.86, 1.0, miss);
    float f = min(schlick(-dot(d, n), 0.042), 0.5);
    vec3 shine = studio(reflect(d, n), 0.045) * f * (1.0 - 0.45 * edge);
    vec3 g = refract(d, n, 1.0 / GLASS);
    Seen body;

    float gb = dot(q, g), gm = dot(q, q) - gb * gb;
    if (gm < INNER * INNER) {
      vec3 w = q + g * (-gb - sqrt(INNER * INNER - gm));
      vec3 wn = normalize(w);
      vec2 unused;
      float medium = w.y < surface(w.xz, unused) ? WATER : 1.0;
      vec3 i = refract(g, wn, GLASS / medium);
      if (dot(i, i) < 0.01)
        body = Seen(vec3(0.12, 0.14, 0.2), 0.5, studio(reflect(g, wn), 0.1) * 0.18);
      else body = inside(w * 0.9995, i);
    } else {
      // Solid glass at the rim: straight through, bent hard, so it shows the
      // far side of the room. Liquid behind it tints it.
      vec3 e = q + g * leave(q, g, 1.0);
      vec3 x = refract(g, -normalize(e), GLASS);
      vec3 room = studio(dot(x, x) < 0.01 ? reflect(g, -normalize(e)) : x, 0.35);
      float wet = smoothstep(0.03, -0.05, q.y - uLevel - dot(uTilt, q.xz));
      body = Seen(
        mix(room * room * vec3(0.42, 0.47, 0.58), mix(uDeep, uBright, 0.45) * (0.28 + room * 0.5), wet),
        mix(0.62 - 0.3 * clamp(room.g, 0.0, 1.0), 1.0, wet), room * 0.05);
    }
    // The wall of the glass is thickest at the edge, and darkest.
    body.color *= 1.0 - edge * 0.38;
    body.hide = max(body.hide, edge * edge * 0.5);
    vec3 light = develop(body.add + shine) * 0.96;
    float la = max(light.r, max(light.g, light.b));
    vec4 orb = vec4(light + develop(body.color) * body.hide * (1.0 - la), la + body.hide * (1.0 - la));
    page = mix(page, orb + page * (1.0 - orb.a), cover);
  }
  outColor = page + vec4(vec3(grain(gl_FragCoord.xy) * page.a), 0.0);
}`;

export async function createOrb(
  canvas: HTMLCanvasElement,
  input: OrbInput,
): Promise<OrbScene | null> {
  const gl = getContext(canvas);
  if (!gl) return null;
  const program = await buildProgram(gl, COVER, FRAGMENT);
  if (!program) return null;
  const vao = gl.createVertexArray();

  // -1.02 is just under the bottom of the cavity, so 0 is truly empty.
  const height = (level: number) =>
    -0.96 + Math.max(0, Math.min(1, level)) * 1.93;
  const level = spring(height(input.level));
  const tiltX = spring(0);
  const tiltZ = spring(0);
  let ripple = 0;
  let time = 0;
  let side = 1;
  let look = { deep: toLinear(input.deep), bright: toLinear(input.bright) };
  const bubbles = new Float32Array(BUBBLES * 4);
  const rise = new Float32Array(BUBBLES);
  let due = 0;

  const [sp, cp] = [Math.sin(PITCH), Math.cos(PITCH)];
  const eye = [0, sp * DISTANCE, cp * DISTANCE] as const;
  // prettier-ignore
  const view = new Float32Array([1, 0, 0, 0, cp, -sp, 0, sp, cp]);

  function spawn(count: number) {
    for (let i = 0; i < BUBBLES && count > 0; i++) {
      if (bubbles[i * 4 + 3] > 0) continue;
      const angle = Math.random() * Math.PI * 2;
      const reach = Math.sqrt(Math.random()) * 0.42;
      const y = -0.72 + Math.random() * 0.3;
      if (y > level.value - 0.12) continue;
      bubbles.set(
        [
          Math.cos(angle) * reach,
          y,
          Math.sin(angle) * reach,
          0.012 + Math.random() * 0.026,
        ],
        i * 4,
      );
      rise[i] = 0;
      count--;
    }
  }

  function draw() {
    if (!gl || !program) return;
    program.use();
    gl.bindVertexArray(vao);
    gl.uniform2f(program.at("uSize"), canvas.width, canvas.height);
    gl.uniform3f(program.at("uEye"), ...eye);
    gl.uniformMatrix3fv(program.at("uView"), false, view);
    gl.uniform1f(program.at("uLevel"), level.value);
    gl.uniform2f(program.at("uTilt"), tiltX.value, tiltZ.value);
    gl.uniform1f(program.at("uRipple"), ripple);
    gl.uniform1f(program.at("uTime"), time);
    gl.uniform3f(program.at("uDeep"), ...look.deep);
    gl.uniform3f(program.at("uBright"), ...look.bright);
    gl.uniform4fv(program.at("uBubbles"), bubbles);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return {
    update(next) {
      look = { deep: toLinear(next.deep), bright: toLinear(next.bright) };
      const to = height(next.level);
      if (to === level.to) return;
      const change = to - level.to;
      level.to = to;
      // Liquid that arrives also sways. Each change leans the other way.
      side = -side;
      const force = Math.min(1, Math.abs(change)) * 2.6 + 0.5;
      tiltX.velocity += side * force;
      tiltZ.velocity += force * 0.5;
      due = Math.round(3 + Math.abs(change) * 8);
    },
    push(x, z) {
      tiltX.velocity += x;
      tiltZ.velocity += z;
    },
    resize(width, heightPx) {
      gl.viewport(0, 0, width, heightPx);
    },
    frame(dt) {
      time += dt;
      const rising = stepSpring(level, dt, 95, 14);
      // A pendulum: the bowl decides the period, about 0.8 s.
      const swayX = stepSpring(tiltX, dt, 62, 2.7, 0.002);
      const swayZ = stepSpring(tiltZ, dt, 66, 3, 0.002);
      for (const tilt of [tiltX, tiltZ]) {
        if (Math.abs(tilt.value) > 0.62) {
          tilt.value = Math.sign(tilt.value) * 0.62;
          tilt.velocity *= -0.3;
        }
      }
      const speed =
        Math.abs(level.velocity) * 0.5 +
        Math.hypot(tiltX.velocity, tiltZ.velocity) * 0.3;
      ripple = Math.max(
        ripple * Math.exp(-dt * 2.1),
        Math.min(0.022, speed * 0.011),
      );
      if (ripple < 0.0002) ripple = 0;

      if (due > 0 && level.velocity > -0.2) {
        spawn(1);
        due--;
      } else due = 0;
      let fizzing = false;
      for (let i = 0; i < BUBBLES; i++) {
        const at = i * 4;
        if (bubbles[at + 3] <= 0) continue;
        fizzing = true;
        rise[i] = Math.min(0.5 + bubbles[at + 3] * 12, rise[i] + dt * 1.6);
        bubbles[at + 1] += rise[i] * dt;
        bubbles[at] +=
          Math.sin(time * 7 + i * 2) * dt * 0.05 - tiltX.velocity * dt * 0.06;
        const top =
          level.value + tiltX.value * bubbles[at] - bubbles[at + 3] * 0.6;
        if (bubbles[at + 1] > top) {
          bubbles[at + 3] = 0;
          ripple = Math.min(0.022, ripple + 0.0025);
        }
      }
      draw();
      return rising || swayX || swayZ || ripple > 0 || fizzing || due > 0;
    },
    dispose() {
      program.dispose();
      gl.deleteVertexArray(vao);
    },
  };
}
