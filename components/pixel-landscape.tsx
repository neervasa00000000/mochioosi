"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "./theme";

const WIDTH = 640;
const HEIGHT = 192;

function drawWater(
  context: CanvasRenderingContext2D,
  frame: number,
  night: boolean,
) {
  context.fillStyle = night ? "#769393" : "#d4dfca";
  context.globalAlpha = night ? 0.45 : 0.6;
  for (let index = 0; index < 24; index++) {
    const x = 242 + ((index * 47) % 170);
    const y = 134 + ((index * 17) % 53);
    const shift = (Math.floor(frame / 5 + index) % 3) - 1;
    if ((Math.floor(frame / 10) + index) % 4 !== 0)
      context.fillRect(x + shift, y, 2 + (index % 5), 1);
  }
  context.globalAlpha = 1;
}

function drawKoi(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  frame: number,
) {
  // Every square is one source pixel. The tail changes on alternating frames.
  context.fillStyle = "#c8744b";
  context.fillRect(x, y, 4, 2);
  context.fillRect(x - 1, y + (frame % 2), 1, 1);
  context.fillStyle = "#f4dfbe";
  context.fillRect(x + 1, y, 2, 1);
  context.fillStyle = "#536f69";
  context.fillRect(x + 4, y, 1, 1);
}

function drawGarden(
  context: CanvasRenderingContext2D,
  frame: number,
  night: boolean,
) {
  if (night) {
    for (let index = 0; index < 10; index++) {
      const x = index < 5 ? 35 + index * 23 : 493 + (index - 5) * 26;
      const y = 113 + ((index * 13) % 45);
      const lit = (Math.floor(frame / 8) + index * 3) % 9 < 3;
      context.fillStyle = lit ? "#e4d68c" : "#899b7b";
      context.globalAlpha = lit ? 0.95 : 0.18;
      context.fillRect(x, y + (Math.floor(frame / 18 + index) % 2), 1, 1);
    }
  } else {
    context.fillStyle = "#d6a5aa";
    context.globalAlpha = 0.8;
    for (let index = 0; index < 7; index++) {
      const age = (Math.floor(frame / 3) + index * 11) % 65;
      const x = index < 4 ? 30 + index * 14 : 570 + (index - 4) * 18;
      context.fillRect(x + (Math.floor(age / 7) % 4), 74 + age, 1, 1);
      if (index % 2 === 0)
        context.fillRect(x + 1 + (Math.floor(age / 7) % 4), 75 + age, 1, 1);
    }
  }
  context.globalAlpha = 0.65;
  drawKoi(
    context,
    279 + (Math.floor(frame / 14) % 48),
    157,
    Math.floor(frame / 7),
  );
  drawKoi(
    context,
    367 - (Math.floor(frame / 18) % 44),
    175,
    Math.floor(frame / 9),
  );
  context.globalAlpha = 1;
}

export function PixelLandscape() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();
  const [paintedTheme, setPaintedTheme] = useState<string | null>(null);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const night = theme === "dark";
    const image = new Image();
    const alternate = new Image();
    alternate.src = night ? "/pixel-garden-day.png" : "/pixel-garden-night.png";
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let request = 0;
    let visible = false;
    let loaded = false;
    let frame = 0;
    let lastDraw = 0;

    context.imageSmoothingEnabled = false;

    function paint() {
      if (!loaded) return;
      context!.drawImage(image, 0, 0, WIDTH, HEIGHT);
      drawWater(context!, frame, night);
      drawGarden(context!, frame, night);
    }
    function tick(now: number) {
      request = 0;
      if (!visible || document.hidden || motion.matches || !loaded) return;
      if (now - lastDraw >= 100) {
        frame++;
        paint();
        lastDraw = now;
      }
      request = requestAnimationFrame(tick);
    }
    function resume() {
      cancelAnimationFrame(request);
      request = 0;
      if (motion.matches) {
        frame = 0;
        paint();
      } else if (visible && !document.hidden && loaded) {
        request = requestAnimationFrame(tick);
      }
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      resume();
    });
    observer.observe(element);
    image.onload = () => {
      loaded = true;
      paint();
      setPaintedTheme(theme);
      resume();
    };
    image.src = night ? "/pixel-garden-night.png" : "/pixel-garden-day.png";
    motion.addEventListener("change", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      image.onload = null;
      cancelAnimationFrame(request);
      observer.disconnect();
      motion.removeEventListener("change", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [theme]);

  return (
    <div className="pixel-landscape" aria-hidden="true">
      {/* Show the supplied scene before JavaScript and while a theme image decodes. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={theme === "dark" ? "/pixel-garden-night.png" : "/pixel-garden-day.png"} width={WIDTH} height={HEIGHT} alt="" decoding="async" />
      <canvas ref={canvas} width={WIDTH} height={HEIGHT} style={{opacity: paintedTheme === theme ? 1 : 0}} />
    </div>
  );
}
