"use client";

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
    const core = cytoscape({
      container: container.current,
      elements: [
        ...visible.map((node, index) => ({
          data: {
            id: node.address,
            label: node.label,
            display: node.label + "\n" + short(node.address),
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
                      285,
                  y:
                    290 +
                    Math.sin(
                      ((index - 1) / Math.max(1, visible.length - 1)) *
                        Math.PI *
                        2 -
                        Math.PI / 2,
                    ) *
                      185,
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
      layout: { name: "preset", fit: true, padding: 70 },
      minZoom: 0.35,
      maxZoom: 2.5,
      wheelSensitivity: 0.2,
      style: [
        {
          selector: "node",
          style: {
            "background-color": "#e7eeea",
            "border-color": "#6b897d",
            "border-width": 1.5,
            width: 42,
            height: 42,
            label: "data(display)",
            color: "#3d4b4a",
            "font-family": "Arial, sans-serif",
            "font-size": 11,
            "font-weight": 500,
            "text-valign": "bottom",
            "text-margin-y": 12,
            "text-wrap": "wrap",
            "text-max-width": "150px",
          },
        },
        {
          selector: 'node[role = "origin"]',
          style: {
            "background-color": "#ed744a",
            "border-color": "#fff5ef",
            "border-width": 9,
            width: 59,
            height: 59,
            "font-weight": 700,
            "font-size": 12,
            color: "#1f302e",
          },
        },
        {
          selector: 'node[role = "service"]',
          style: {
            shape: "round-rectangle",
            "background-color": "#e5e5e9",
            "border-color": "#a6a8b0",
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
            "line-color": "#b6c8be",
            "target-arrow-color": "#93ada0",
            "target-arrow-shape": "triangle",
            "curve-style": "bezier",
            label: "data(display)",
            "font-size": 10,
            color: "#77867f",
            "text-rotation": "autorotate",
            "text-background-color": "#f6f8f6",
            "text-background-opacity": 1,
            "text-background-padding": "4px",
          },
        },
        {
          selector: 'edge[kind = "cosigner"]',
          style: {
            "line-style": "dashed",
            "target-arrow-shape": "none",
            "line-color": "#ada7bc",
          },
        },
        {
          selector: "node:selected",
          style: { "border-color": "#152e27", "border-width": 3 },
        },
        {
          selector: "edge:selected",
          style: { "line-color": "#477660", width: 3 },
        },
      ],
    });
    graph.current = core;
    core.on("tap", "node", (event) => select.current(event.target.id()));
    const resize = new ResizeObserver(() => {
      core.resize();
      core.fit(undefined, 65);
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
  }, [selected, nodes, showServices]);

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
          onClick={() => graph.current?.fit(undefined, 65)}
          aria-label="Fit network"
        >
          <Crosshair size={17} />
        </button>
      </div>
      <span className="graph-hint">
        Select an address to inspect its connections
      </span>
    </div>
  );
}
