"use client";
import { useId, useRef, useState } from "react";
import { Crosshair, Minus, Plus, RotateCcw } from "lucide-react";
import { short, quantity } from "@/lib/format";
import { arrange, type Point, type Flow } from "@/lib/flows";

type Positions = Record<string, Point>;
export function FlowMap({
  root,
  focus,
  edges,
  extra,
  selected,
  choose,
  inspect,
  moved,
  move,
}: {
  root: string;
  focus: string;
  edges: Flow[];
  extra: string[];
  selected: string;
  choose: (address: string) => void;
  inspect: (edge: Flow) => void;
  moved: Positions;
  move: (p: Positions) => void;
}) {
  const uid = useId().replace(/:/g, "");
  const svg = useRef<SVGSVGElement>(null);
  const drag = useRef<{
    id: string;
    start: Point;
    base: Point;
    active: boolean;
  } | null>(null);
  const [view, setView] = useState({ x: 0, y: 0, k: 1 });
  const [hover, setHover] = useState("");
  const [tip, setTip] = useState<Point>({ x: 0, y: 0 });
  const pos = arrange(root, edges, extra);
  const ids = Object.keys(pos);
  if (!extra.length && ids.length > 2) {
    const peers = ids.slice(1);
    const scale = Math.max(1, peers.length / 12);
    peers.forEach((id, i) => {
      const angle = (2 * Math.PI * i) / peers.length + 0.13;
      pos[id] = {
        x: Math.cos(angle) * 302 * scale,
        y: Math.sin(angle) * 174 * scale,
      };
    });
  }
  for (const id of ids) if (moved[id]) pos[id] = moved[id];
  const xs = ids.map((id) => pos[id].x),
    ys = ids.map((id) => pos[id].y);
  const w = Math.max(540, Math.max(...xs) - Math.min(...xs) + 154);
  const h = Math.max(350, Math.max(...ys) - Math.min(...ys) + 123);
  const center = {
    x: (Math.max(...xs) + Math.min(...xs)) / 2,
    y: (Math.max(...ys) + Math.min(...ys)) / 2,
  };
  const [frame, setFrame] = useState<{
    w: number;
    h: number;
    center: Point;
  } | null>(null);
  const box = frame ?? { w, h, center };
  function zoom(n: number) {
    setView((v) => ({ ...v, k: Math.min(10, Math.max(0.25, v.k * n)) }));
  }
  function fit() {
    setFrame(null);
    setView({ x: 0, y: 0, k: 1 });
  }
  function point(e: React.PointerEvent) {
    return new DOMPoint(e.clientX, e.clientY).matrixTransform(
      svg.current!.getScreenCTM()!.inverse(),
    );
  }
  const colors = { in: "var(--flow-in)", out: "var(--flow-out)", other: "var(--flow-other)" };
  const hovered = edges.find((e) => e.id === hover);
  const pairs = new Set(edges.map((e) => e.id));
  return (
    <div className="flow-canvas">
      <svg
        ref={svg}
        className="flow-map"
        viewBox={[
          box.center.x - view.x - box.w / (2 * view.k),
          box.center.y - view.y - box.h / (2 * view.k),
          box.w / view.k,
          box.h / view.k,
        ].join(" ")}
        aria-label="Transfer map. Drag addresses to arrange them or drag the background to pan."
        onPointerDown={(e) => {
          if (!e.isPrimary || e.button !== 0) return;
          const el = (e.target as Element).closest(
            "[data-address],[data-edge]",
          );
          if (el?.hasAttribute("data-edge")) return;
          const id = el?.getAttribute("data-address") ?? "";
          if (!el) setFrame(box);
          drag.current = {
            id,
            start: point(e),
            base: id ? pos[id] : { x: view.x, y: view.y },
            active: false,
          };
          svg.current!.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d || !e.isPrimary) return;
          const pt = point(e);
          const dx = pt.x - d.start.x,
            dy = pt.y - d.start.y;
          if (!d.active && Math.hypot(dx, dy) * view.k < 4) return;
          d.active = true;
          if (d.id) setFrame(box);
          if (d.id)
            move({ ...moved, [d.id]: { x: d.base.x + dx, y: d.base.y + dy } });
          else setView({ ...view, x: view.x + dx, y: view.y + dy });
        }}
        onPointerCancel={() => (drag.current = null)}
        onPointerUp={(e) => {
          if (!e.isPrimary) return;
          const d = drag.current;
          drag.current = null;
          if (d?.id && !d.active) choose(d.id);
        }}
      >
        <defs>
          {Object.entries(colors).map(([key, color]) => (
            <marker
              key={key}
              id={uid + key}
              markerUnits="userSpaceOnUse"
              markerWidth="10"
              markerHeight="10"
              refX="9"
              refY="5"
              orient="auto"
            >
              <path d="M0 0L10 5L0 10L2 5Z" fill={color} />
            </marker>
          ))}
        </defs>
        {edges.map((edge) => {
          const a = pos[edge.from],
            b = pos[edge.to];
          const direction =
            edge.to === root ? "in" : edge.from === root ? "out" : "other";
          const color = colors[direction];
          const active = hover === edge.id || selected === edge.id;
          const angle = Math.atan2(b.y - a.y, b.x - a.x);
          const bend = pairs.has(edge.to + ">" + edge.from)
            ? 45
            : extra.length && Math.abs(b.x - a.x) < 10
              ? 64
              : 0;
          const cx = (a.x + b.x) / 2 - Math.sin(angle) * bend,
            cy = (a.y + b.y) / 2 + Math.cos(angle) * bend;
          const detailed = extra.length > 0;
          const amount = detailed ? summary(edge) : String(edge.legs.length);
          const label =
            amount.length > 17
              ? edge.legs.length +
                (edge.legs.length === 1 ? " transfer" : " transfers")
              : amount;
          const half = detailed ? Math.min(90, label.length * 4.9 + 10) : 17;
          const theta = Math.atan2(cy - b.y, cx - b.x);
          const r = edge.to === root ? 32 : 25;
          const path =
            "M" +
            a.x +
            " " +
            a.y +
            " Q" +
            cx +
            " " +
            cy +
            " " +
            (b.x + r * Math.cos(theta)) +
            " " +
            (b.y + r * Math.sin(theta));
          return (
            <g
              key={edge.id}
              data-edge={edge.id}
              role="button"
              tabIndex={0}
              aria-label={
                short(edge.from) +
                " to " +
                short(edge.to) +
                ", " +
                edge.legs.length +
                " transfers"
              }
              onClick={() => inspect(edge)}
              onKeyDown={(e) => {
                if (e.key === "Enter") inspect(edge);
              }}
              onPointerMove={(e) => {
                if (e.pointerType === "touch") return;
                const rect = svg.current!.getBoundingClientRect();
                setTip({ x: e.clientX - rect.left, y: e.clientY - rect.top });
                setHover(edge.id);
              }}
              onPointerLeave={() => setHover("")}
            >
              <path
                d={path}
                stroke={color}
                strokeWidth={
                  active
                    ? 4
                    : Math.min(4, 1.5 + Math.log2(edge.legs.length) * 0.45)
                }
                strokeOpacity={active ? 1 : 0.72}
                fill="none"
                markerEnd={"url(#" + uid + direction + ")"}
              />
              <path
                d={path}
                stroke="transparent"
                strokeWidth="20"
                fill="none"
              />
              <g
                transform={
                  "translate(" +
                  (a.x + b.x + 2 * cx) / 4 +
                  " " +
                  (a.y + b.y + 2 * cy) / 4 +
                  ")"
                }
              >
                <rect
                  x={-half}
                  y={detailed ? -14 : -10}
                  width={half * 2}
                  height={detailed ? 28 : 20}
                  rx="7"
                  fill={active ? color : "var(--surface)"}
                  stroke={color}
                  strokeOpacity=".45"
                />
                <text
                  pointerEvents="none"
                  textAnchor="middle"
                  y={detailed ? 5 : 4}
                  fontSize={detailed ? 16 : 12}
                  fontWeight="600"
                  fill={active ? "var(--on-flow)" : color}
                >
                  {label}
                </text>
              </g>
            </g>
          );
        })}
        {ids.map((id) => {
          const origin = id === root,
            active = id === focus;
          const radius = origin ? 27 : 20;
          const hue = Array.from(id).reduce(
            (n, s) => (n * 31 + s.charCodeAt(0)) % 360,
            0,
          );
          return (
            <g
              key={id}
              role="button"
              tabIndex={0}
              aria-label={"Inspect " + id}
              data-address={id}
              transform={"translate(" + pos[id].x + " " + pos[id].y + ")"}
              onKeyDown={(e) => {
                if (e.key === "Enter") choose(id);
              }}
            >
              <title>{id}</title>
              {active && (
                <circle
                  r={radius + 6}
                  stroke="var(--ink)"
                  strokeWidth="1.8"
                  fill="none"
                />
              )}
              <circle
                r={radius}
                fill={origin ? "#201f1c" : "hsl(" + hue + " 45% 91%)"}
                stroke={origin ? "#201f1c" : "hsl(" + hue + " 29% 62%)"}
                strokeWidth="1.5"
              />
              {origin ? (
                <image
                  href="/brand/favicon-192.png"
                  x="-17"
                  y="-17"
                  width="34"
                  height="34"
                />
              ) : (
                <text
                  y="5"
                  fontSize="14"
                  fontWeight="700"
                  textAnchor="middle"
                  fill={"hsl(" + hue + " 50% 26%)"}
                >
                  {id.replace(/^0x/, "").slice(0, 2)}
                </text>
              )}
              <text
                y={radius + 23}
                textAnchor="middle"
                fontSize={extra.length ? 17 : 13}
                fontWeight="600"
                fontFamily="var(--font-website), sans-serif"
                fill="var(--ink)"
                stroke="var(--map-paper)"
                strokeWidth="5"
                paintOrder="stroke"
              >
                {short(id)}
              </text>
            </g>
          );
        })}
      </svg>
      {hovered && (
        <div
          className="flow-tip"
          style={{
            left: "clamp(4px," + tip.x + "px,100% - 200px)",
            top: Math.max(4, tip.y - 78),
          }}
        >
          {short(hovered.from)} → {short(hovered.to)}
          <br />
          {summary(hovered)}
        </div>
      )}
      <div className="graph-controls">
        <button aria-label="Zoom in" onClick={() => zoom(1.3)}>
          <Plus size={16} />
        </button>
        <button aria-label="Zoom out" onClick={() => zoom(0.77)}>
          <Minus size={16} />
        </button>
        <button aria-label="Fit map" onClick={fit}>
          <Crosshair size={16} />
        </button>
        <button
          aria-label="Reset layout"
          title="Reset layout"
          onClick={() => {
            move({});
            fit();
          }}
        >
          <RotateCcw size={15} />
        </button>
      </div>
    </div>
  );
}
export function summary(edge: Flow) {
  const sample = edge.legs[0];
  const assets = new Set(edge.legs.map((l) => l.mint + "|" + l.symbol));
  return assets.size === 1
    ? quantity(edge.legs.reduce((n, l) => n + l.amount, 0)) +
        " " +
        sample.symbol
    : assets.size + " assets";
}
