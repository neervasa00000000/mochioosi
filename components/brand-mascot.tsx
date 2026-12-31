"use client";

import { useEffect, useRef, useState } from "react";
import type { MascotController } from "@/lib/mochi-mascot.mjs";

export function BrandMascot({
  className,
  animated = true,
}: {
  className: string;
  animated?: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!animated || !canvas.current) return;
    let disposed = false;
    let mascot: MascotController | undefined;
    const element = canvas.current;
    import("@/lib/mochi-mascot.mjs")
      .then((module) =>
        disposed ? undefined : module.attachMochiMascot(element),
      )
      .then((controller) => {
        if (!controller) return;
        if (disposed) controller.destroy();
        else {
          mascot = controller;
          setReady(true);
        }
      })
      .catch(() => {
        /* The static official mascot remains visible. */
      });
    return () => {
      disposed = true;
      mascot?.destroy();
    };
  }, [animated]);
  return (
    <span
      className={className + " brand-mascot"}
      data-ready={ready || undefined}
      aria-hidden="true"
    >
      {/* Static branding also works before hydration or if canvas is unavailable. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/brand/mascot.png"
        width="80"
        height="80"
        alt=""
        draggable={false}
      />
      {animated && <canvas ref={canvas} width="80" height="80" />}
    </span>
  );
}
