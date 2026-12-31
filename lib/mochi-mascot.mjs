const DATA = {
  body: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAAEwUlEQVR4nO2aMWgbVxiAP5US6skZkjpZDKFBxRaJImjtNoOylJoOLRiCnYIHYwjdnOymU+leZQ2YDoY6IZDBkNDSpRqaOAo4apBFREOgi2O5Qzo5eFGH6396Ot2ddHfvTqb832L7dO//3/vuf+/enQWKoiiKoiiKoiiKoiiKoiiKoiiKoijHmlzchpemPuoAbK1MsNs6pDizwMlzZ/rO++3OLcpXL7h///3HnwB8ub4fNzVbKxMAnLp43j1WvfecK4urfee+efWa+pO7TOfH3JzPmk9jj9vLu7YCgdNZoEdkcWaB6r277t/T+THAkRBHosgDR5qZx68vaWNVoPDm1WtX4slzZyiyQP2JI3G3ddgjMS67rUP3d2/1ZyUPUhII/YMozvhLNKdhGDL1pb0Z1y9fVqQm0A+RaK6JAO+dLYS2e7vX6BXdeu7GGzWZCRyfbAJQnuzKGyTOe97bvYYTw70ATsx//pqy1MvoZCJQ5MHw0vww24pMiT8qie/YCiTrm/eYKQ+cgZuDj4Nf+/HJZmAf0sRKBU7nx9yFXTpcvnqhZ7p6SSrRD2dqN93tjayRcsNKA2sVCL3yRonkT7v6wOIaKFUYdLXNTa8M0NyaDIu5hQm7UIP6Y4tEjzTm45ww7L4O4gmMGz+NxzjIcBsTR9awcaJItY11gd4Bnrp43pq8sJxZ5PHD6k3Ej6wGNQp5YOl1lnCifC3w/KPqZtxUoZwoX+P9qY9pN2sD8x7r11kykCDa2Jdo5gzKnUZek1hXwlt9g+SZtJu1xAOKks+b03YVRl4Dk8gDp1LCpvogoubz5pR+yziSkmgKxxkM/DfdjHVrmIqMm8vMmcZ0ji0w6YCgu24NGpiNXJKvDbBeSRxLiDSF/e68Ngib1rbkmdicxrH2gUnWsCD8JKYhT+LawuqTyMFPv/YdO/31Z0O3n1uusPSpI2zjUQ3WK+xsb2SWPw6RKlBu/XPLzhoStHmNQ2l2CXDEbTyq9R23gfRX+m9jK5NoH/jzjzeA4E1sVPxkRanAMNKQBwmfhW1XoldWWvJskvhZWJBqhOQVWZpdSizPvKhecTafhWNXoLcTc8sVdy/XbtYiVWVpdilwrQv7zA8z91F1M1V5kPCNtOC3n9pamejZLgxTlSJqZ3uj5/dBmBfrqLrp+50b2+IEa0GDNqVekWDnpuOt8CBxkJ48sCjQJIrMJIxKmklqScIek5KKDBMH2cmDDP6plCvkyV8u8eL2HffYV9vjsP0wQdRxoCvww+uLALR+36HTaCWIG51UBEr15Qp595gMUkSu3lx0P7v1g3PMb/ASw+98iQmOPDn/EnSyqsJM/q35wcRpAF7uH7hCRAI4cirXv+Pxg2/cY3s7jwGYX6tz4/a3PedDV6zEzrbujH6kFdivCr+Y/7zvvIf3f6HTaHH/+yIAZ0ufuJ+ZEnOFfGB7k06j9f9aA4XVm4s9VZS/XHJ/vmi0mF+ruxJN5tfq7nkv9w+A7nT1xs16/YOM78JmNXoxq9BEqm8QprwsKzCTRObbG79NdLtZC33QH6ZdltJMMv2ONAS/uckV8qF3YZvvHm2SaQUOy7Pm01ycNtF6ZYfUvxsTFRExKiGKoiiKoiiKoiiKoijKceZf1rk+BrAXFZ4AAAAASUVORK5CYII=",
  ears: [
    [
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAAA60lEQVR4nO3ULW4CURSA0UvZAGISapuMwUwq6psuoLqeBbCkrgDHDtAVDYgaVB0Jpito1STzmISkzEPwOMfNT14yX+6dCAAAAIB/GA094HH29Nu9/vz6GHzmNRn0scfxum4l5F2ug1bzaXJ9Km5Jzp6SbqA2XtXUcdjs4vV9n7xb8jQODriaT6Nq6uTZYbOLiEhClhox2wp3VU0dVVMna13qSmcJuF5u4+d71rvfRmxDlhgx6wSOxi+xXm6Te+16lxox+wo/vy1601hyxIv8AycP971pLDkiAAAAAAAAAAAAAAAAAAAAAADcjD/GnDyDeULsZQAAAABJRU5ErkJggg==",
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAABEElEQVR4nO3VsUrDUBQG4FN9AB0CdRKELB2MHYqj4gO4ie59AB/GB3AX3PIEOjtIBQvSyU3o4uRYp5amlULSDnL7fVPuzbkJ+TmHRAAAAADU0GpyqNvpTebXr8OXRs9JQe0PXwxv3jYGuVP3wGJIZb89u+52epNVAadorQ6chpcVeYwHo7i8/6rUbkNHNg6w7LcjK/LKvfFgFBFRCTL1EGuP8CpZkUdW5Etjvcl3/Ddr/YXLfjveP37i5PQ69g6HS3WLHZliN26sA1u7F/H8+FbZm474tCNT7MaNjvD5zW18f3Yqe6mH2Hik/hrj/aODSs3Tw12cXR3P1tsw0gAAAAAAAAAAAAAAAAAAAAAAkLRfL+FQDWL+EycAAAAASUVORK5CYII=",
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAAA+UlEQVR4nO3UMUoDQRSA4Re9QIqFpA1sk2ZjIek9gG0OkIN5gnS5QWoLSUBBUqUT0lhZajWwY0BQRwjj93Wzuwy7P282AgAAAOAbBqU2uppev/fXD0/3xfY+Z0U+8nO8vtpDXpTecL0cZeuv4tbgV9PRj5PCNV0bx+0+bu9esmdrncQiAdfLUTRdm907bvcREVnIGiMWP8JJ07XRdG12pGs8zsUCbla7eD1MT66niClkbRGLT+Dg8iY2q112LR3vGiP+OGD///f4/Baz+SKGk3FERMzmi0Kvd/7+5B84nIxPJrHmKQQAAAAAAAAAAAAAAAAAAAAAgH/jA0qiPYOWIBEwAAAAAElFTkSuQmCC",
    ],
    [
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAAA8klEQVR4nO3VsUrDUBSA4dPaxa1DQddCEeJQHNzFB3B298F8AHHzDRxLB9sOXTp1E7r0CXRKiUEtwr3EhO/bQsLNyc+BRAAAAAD8Qa/pAXK6Kq4/qtdv63ny7+1kwHq4qtQR+ykP+w/q8V4ezrK+rzMb+F240XQSu+UmIiLuHt8P91JuYScCVuOVGzeaTr48s1tuDhFTBhykOqgp9Xj1cLm1OmAZ76eti4jYb4tYzJ7i8uI0ywyt/Ykci/f6vIreyW32OVq5gcfi7bdF3NznjxfRwg38LV65dcPxeTPDAQAAAAAAAAAAAAAAAAAAAABA130C0/07J+JC/5cAAAAASUVORK5CYII=",
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAABAUlEQVR4nO3VMU4CQRSA4Yfa2JNwAWKyFoSCnngAa3oO4JE8gKHjBpTGQqGwITGh0oRCToCVZHcjEsOssvh93WYnk9k/b7IRAAAAAD/Q+OsD/JZu1lvnnx+fH5J8+9EHLIfLSxHxZN8NDlU3663z8cbDVuG9CdyiPHHjYSuanXYsp/OIiLi+fdu8SxHxqAJ+NXHNTruwZjmdbyKmCHi27waHohyvHK4qtZ/Az3DbJi4iYrXI4un+Li4vzpNOX0TNfyK74k1Gs2icXlV6htpe4V3xVoss+oNq40XU8Ap/F24ymkV/cFNY//7yWtn1BQAAAAAAAAAAAAAAAAAAAACAf+cDkK5NfuDqC2AAAAAASUVORK5CYII=",
      "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAAA/0lEQVR4nO3WvUrDYBSA4VN1cetQsGuhCHVoHaS7F+DaC/DCvABx8w4cxUErKEgnN6GLk6NOCTFoi5IfvvA8W0hITl4OJBEAAAAAf9Bre4A6HE9OPovH9893tb1npwKWwxXVFXGnjpu2oRzv+vygked2YgN/ijeYjmO9XEVExNnFW36u6k1MPmAxXrZ1g+n42zXr5SqPWHXAvSpv1rRyvHK4JiQbMIv329ZFRLy/TuLh9jKODvdrmyPJj8i2eDdXj9HbPW1kliQDbjObLyIioj8axmy+iKeXjzz2pl+d/0gu4KbtyzavPxq2MxwAAAAAAAAAAAAAAAAAAAAAAHTdF2MtPFK3t2IMAAAAAElFTkSuQmCC",
    ],
  ],
  tails: [
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAABhUlEQVR4nO3asUoDQRSF4bNiPa2VvXYKgs1WFlqIb2Al+AQiPsMitoIIeQmxsLGytLCKklYb2zQpY2PCGjVO9l6jM/t/VRLChBzOzM4OKwEAAAAAAAAAAAAAAAAAAAAAkrW2ujH0HK/wHOyvNAnl4fHe5b9nEaAk3RxuTQ3x5K4vSarKMH7tEeKCdYBUVGVQVQZtn52PP/OYzovWAf6LncvbYth/igqk3kKrbKZwXWyQ65v7kmxTuTVT+Le0OsCqDJJsa2GWARZhZW5LU5YBzhMBGmUZYMxV+OXiyOW3sgswdgvT7Q1c9oLZBRhjsn2WfWB2G+nn093oLUm9hU1DzKqBs4TnJYt74SbBsQa+82idZQ1MsoHW0LzaJyXYwJ/C2+u8zjSe9VA1uQCtPNsnJRjg8vH11MZcHSx928Jub/DhfWuP9C0h1nkc6ScZYJN1cNS++vT1aGCSV+HJqfiVqgyfvucdnpTorZx16nmFJyUUoNcTBZ7hZcn70Q0AAAAAAAAAGHkDUA+VP1GJ9hUAAAAASUVORK5CYII=",
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAABgklEQVR4nO3aIU4DQRjF8bcEgxmLqiWAQiBXIUA0XIKEExDCGTYNloSQcAmCwFQhEahCaovB1lQuBjalLGU686XpDP+fapt22ry8md2drQQAAAAAAAAAAAAAAAAAAAAASN7ezn5tMU5hMciqCAnl+eUpKoOsApSkh9ODuSFePI4lSVXpmscxIa6FfjBVVelUlU6Hl1fNazHTed3kV62Qo5t+UY9fvQKZbmGoLBtYuG2vKTndwlBZBrhM/z7AqnSSwtfBbAP0ncaxsg1wWQgwUrYB+pzKvF2fRX9PlgH6ngcOhhPOA9v4HkB2tzaao3Co7K5EJGnU69YW09NHdg0c9bom21S+smlgSHCsgZ8sWhe6pZVsA2NDs2iflGgD/wrv+PZ9ofHYUF2QVfukRAPsnN/PbczdyeavLRwMJ9+ex94TSTLAUF/hWbVPSjTAkDWwLbzY9kmJHoVnp2GbqnQ/3mcdnpTobc3Ym+JW4UkJBWj1TwLL8LJkFTQAAAAAAAAAzPoAEraGjAXdbJAAAAAASUVORK5CYII=",
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAABf0lEQVR4nO3aoU4DQRSF4bMEvRaFB4dArkKAaHgJEp6AEJ5h02BJCAkvQRAYFBKBKqS2GGxN5SIITVlK2d47aTo3/6fapt1uTs5MZ2crAQAAAAAAAAAAAAAAAAAAAABC2Nvdb7zHKFKcyDqxhPLy+mzOIVyAkvRwerAwxIunsSSprsrpY2uIG5YP5a6uStVVqcPLq+lr1uG8meys1sjRzWPRjN86BTLbQouwDSzKnU5DcraFFmEDXBUC1NcwlmzzYOgAuw5jj9ABrgIBOoUOsMtS5v36zPUdYQPsug4cDCesA63a7bNczoW8Ehn1e413aHYVroGjfs+9RbWMMA20BOed/6QgDUzROut2VrYN9IaWon1Spg38L7zj24+ljufZkc4yQK9U7ZMyDXD7/H5hY+5Otv5s4WA4+fHc0z4p0wCtvsNL1T4p0wAtc+C88LztkzL9FW4Pw3nqqvz1vtThSZne1vTeEE8VnpRRgCn+RSClDS+kVEEDAAAAAAAAQNsn0yKJjHJ8KWUAAAAASUVORK5CYII=",
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAABjklEQVR4nO3ZrU4DQRiF4VOCXluFB4dArkKAaLiJJhhsQ7iGTYMlISTcBEGAQCERqEJqi8HWVBbVpixtmflmm3S+vI/q72Z6cmZmdysBAAAAAAAAAAAAAAAAAAAAAFw5PDiaWr/banIg28QSyvvHW3QebgOUpKfz47UhXr2OJUlVWcwfx4a4Yx2cB1VZqCoLnVzfzF+Lbe5u46PaIqd3L63p+DMokMUWxnDfwFaxHzQlF1sYw32Am+Y+wNAp/Ny7MB3ffYChU9jKfYCbRoCJ3AcYsgZ+3fbMx3cdYOgGMhhOTOeAkvMAQ9TbF3sp5/ZKZNTvTFOmZiiXDRz1O+bbU7FcNdASXMr6JzlqYBOts9wPzLqBqaGltk/KuIH/hXd2/x11PEv7pEzvSIeE99Btr3y/3jxreFKmDdy7fFz7gx+67ZUNHAwnv56nhCdlGqDVLLzUdW9RlgFa1r9l4aW2T8p0F65Pw2WqsvjzuabDkzLdRFL+CJeaC0/KKMDU0GaaDM+lpoIGAAAAAAAAgLofoMSUt2xyb1YAAAAASUVORK5CYII=",
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAABiklEQVR4nO3ZIU/DQBjG8WcEXTuFB4dAViEwC19iCQa7ED5Ds2BJMHyJBQEaiUANMjsMdmZyqDajdOO96y3ZXf8/1TVdc3ny3N3WSgAAAAAAAAAAAAAAAAAAAACAJJ2enK1cv9PbxUD2iU8o7x9v5lySD1CSnq/Ot4Z4+7qQJBV5Vh1bQzxoO7gUFHmmIs90cXdfnbM2txMNXC0+TWG8jK5pYJNedmwKY72BVp0IcJcIsKbIM0n2NbAzAVqnsavOBLgrnQnQshOzC29gCe/rYeR17+QDtP4GnM6WVftcJB+gRb19Lv+FD4OPZo/Mx4OV79S0SraB8/HA+SmMj+Qa6BOc7/onJfQwwbdx6+G5rH2lqBvYdpq2aV4p2jXwv/AuH7+d7ufTPiniANsK0T4p4gCPbp62NmYy7G9s4XS2/PXZt31SxAH6KsML0T4p0l3Yuv5Nhv3qXFNwbZpXinIXrk/BJkWe/bkudHhSpA30ede7LlR4UkQBtg2tFDK8JIUKGgAAAAAAAADqfgDgBpsedWw7ngAAAABJRU5ErkJggg==",
  ],
  eyes: [
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAAAk0lEQVR4nO3WMQrCQBCG0VG8jJ0Bj5Hj5hiBtfM42mowacKOOL7XZZsfPnYhEQAAAAAAAAAAAAAAdRyyhi7n6+P1+3af07Z7OmaMLOOtnf2ilIAREa1N0dr0dlYhYveAFSJtOWUNDcOYNZUq7QlXJeBOAu701YAV/gW7B6wQaUvKDfwUsXpYAAAAAAAAAAAAgL/1BICNGWr+PWdqAAAAAElFTkSuQmCC",
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAFAAAABQCAYAAACOEfKtAAAAmElEQVR4nO3WsQ3CMBBA0QOxDB2RGCPjZgwk0zEOaUmECysSF4f3Orvx+cuFIwAAAAAAAAAAAAAAjuOUPUCr2/X+/lw/X4/UO5wzD2+1jlfb+6WuAkZElDJFKdNiLzNiNwGzX1rNJXuAVsMwZo+w0M0L3CsBNxJwo0MEzPwLdhMw+8Nc003AiO8R9xoWAAAAAAAAAAAA4G/NYRQZalK23QEAAAAASUVORK5CYII=",
  ],
  bounds: [
    [24, 36, 32, 47],
    [42, 36, 50, 47],
  ],
};
const SIZE = 80;
export function gazeOffset(px, py, cx, cy, max = 2, dead = 12) {
  const x = px - cx,
    y = py - cy,
    d = Math.hypot(x, y);
  if (d <= dead) return [0, 0];
  const a = Math.min(1, (d - dead) / 85) * Math.min(2, Math.max(0, max));
  return [(x / d) * a, (y / d) * a];
}
const load = (src) =>
  new Promise((resolve, reject) => {
    const a = new Image();
    a.onload = () => resolve(a);
    a.onerror = () => reject(new Error("Mascot sprite failed to load"));
    a.src = src;
  });
