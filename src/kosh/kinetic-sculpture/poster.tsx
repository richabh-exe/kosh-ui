import { useId } from "react";

// A self-contained print for server rendering and devices without WebGL.
export function SculpturePoster({ shape }: { shape: number }) {
  const id = useId().replace(/:/g, "");
  const [shadow, base, highlight] = [
    ["#080965", "#2354ff", "#70ebff"],
    ["#7c143b", "#ff414a", "#ffce80"],
    ["#40138a", "#8557eb", "#75ffed"],
  ][shape];
  return (
    <svg aria-hidden="true" viewBox="-175 -175 350 350">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop stopColor={highlight} />
          <stop offset=".24" stopColor={base} />
          <stop offset=".82" stopColor={shadow} />
          <stop offset="1" stopColor={base} />
        </linearGradient>
      </defs>
      <g
        transform="rotate(-32) scale(1 .89)"
        fill={"url(#" + id + ")"}
        stroke={highlight}
        strokeWidth=".65"
      >
        {Array.from({ length: 80 }, (_, i) => {
          const a = (i * Math.PI) / 40;
          const r =
            89 + Math.round((6 + shape * 4) * Math.cos(a * (3 + shape)));
          const h = 26 + Math.round(15 * Math.sin(a * 2 + shape));
          const w = 92 + Math.round(16 * Math.cos(a * 3 + shape));
          return (
            <rect
              key={i}
              x={-w / 2}
              y={-h / 2}
              width={w}
              height={h}
              rx={h / 4}
              transform={
                "rotate(" +
                i * 4.5 +
                ") translate(" +
                r +
                " 0) rotate(" +
                Math.round(25 * Math.cos(a * 2 + shape)) +
                ")"
              }
            />
          );
        })}
      </g>
    </svg>
  );
}
