import { useId } from "react";

const round = (n: number) => Math.round(n * 100) / 100;

/** The orb as a drawing: what the server sends, and all of it when calm. */
export function OrbStill({
  share,
  deep,
  bright,
}: {
  share: number;
  deep: string;
  bright: string;
}) {
  const id = useId();
  const [cx, cy, r, inner] = [100, 94, 82, 77.5];
  const height = -0.96 + share * 1.93;
  const y = round(cy - height * inner);
  const half = round(Math.sqrt(Math.max(0, 1 - height * height)) * inner);
  const dip = round(half * 0.27);
  const wet = share > 0;
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true">
      <defs>
        <radialGradient id={id + "l"} cx="66%" cy="82%" r="86%">
          <stop offset="0" stopColor={bright} />
          <stop offset="0.45" stopColor={bright} stopOpacity="0.72" />
          <stop offset="1" stopColor={deep} stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + "g"} cx="50%" cy="50%" r="50%">
          <stop offset="0.8" stopColor="#8a94ad" stopOpacity="0.05" />
          <stop offset="0.94" stopColor="#7d88a3" stopOpacity="0.22" />
          <stop offset="1" stopColor="#66718e" stopOpacity="0.5" />
        </radialGradient>
        <radialGradient id={id + "s"}>
          <stop offset="0" stopColor="#0b1030" stopOpacity="0.34" />
          <stop offset="0.5" stopColor="#0b1030" stopOpacity="0.1" />
          <stop offset="1" stopColor="#0b1030" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id + "c"}>
          <stop offset="0" stopColor={bright} stopOpacity="0.5" />
          <stop offset="1" stopColor={bright} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + "w"} x1="0" y1="0" x2="0.3" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.72" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.28" />
        </linearGradient>
        <clipPath id={id + "k"}>
          <circle cx={cx} cy={cy} r={r} />
        </clipPath>
      </defs>
      <ellipse cx={cx} cy="176" rx="74" ry="17" fill={`url(#${id}s)`} />
      {wet && (
        <ellipse cx="132" cy="173" rx="52" ry="15" fill={`url(#${id}c)`} />
      )}
      <g clipPath={`url(#${id}k)`}>
        {wet && (
          <>
            <path
              d={`M0 ${y}H${round(cx - half)}A${half} ${dip} 0 0 0 ${round(cx + half)} ${y}H200V200H0Z`}
              fill={deep}
            />
            <path
              d={`M0 ${y}H${round(cx - half)}A${half} ${dip} 0 0 0 ${round(cx + half)} ${y}H200V200H0Z`}
              fill={`url(#${id}l)`}
            />
            <ellipse cx={cx} cy={y} rx={half} ry={dip} fill={deep} />
            <ellipse
              cx={cx}
              cy={y}
              rx={half}
              ry={dip}
              fill={bright}
              fillOpacity="0.62"
              stroke="#fff"
              strokeOpacity="0.55"
              strokeWidth="0.8"
            />
          </>
        )}
      </g>
      <circle cx={cx} cy={cy} r={r} fill={`url(#${id}g)`} />
      <path d="M56 62Q74 43 103 47L109 68Q84 74 68 92Z" fill={`url(#${id}w)`} />
      <path
        d="M133 60Q152 92 145 124L139 124Q144 92 129 63Z"
        fill="#fff"
        fillOpacity="0.4"
      />
    </svg>
  );
}
