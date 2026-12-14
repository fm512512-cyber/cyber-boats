import { useEffect, useRef } from "react";

/** Faint falling hex code in the background (green and blue), like terminals in sci-fi movies. */
export default function CodeRain() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const size = 16;
    const chars = "0123456789ABCDEF";
    let w = 0;
    let h = 0;
    let drops: number[] = [];
    let raf = 0;
    let last = 0;

    const resize = () => {
      w = canvas.width = window.innerWidth;
      h = canvas.height = window.innerHeight;
      drops = Array.from({ length: Math.floor(w / size) }, () => Math.random() * (h / size));
    };
    resize();
    window.addEventListener("resize", resize);

    const tick = (t: number) => {
      raf = requestAnimationFrame(tick);
      if (t - last < 90 || document.visibilityState === "hidden") return;
      last = t;
      ctx.fillStyle = "rgba(2, 8, 9, 0.14)";
      ctx.fillRect(0, 0, w, h);
      ctx.font = `${size}px "Chakra Petch", monospace`;
      for (let i = 0; i < drops.length; i++) {
        ctx.fillStyle = Math.random() < 0.18 ? "#35d8ff" : "#2dffa8";
        ctx.fillText(chars[(Math.random() * chars.length) | 0], i * size, drops[i] * size);
        if (drops[i] * size > h && Math.random() > 0.975) drops[i] = 0;
        drops[i] += 1;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={ref} className="code-rain" aria-hidden="true" />;
}