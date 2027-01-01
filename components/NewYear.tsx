"use client";

import { useRef } from "react";

const COLOURS = ["#ffd166", "#ff8a5b", "#5fd3c7", "#c8b5f2", "#ff6fa3", "#ffffff"];

/** Fixed firework bursts behind the greeting: [left %, top %, size px, colour, delay s]. */
const BURSTS = [
  [7, 32, 92, 0, 0],
  [17, 74, 58, 2, 1.1],
  [84, 24, 66, 4, 0.6],
  [88, 70, 104, 1, 1.5],
  [95, 26, 52, 3, 0.3],
] as const;

/** The New Year greeting at the top of the 1 January 2027 edition. Tapping the button sets off more fireworks. */
export default function NewYear() {
  const box = useRef<HTMLElement>(null);

  function launch() {
    const el = box.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { width, height } = el.getBoundingClientRect();
    for (let b = 0; b < 4; b++) {
      const x = width * (0.1 + Math.random() * 0.8);
      const y = height * (0.15 + Math.random() * 0.5);
      const reach = 60 + Math.random() * 60;
      for (let i = 0; i < 26; i++) {
        const dot = document.createElement("i");
        dot.className = "ny-dot";
        dot.style.cssText = `left:${x}px;top:${y}px;background:${COLOURS[(i + b) % COLOURS.length]}`;
        el.appendChild(dot);
        const angle = (i / 26) * Math.PI * 2;
        const far = reach * (0.55 + Math.random() * 0.45);
        const dx = Math.cos(angle) * far;
        const dy = Math.sin(angle) * far;
        dot.animate(
          [
            { transform: "translate(0, 0) scale(1)", opacity: 1 },
            { transform: `translate(${dx}px, ${dy}px) scale(1)`, opacity: 1, offset: 0.55 },
            { transform: `translate(${dx * 1.1}px, ${dy + 46}px) scale(0.2)`, opacity: 0 },
          ],
          { duration: 1300, delay: b * 190, easing: "cubic-bezier(0.15, 0.7, 0.4, 1)", fill: "both" },
        ).onfinish = () => dot.remove();
      }
    }
  }

  return (
    <section className="ny" ref={box} aria-label="New Year greeting">
      <div className="ny-sky" aria-hidden>
        {BURSTS.map(([x, y, size, colour, delay]) => (
          <svg key={x} viewBox="-50 -50 100 100" width={size} height={size} style={{ left: `${x}%`, top: `${y}%`, color: COLOURS[colour], animationDelay: `${delay}s` }}>
            {Array.from({ length: 12 }, (_, i) => (
              <g key={i} transform={`rotate(${i * 30})`}>
                <line y1="-16" y2="-36" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
                <circle cy="-45" r="2.6" fill="currentColor" />
              </g>
            ))}
          </svg>
        ))}
      </div>
      <p className="ny-title">
        Happy New Year <b>2027!</b>
      </p>
      <p className="ny-text">Thank you for reading. Here’s to a year of reading deep, thinking clearly and staying curious.</p>
      <p className="ny-fact">
        <b>Fun fact:</b> 2027 is a prime number. So yes, we’re all in our prime this year.
      </p>
      <button type="button" className="ny-go" onClick={launch}>
        <span aria-hidden>🎆</span> Light the fireworks
      </button>
    </section>
  );
}