export async function attachMochiMascot(
  canvas,
  {
    blink = true,
    ears = true,
    tail = true,
    trackGlobal = true,
    maxShift = 2,
  } = {},
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("A Canvas 2D context is required");
  const [body, eye0, eye1, ...rest] = await Promise.all(
    [DATA.body, ...DATA.eyes, ...DATA.ears.flat(), ...DATA.tails].map(load),
  );
  const es = [rest.slice(0, 3), rest.slice(3, 6)],
    ts = rest.slice(6);
  canvas.width = SIZE;
  canvas.height = SIZE;
  ctx.imageSmoothingEnabled = false;
  canvas.style.imageRendering = "pixelated";
  canvas.style.backgroundColor = "transparent";
  const media = window.matchMedia("(prefers-reduced-motion: reduce)");
  let gx = 0,
    gy = 0,
    x = 0,
    y = 0,
    last = "",
    raf = 0,
    dead = false,
    clock = performance.now(),
    blinkEnd = 0,
    blinkAt = clock + 2700;
  let earAt = clock + 1900,
    earStart = -Infinity,
    earSide = 0,
    tailAt = clock + 700,
    tailStart = -Infinity,
    touchTimer = 0;
  let lastPointer = null,
    lastReaction = -Infinity;
  const listener = trackGlobal ? window : canvas;
  function reset() {
    gx = gy = 0;
    lastPointer = null;
  }
  function lookAt(px, py) {
    if (media.matches || document.hidden) return;
    const r = canvas.getBoundingClientRect();
    [gx, gy] = gazeOffset(
      px,
      py,
      r.left + (r.width * 37) / 80,
      r.top + (r.height * 41) / 80,
      maxShift,
    );
    const now = performance.now();
    if (
      lastPointer &&
      Math.hypot(px - lastPointer[0], py - lastPointer[1]) > 80 &&
      now - lastReaction > 850 &&
      !media.matches
    ) {
      earSide = gx < 0 ? 0 : 1;
      earStart = now;
      lastReaction = now;
    }
    lastPointer = [px, py];
  }
  function pointer(e) {
    lookAt(e.clientX, e.clientY);
    if (e.pointerType === "touch") {
      clearTimeout(touchTimer);
      touchTimer = setTimeout(reset, 1400);
    }
  }
  function out(e) {
    if (e.relatedTarget === null) reset();
  }
  function vis() {
    cancelAnimationFrame(raf);
    reset();
    x = y = 0;
    if (document.hidden) return;
    const n = performance.now();
    blinkAt = n + 2200;
    earAt = n + 1600;
    tailAt = n + 900;
    blinkEnd = 0;
    earStart = tailStart = -Infinity;
    draw(0, 0, 0, 0, 2, false);
    if (!media.matches && !dead) raf = requestAnimationFrame(tick);
  }

  function draw(dx, dy, l, r, t, b) {
    const key = [dx, dy, l, r, t, b].join(",");
    if (last === key) return;
    last = key;
    ctx.clearRect(0, 0, SIZE, SIZE);
    ctx.drawImage(ts[t], 0, 0);
    ctx.drawImage(body, 0, 0);
    ctx.drawImage(es[0][l], 0, 0);
    ctx.drawImage(es[1][r], 0, 0);
    if (b) {
      ctx.fillStyle = "#302934";
      for (const [x0, y0, x1, y1] of DATA.bounds) {
        const m = Math.floor((y0 + y1) / 2);
        ctx.fillRect(x0, m - 1, 2, 2);
        ctx.fillRect(x0 + 2, m, x1 - x0 - 4, 2);
        ctx.fillRect(x1 - 2, m - 1, 2, 2);
      }
    } else {
      ctx.drawImage(eye0, dx, dy);
      ctx.drawImage(eye1, dx, dy);
    }
  }
  function tick(now) {
    if (dead || document.hidden || media.matches) return;
    const reduced = media.matches;
    if (reduced) {
      x = gx;
      y = gy;
    } else {
      x += (gx - x) * 0.24;
      y += (gy - y) * 0.24;
    }
    if (!reduced && !document.hidden) {
      if (blink && now >= blinkAt) {
        blinkEnd = now + 125;
        blinkAt = now + 2900 + Math.random() * 3100;
      }
      if (ears && now >= earAt) {
        earStart = now;
        earSide = Math.random() < 0.5 ? 0 : 1;
        earAt = now + 2500 + Math.random() * 2600;
      }
      if (tail && now >= tailAt) {
        tailStart = now;
        tailAt = now + 2300 + Math.random() * 1300;
      }
    }
    let lr = [0, 0],
      t = 2;
    const et = now - earStart;
    if (ears && !reduced && et >= 0 && et < 330) {
      lr[earSide] = et < 100 ? 1 : et < 185 ? 2 : et < 265 ? 1 : 0;
    }
    const tt = now - tailStart;
    if (tail && !reduced && tt >= 0 && tt < 800) {
      const sequence = [2, 3, 4, 3, 2, 1, 0, 1, 2, 2];
      t = sequence[Math.min(sequence.length - 1, Math.floor(tt / 80))];
    }
    draw(
      Math.round(x),
      Math.round(y),
      lr[0],
      lr[1],
      t,
      blink && !reduced && now < blinkEnd,
    );
    raf = requestAnimationFrame(tick);
  }
  listener.addEventListener("pointermove", pointer, { passive: true });
  listener.addEventListener("pointerdown", pointer, { passive: true });
  window.addEventListener("pointerout", out, { passive: true });
  window.addEventListener("blur", reset);
  document.addEventListener("visibilitychange", vis);
  if (!trackGlobal) canvas.addEventListener("pointerleave", reset);
  media.addEventListener("change", vis);
  draw(0, 0, 0, 0, 2, false);
  if (!media.matches && !document.hidden) raf = requestAnimationFrame(tick);
  return {
    lookAt,
    reset,
    blinkNow() {
      if (!media.matches && blink) blinkEnd = performance.now() + 125;
    },
    wiggle() {
      if (!media.matches) {
        const n = performance.now();
        earStart = n;
        tailStart = n;
        earSide = 1;
      }
    },
    destroy() {
      dead = true;
      media.removeEventListener("change", vis);
      cancelAnimationFrame(raf);
      clearTimeout(touchTimer);
      listener.removeEventListener("pointermove", pointer);
      listener.removeEventListener("pointerdown", pointer);
      window.removeEventListener("pointerout", out);
      window.removeEventListener("blur", reset);
      document.removeEventListener("visibilitychange", vis);
      if (!trackGlobal) canvas.removeEventListener("pointerleave", reset);
    },
  };
}
export const attachMochiEyes = attachMochiMascot;
