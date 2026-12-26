import { useId } from "react";

const at = (n: number) => Math.round(n * 10) / 10;
const narrow = /[.,:;'!|\-·]/;

/** The balloons as a drawing: thick rounded letters, shaded like a tube. */
export function BalloonsStill({
  text,
  colors,
}: {
  text: string;
  colors: string[];
}) {
  const id = useId();
  const characters = [...text].slice(0, 12);
  // The server has no font to measure, so characters get a sensible width.
  const widths = characters.map((c) =>
    c === " " ? 0.4 : narrow.test(c) ? 0.42 : /[MW%]/.test(c) ? 1.05 : 0.8,
  );
  const total = widths.reduce((a, b) => a + b, 0);
  const size = Math.min(540 / Math.max(0.8, total), 236);
  let x = 300 - (total * size) / 2;
  return (
    <svg viewBox="0 0 600 320" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
          <stop offset="0.35" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.62" stopColor="#000" stopOpacity="0.22" />
          <stop offset="0.8" stopColor="#fff" stopOpacity="0.12" />
          <stop offset="1" stopColor="#000" stopOpacity="0.2" />
        </linearGradient>
      </defs>
      {characters.map((character, i) => {
        const middle = x + (widths[i] * size) / 2;
        x += widths[i] * size;
        if (character === " ") return null;
        const color = colors[i % colors.length];
        const y = 138 + ((i * 37) % 11) - 5;
        const foot = y + size * 0.4;
        const letter = {
          x: at(middle),
          y: at(y),
          textAnchor: "middle",
          dominantBaseline: "central",
          fontSize: at(size),
          fontWeight: 800,
          strokeLinejoin: "round",
        } as const;
        return (
          <g
            key={i}
            transform={`rotate(${((i * 53) % 9) - 4} ${at(middle)} ${at(y)})`}
          >
            <path
              d={`M${at(middle)} ${at(foot)}q8 ${at((320 - foot) * 0.3)} 0 ${at((320 - foot) * 0.55)}t2 ${at((320 - foot) * 0.6)}`}
              fill="none"
              stroke={color}
              strokeWidth="1.6"
            />
            <text
              {...letter}
              fill={color}
              stroke={color}
              strokeWidth={at(size * 0.13)}
            >
              {character}
            </text>
            <text
              {...letter}
              fill="#000"
              fillOpacity="0.14"
              stroke="#000"
              strokeOpacity="0.16"
              strokeWidth={at(size * 0.115)}
            >
              {character}
            </text>
            <text
              {...letter}
              fill={color}
              stroke={color}
              strokeWidth={at(size * 0.07)}
            >
              {character}
            </text>
            <text
              {...letter}
              fill={`url(#${id})`}
              stroke={`url(#${id})`}
              strokeWidth={at(size * 0.07)}
            >
              {character}
            </text>
            <text
              {...letter}
              x={at(middle - size * 0.018)}
              y={at(y - size * 0.022)}
              fill="none"
              stroke="#fff"
              strokeOpacity="0.5"
              strokeWidth={at(size * 0.012)}
            >
              {character}
            </text>
          </g>
        );
      })}
    </svg>
  );
}
