import type { ChainId } from "@/lib/chains";

export function Brand() {
  return <span className="mochi-mark" aria-hidden="true" />;
}

export function Coin({ chain }: { chain: ChainId }) {
  return (
    <svg viewBox="0 0 32 32" width="21" height="21" aria-hidden="true">
      {chain === "ethereum" ? (
        <>
          <circle cx="16" cy="16" r="16" fill="#627eea" />
          <path fill="#fff" d="M16 4 9 16l7 4zm0 18-7-4.5L16 28z" />
          <path fill="#bbc9ff" d="m16 4 7 12-7 4zm0 18 7-4.5L16 28z" />
        </>
      ) : chain === "bitcoin" ? (
        <>
          <circle cx="16" cy="16" r="16" fill="#f7931a" />
          <path
            transform="rotate(14 16 16)"
            fill="white"
            fillRule="evenodd"
            d="M9 8h4V5h2v3h2V5h2v3c6 1 6 6 3 7.5 4 1.5 4 8-3 8.5v3h-2v-3h-2v3h-2v-3H9v-2h2V10H9zm6 2.5v4c6 0 6-4 0-4zm0 6.5v4.5c7 0 7-4.5 0-4.5z"
          />
        </>
      ) : (
        <>
          <circle cx="16" cy="16" r="16" fill="#181820" />
          <linearGradient id="sol" x1="0" x2=".25" y1="1" y2="0">
            <stop stopColor="#a455ff" />
            <stop offset="1" stopColor="#42ffd2" />
          </linearGradient>
          <path
            fill="url(#sol)"
            d="M10 8h16l-4 4H6zm-4 6h16l4 4H10zm4 6h16l-4 4H6z"
          />
        </>
      )}
    </svg>
  );
}

export function ScanningM({ mini = false }: { mini?: boolean }) {
  return (
    <svg
      className={mini ? "scout-mini" : "scout"}
      aria-hidden="true"
      viewBox={mini ? "-3 -6 54 54" : "-25 -17 98 74"}
    >
      {!mini && (
        <>
          <ellipse
            className="scout-shadow"
            cx="24"
            cy="49"
            rx="20"
            ry="2.3"
            fill="#322112"
            opacity=".1"
          />
          <g fill="#f4511e">
            <path
              className="scout-glint"
              d="M-10 3Q-10 10-4 10Q-10 10-10 17Q-10 10-16 10Q-10 10-10 3"
            />
            <path
              className="scout-glint"
              d="M57 -6Q57 3 65 3Q57 3 57 12Q57 3 49 3Q57 3 57 -6"
            />
            <circle className="scout-glint" cx="-4" cy="-1" r="1.6" />
          </g>
        </>
      )}
      <g className="scout-body">
        <path
          fill="#f4511e"
          d="M1 32C2 23 5 6 17 6c4 0 7 2 9 6 3-4 6-6 10-5 8 2 11 16 11 26 0 6-3 9-8 9-6 0-6-7-9-7-2 0-2 7-8 7-5 0-5-7-7-7-3 0-3 7-8 7-5 0-7-4-6-10Z"
        />
        <g className="scout-look">
          <g className="scout-eyes" fill="#181715">
            <rect x="16" y="18" width="5.5" height="11" rx="2.75" />
            <rect x="30" y="17" width="6.5" height="13" rx="3.25" />
          </g>
          {!mini && (
            <g stroke="#201d18" strokeLinecap="round">
              <path d="m41 31 10 10" strokeWidth="5" />
              <circle
                cx="33.5"
                cy="23.5"
                r="11"
                strokeWidth="2.6"
                fill="#fff"
                fillOpacity=".21"
              />
              <path
                d="M35 16q4 1 5 5"
                stroke="white"
                strokeWidth="1.8"
                fill="none"
              />
            </g>
          )}
        </g>
      </g>
    </svg>
  );
}
