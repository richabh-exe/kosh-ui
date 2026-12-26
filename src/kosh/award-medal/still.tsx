import { useId } from "react";
import { outline, RING, room, type MedalFace, type MedalShape } from "./face";

const at = (n: number) => Math.round(n * 10) / 10;

/** The outline as a path, for any radius. */
function edge(shape: MedalShape, r: number) {
  if (shape === "round")
    return `M${100 - r} 94A${r} ${r} 0 1 1 ${100 + r} 94A${r} ${r} 0 1 1 ${100 - r} 94Z`;
  const steps = shape === "bloom" ? 144 : 72;
  return (
    Array.from({ length: steps }, (_, i) => {
      const a = (i / steps) * Math.PI * 2;
      const d = outline(shape, a) * r;
      return `${i ? "L" : "M"}${at(100 + Math.cos(a) * d)} ${at(94 - Math.sin(a) * d)}`;
    }).join("") + "Z"
  );
}

/** The medal as a drawing, either side up. */
export function MedalStill({
  face,
  engraving,
  shape,
  metal,
  enamel,
  earned,
  turned,
}: {
  face: MedalFace;
  engraving: string[];
  shape: MedalShape;
  metal: string;
  enamel: [string, string];
  earned: boolean;
  turned: boolean;
}) {
  const id = useId();
  const link = (name: string) => `url(#${id}${name})`;
  const R = 78;
  const k = R * room(shape);
  const band = k * 0.79;
  const steel = earned ? metal : "#a9b0c0";
  const [inner, outer] = earned ? enamel : ["#8a92a5", "#737b8f"];
  const wide = face.value.length;
  const size = Math.min(k * 0.62, (k * 1.12) / Math.max(1, wide * 0.62));
  const arc = (r: number, bottom: boolean) =>
    bottom
      ? `M${at(100 - r)} 94A${at(r)} ${at(r)} 0 0 0 ${at(100 + r)} 94`
      : `M${at(100 - r)} 94A${at(r)} ${at(r)} 0 0 1 ${at(100 + r)} 94`;
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <linearGradient id={id + "m"} x1="0.1" y1="0" x2="0.9" y2="1">
          <stop offset="0" stopColor="#fff" />
          <stop offset="0.18" stopColor={steel} />
          <stop offset="0.5" stopColor={steel} />
          <stop offset="0.62" stopColor="#fff" stopOpacity="0.9" />
          <stop offset="0.74" stopColor={steel} />
          <stop offset="1" stopColor={steel} />
        </linearGradient>
        <linearGradient id={id + "d"} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1a1206" stopOpacity="0.05" />
          <stop offset="1" stopColor="#1a1206" stopOpacity="0.38" />
        </linearGradient>
        <radialGradient id={id + "e"} cx="42%" cy="24%" r="82%">
          <stop offset="0" stopColor="#fff" stopOpacity="0.42" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.05" />
          <stop offset="1" stopColor="#000" stopOpacity="0.24" />
        </radialGradient>
        <radialGradient id={id + "s"}>
          <stop offset="0" stopColor="#0b1030" stopOpacity="0.3" />
          <stop offset="1" stopColor="#0b1030" stopOpacity="0" />
        </radialGradient>
        <path id={id + "t"} d={arc(band - 4, false)} />
        <path id={id + "b"} d={arc(band + 4, true)} />
      </defs>
      <ellipse cx="100" cy="186" rx="60" ry="8" fill={link("s")} />
      <path d={edge(shape, R)} fill={steel} transform="translate(1.6 2.2)" />
      <path
        d={edge(shape, R)}
        fill="#1a1206"
        fillOpacity="0.36"
        transform="translate(1.6 2.2)"
      />
      <path d={edge(shape, R)} fill={link("m")} />
      <path
        d={edge(shape, R * 0.915)}
        fill={turned ? steel : outer}
        stroke="#1a1206"
        strokeOpacity="0.35"
        strokeWidth="0.8"
      />
      {turned ? (
        <>
          <path d={edge(shape, R * 0.915)} fill={link("m")} opacity="0.55" />
          <circle
            cx="100"
            cy="94"
            r={at(R * 0.83)}
            fill="none"
            stroke="#1a1206"
            strokeOpacity="0.4"
            strokeWidth="0.7"
          />
          {engraving.slice(0, 4).map((line, i, all) => (
            <text
              key={i}
              x="100"
              y={at(94 + (i - (all.length - 1) / 2) * R * 0.27)}
              dominantBaseline="central"
              textAnchor="middle"
              fontSize={at(
                Math.min(
                  R * (i ? 0.14 : 0.19),
                  (R * 2.3) / Math.max(1, line.length),
                ),
              )}
              fontWeight="700"
              fill="#1a1206"
              fillOpacity="0.72"
            >
              {line}
            </text>
          ))}
        </>
      ) : (
        <>
          <g stroke="#fff" strokeOpacity="0.1" strokeWidth="1.1">
            {Array.from({ length: 36 }, (_, i) => {
              const a = (i / 36) * Math.PI * 2;
              const c = Math.cos(a);
              const s = Math.sin(a);
              return (
                <path
                  key={i}
                  d={`M${at(100 + c * k * 0.2)} ${at(94 + s * k * 0.2)}L${at(100 + c * k * 0.88)} ${at(94 + s * k * 0.88)}`}
                />
              );
            })}
          </g>
          <circle
            cx="100"
            cy="94"
            r={at(k * RING)}
            fill={inner}
            fillOpacity="0.86"
            stroke={link("m")}
            strokeWidth="2.2"
          />
          <path d={edge(shape, R * 0.91)} fill={link("e")} />
          <g
            fill={link("m")}
            stroke="#1a1206"
            strokeOpacity="0.32"
            strokeWidth="0.5"
            fontWeight="800"
            textAnchor="middle"
          >
            <text
              fontSize={at(
                Math.min(k * 0.135, (band * 3.4) / (face.title.length * 0.86)),
              )}
              letterSpacing="1.4"
            >
              <textPath href={`#${id}t`} startOffset="50%">
                {face.title.toUpperCase()}
              </textPath>
            </text>
            {face.detail && (
              <text
                fontSize={at(
                  Math.min(
                    k * 0.105,
                    (band * 1.9) / (face.detail.length * 0.86),
                  ),
                )}
                letterSpacing="1.1"
              >
                <textPath href={`#${id}b`} startOffset="50%">
                  {face.detail.toUpperCase()}
                </textPath>
              </text>
            )}
            {face.emblem ? (
              <path
                d={face.emblem}
                transform={`translate(${at(100 - k * 0.4)} ${at(94 - k * 0.4)}) scale(${at((k * 0.8) / 2.4) / 10})`}
              />
            ) : (
              <text
                x="100"
                y="95"
                dominantBaseline="central"
                fontSize={at(size)}
              >
                {face.value}
              </text>
            )}
          </g>
        </>
      )}
      <path d={edge(shape, R * 0.915)} fill={link("d")} opacity="0.5" />
    </svg>
  );
}
