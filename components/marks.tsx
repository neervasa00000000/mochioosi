import type { ChainId } from "@/lib/chains";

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

type FoxMood = "idle" | "scan" | "loading" | "success" | "error";

export function Fox({
  mood = "idle",
  brand = false,
}: {
  mood?: FoxMood;
  brand?: boolean;
}) {
  const scan = mood === "scan";
  const tail = scan || mood === "loading";
  const size = brand ? "mochi-mark" : scan ? "scout" : "scout-mini";
  return (
    <svg
      aria-hidden="true"
      className={size + " fox fox-" + mood}
      viewBox={scan ? "-25 -22 98 79" : tail ? "-2 -7 69 54" : "-1 -5 50 50"}
    >
      {scan && (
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

      <g className="fox-body" fill="#f4511e">
        {tail && (
          <g className="fox-tail">
            <path d="M34 34Q45 29 49 17Q51 11 63 6C68 31 56 46 35 40Z" />
            <path
              d="M49 17Q51 11 63 6Q65 16 63 24L57 19L55 22Z"
              fill="#fff4dc"
            />
          </g>
        )}
        <g className="fox-ear-left">
          <path d="M5 20Q3 9 5 -1Q5.7 -4 9 -2Q16 2 21 10L15 19Z" />
          <path fill="#722b19" d="M8 14Q6.8 8 7.7 2.6Q12 5 15 10Z" />
        </g>
        <g className="fox-ear-right">
          <path d="M29 11Q36 2 42 0Q45 -1 45 3Q46 13 43 23Z" />
          <path fill="#722b19" d="M35 10Q38 6 42.2 4Q43 10 41 16Z" />
        </g>
        <path d="M1 32C2 23 5 6 17 6c4 0 7 2 9 6 3-4 6-6 10-5 8 2 11 16 11 26 0 6-3 9-8 9-6 0-6-7-9-7-2 0-2 7-8 7-5 0-5-7-7-7-3 0-3 7-8 7-5 0-7-4-6-10Z" />
        <g className="fox-face" fill="#191713">
          <path
            fill="#fff4dc"
            d="M25 29Q18 20 6 22Q9 31 18 32Q23 33 25 36Q27 33 32 32Q41 31 44 22Q32 20 25 29"
          />
          <g className="fox-eyes">
            <rect x="16" y="15.5" width="5.4" height="10.4" rx="2.7" />
            <rect
              className="fox-right-eye"
              x="28.6"
              y="15.5"
              width="5.4"
              height="10.4"
              rx="2.7"
            />
          </g>
          {mood === "success" && (
            <path
              className="fox-wink"
              d="M28 22Q31 17 35 22"
              stroke="#191713"
              strokeWidth="3"
              strokeLinecap="round"
              fill="none"
            />
          )}
          {mood === "error" && (
            <path
              d="M14 13l6 -3m10 3 5 1"
              stroke="#191713"
              strokeWidth="2.3"
              strokeLinecap="round"
            />
          )}
          <path d="M21.5 28.7C21.5 26.6 28.5 26.6 28.5 28.7C28.5 30 26.2 32 25 32S21.5 30 21.5 28.7" />
          {tail && (
            <g stroke="#201d18" strokeLinecap="round">
              <path d="m39 28 11 10" strokeWidth="5" />
              <circle
                cx="31.5"
                cy="20.5"
                r="10.6"
                strokeWidth="2.6"
                fill="#fff"
                fillOpacity=".21"
              />
              <path
                d="M33 13q4 1 5 5"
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
