// A short burst of confetti when a task is finished. Decoration only.
const COLOURS = ["#ee741e", "#ffb648", "#10b981", "#38bdf8", "#f472b6", "#a78bfa"];

export function celebrate() {
  const layer = document.querySelector(".staff-layer");
  if (!layer || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const box = document.createElement("div");
  box.className = "staff-confetti";
  for (let i = 0; i < 90; i++) {
    const piece = document.createElement("span");
    piece.style.setProperty("--x", `${(Math.random() - 0.5) * 90}vw`);
    piece.style.setProperty("--y", `${30 + Math.random() * 60}vh`);
    piece.style.setProperty("--r", `${(Math.random() - 0.5) * 900}deg`);
    piece.style.animationDelay = `${Math.random() * 0.2}s`;
    piece.style.background = COLOURS[i % COLOURS.length];
    box.appendChild(piece);
  }
  layer.appendChild(box);
  setTimeout(() => box.remove(), 2600);
}
