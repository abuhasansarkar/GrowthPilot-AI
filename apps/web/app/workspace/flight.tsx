import { useId } from "react";

// Decorative paper plane, drawn in the workspace palette.
export function Flight() {
  const id = useId().replaceAll(":", "");
  const fill = (key: string) => "url(#" + id + key + ")";
  return (
    <svg
      viewBox="0 0 420 206"
      aria-hidden="true"
      className="gp-flight"
      fill="none"
    >
      <defs>
        <linearGradient id={id + "sky"} x2="0.85" y2="0.65">
          <stop stopColor="#84ffbd" />
          <stop offset="1" stopColor="#28b795" />
        </linearGradient>
        <linearGradient id={id + "wing"} x2="0.8" y2="0.9">
          <stop stopColor="#f2ffe7" />
          <stop offset="1" stopColor="#83e7b2" />
        </linearGradient>
        <linearGradient id={id + "fold"} x2="0.2" y2="1">
          <stop stopColor="#19987f" />
          <stop offset="1" stopColor="#116159" />
        </linearGradient>
        <pattern
          id={id + "dots"}
          width="16"
          height="16"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="1" cy="1" r="1" fill="#acffe2" opacity=".25" />
        </pattern>
      </defs>
      <circle cx="260" cy="128" r="179" stroke="#a1e7c0" opacity=".1" />
      <circle cx="260" cy="128" r="138" stroke="#a1e7c0" opacity=".15" />
      <circle
        cx="260"
        cy="128"
        r="96"
        fill="#b6ffcf"
        fillOpacity=".055"
        stroke="#a1e7c0"
        strokeOpacity=".18"
      />
      <path fill={fill("dots")} d="M340 0h80v206h-80z" />
      <path
        d="M-8 175C39 174 102 139 92 113C78 78 23 122 64 146C105 170 155 146 191 105"
        stroke="#93e8c3"
        strokeDasharray="5 7"
        strokeLinecap="round"
        strokeWidth="1.8"
      />
      <g fill="#beffd7">
        <path d="M134 36q2 10 10 10-8 1-10 11-1-10-10-11 9-1 10-10M353 114q2 12 13 13-11 1-13 13-1-12-13-13 12-1 13-13" />
        <circle cx="192" cy="31" r="2.5" />
        <circle cx="300" cy="183" r="3" />
        <circle cx="366" cy="62" r="3" />
      </g>
      <g className="gp-plane" strokeLinejoin="round">
        <path fill={fill("wing")} d="M146 79 332 25 202 106Z" />
        <path fill={fill("fold")} d="M202 106 332 25 215 156Z" />
        <path fill="#49cba3" d="m215 156 12-45 34 11Z" />
        <path fill={fill("sky")} d="M227 111 332 25 283 154Z" />
        <path
          stroke="#ebffdf"
          strokeWidth="1.3"
          d="M146 79 332 25 227 111 215 156"
        />
        <path stroke="#93f4c4" d="M202 106 332 25 283 154" />
      </g>
    </svg>
  );
}
