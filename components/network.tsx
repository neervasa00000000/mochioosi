"use client";
import { useTheme } from "./theme";

import { useEffect, useRef } from "react";
import cytoscape, { type Core } from "cytoscape";
import { Crosshair, Minus, Plus } from "lucide-react";
import { short } from "@/lib/format";
import type { NetworkEdge, WalletNode } from "@/lib/types";

type Props = {
  nodes: WalletNode[];
  edges: NetworkEdge[];
  selected: string;
  showServices: boolean;
  onSelect: (address: string) => void;
};

export function Network({
  nodes,
  edges,
  selected,
  showServices,
  onSelect,
}: Props) {
  const { theme } = useTheme();
  const container = useRef<HTMLDivElement>(null);
  const graph = useRef<Core | null>(null);
  const select = useRef(onSelect);
  useEffect(() => {
    select.current = onSelect;
  }, [onSelect]);

  useEffect(() => {
    if (!container.current) return;
    const visible = nodes.filter(
      (node) => showServices || node.role !== "service",
    );
    const ids = new Set(visible.map((node) => node.address));
    const radius = Math.max(1, (visible.length - 1) / 17);
    const core = cytoscape({
      container: container.current,
      elements: [
        ...visible.map((node, index) => ({
          data: {
            id: node.address,
            label: node.label,
            display:
              node.role === "origin"
                ? "This wallet\n" + short(node.address, 4)
                : short(node.address, 4),
            role: node.role,
          },
          position:
            index === 0
              ? { x: 460, y: 290 }
              : {
                  x:
                    460 +
                    Math.cos(
                      ((index - 1) / Math.max(1, visible.length - 1)) *
                        Math.PI *
                        2 -
                        Math.PI / 2,
                    ) *
                      285 *
                      radius,
                  y:
                    290 +
                    Math.sin(
                      ((index - 1) / Math.max(1, visible.length - 1)) *
                        Math.PI *
                        2 -
                        Math.PI / 2,
                    ) *
                      185 *
                      radius,
                },
        })),
        ...edges
          .filter((edge) => ids.has(edge.source) && ids.has(edge.target))
          .map((edge) => ({
            data: {
              id: edge.id,
              source: edge.source,
              target: edge.target,
              display:
                edge.kind === "cosigner"
                  ? "co-signed"
                  : edge.count + (edge.count === 1 ? " tx" : " txs"),
              kind: edge.kind,
            },
          })),
      ],
      layout: { name: "preset", fit: true, padding: 24 },
      minZoom: 0.2,
      maxZoom: 2.5,
      style: [
        {
          selector: "node",
          style: {
            "background-color": "#EAE6DD",
            "border-color": "#767268",
            "border-width": 1.5,
            width: 32,
            height: 32,
            label: "data(display)",
            color: "#161614",
            "font-family": getComputedStyle(container.current).fontFamily,
            "font-size": 13,
            "text-background-color": "#faf9f6",
            "text-background-opacity": 0.95,
            "text-background-padding": "2px",
            "font-weight": 500,
            "text-valign": "bottom",
            "text-margin-y": 10,
            "text-wrap": "wrap",
            "text-max-width": "150px",
          },
        },
        {
          selector: 'node[role = "origin"]',
          style: {
            "background-color": "#D94E28",
            "border-color": "#FAF8F4",
            "border-width": 6,
            width: 56,
            height: 56,
            "font-weight": 600,
            "font-size": 14,
            color: "#161614",
          },
        },
        {
          selector: 'node[role = "service"]',
          style: {
            shape: "round-rectangle",
            "background-color": "#E4E6EB",
            "border-color": "#6D7380",
          },
        },
        {
          selector: 'node[role = "unverified"]',
          style: { "border-style": "dashed" },
        },
        {
          selector: "edge",
          style: {
            width: 1.5,
            "line-color": "#C8C2B6",
            "target-arrow-color": "#8A857B",
            "target-arrow-shape": "triangle",
            "curve-style": "bezier",
            label: "",
            "font-family": getComputedStyle(container.current).fontFamily,
            "font-size": 12,
            color: "#5B5952",
            "text-rotation": "autorotate",
            "text-background-color": "#FAF8F4",
            "text-background-opacity": 1,
            "text-background-padding": "3px",
          },
        },
        {
          selector: 'edge[kind = "cosigner"]',
          style: {
            "line-style": "dashed",
            "target-arrow-shape": "none",
            "line-color": "#8A8296",
          },
        },
        {
          selector: "node:selected",
          style: { "border-color": "#161614", "border-width": 3 },
        },
        {
          selector: "edge.highlight",
          style: {
            "line-color": "#D94E28",
            "target-arrow-color": "#D94E28",
            width: 2.5,
            label: "data(display)",
          },
        },
      ],
    });
    graph.current = core;
    core.on("tap", "node", (event) => select.current(event.target.id()));
    const resize = new ResizeObserver(() => {
      core.resize();
      core.fit(core.nodes(), 20);
    });
    resize.observe(container.current);
    return () => {
      resize.disconnect();
      core.destroy();
      graph.current = null;
    };
  }, [nodes, edges, showServices]);

  useEffect(() => {
    const core = graph.current;
    if (!core) return;
    core.nodes().unselect();
    const node = core.getElementById(selected);
    node.select();
    core.edges().removeClass("highlight");
    if (node.length && node.data("role") !== "origin")
      node.connectedEdges().addClass("highlight");
  }, [selected, nodes, edges, showServices]);

  useEffect(() => {
    const core = graph.current;
    if (!core) return;
    const tokens = getComputedStyle(document.documentElement);
    const color = (name: string) => tokens.getPropertyValue(name).trim();
    core.style()
      .selector("node").style({
        color: color("--ink"),
        "background-color": color("--paper-subtle"),
        "text-background-color": color("--map-paper"),
      })
      .selector('node[role = "origin"]').style({
        "background-color": "#D94E28", "border-color": color("--surface"), color: color("--ink"),
      })
      .selector('node[role = "service"]').style({
        "background-color": color("--paper-subtle"),
      })
      .selector("edge").style({
        color: color("--muted"),
        "line-color": color("--muted"),
        "target-arrow-color": color("--muted"),
        "text-background-color": color("--map-paper"),
      })
      .selector("node:selected").style({ "border-color": color("--ink") })
      .update();
  }, [theme, nodes, edges, showServices]);

  function zoom(multiplier: number) {
    const core = graph.current;
    if (core)
      core.zoom({
        level: core.zoom() * multiplier,
        renderedPosition: { x: core.width() / 2, y: core.height() / 2 },
      });
  }
  return (
    <div className="network-wrap">
      <div
        className="network-canvas"
        ref={container}
        role="img"
        aria-label="Interactive transaction network. Choose an address from the accessible list below to inspect its evidence."
      />
      <div className="graph-controls" aria-label="Network view controls">
        <button onClick={() => zoom(1.2)} aria-label="Zoom in">
          <Plus size={17} />
        </button>
        <button onClick={() => zoom(0.8)} aria-label="Zoom out">
          <Minus size={17} />
        </button>
        <button
          onClick={() => graph.current?.fit(graph.current.nodes(), 20)}
          aria-label="Fit network"
        >
          <Crosshair size={17} />
        </button>
      </div>
    </div>
  );
}
