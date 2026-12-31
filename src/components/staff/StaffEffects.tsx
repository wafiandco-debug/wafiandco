"use client";

import { useEffect, useRef } from "react";

// The staff area's pointer effects: a soft light and a ring that follow the
// mouse, a spotlight on the card under it, and a small burst where something is
// clicked. All of it is decoration: nothing here takes clicks, the normal
// cursor stays, and it is off for anyone who asks their device for less motion.

const CLICKABLE =
  "a[href], button:not(:disabled), summary, label, select, [role=option], input[type=checkbox], input[type=radio], input[type=file]";
const TYPING = "input:not([type=checkbox]):not([type=radio]):not([type=file]), textarea";

export default function StaffEffects() {
  const layer = useRef<HTMLDivElement>(null);
  const glow = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = layer.current;
    const light = glow.current;
    const dot = ring.current;
    const root = box?.closest(".staff");
    if (!box || !light || !dot || !root) return;

    // The header gets a shadow once the page has moved.
    const scrolled = () => root.toggleAttribute("data-scrolled", window.scrollY > 4);
    scrolled();
    window.addEventListener("scroll", scrolled, { passive: true });
    const stopScroll = () => window.removeEventListener("scroll", scrolled);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return stopScroll;

    let x = 0;
    let y = 0;
    let ringX = 0;
    let ringY = 0;
    let frame = 0;
    let shown = false;

    // The ring eases after the pointer, and the loop stops once it has caught up.
    const follow = () => {
      ringX += (x - ringX) * 0.22;
      ringY += (y - ringY) * 0.22;
      dot.style.translate = `${ringX}px ${ringY}px`;
      frame = Math.abs(x - ringX) + Math.abs(y - ringY) > 0.4 ? requestAnimationFrame(follow) : 0;
    };

    const move = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      x = e.clientX;
      y = e.clientY;
      if (!shown) {
        ringX = x;
        ringY = y;
        shown = true;
      }
      light.style.translate = `${x}px ${y}px`;
      light.setAttribute("data-on", "");
      dot.setAttribute("data-on", "");
      const target = e.target as Element;
      dot.toggleAttribute("data-over", Boolean(target.closest(CLICKABLE)));
      dot.toggleAttribute("data-typing", Boolean(target.closest(TYPING)));
      const card = target.closest<HTMLElement>(".staff-card");
      if (card) {
        const at = card.getBoundingClientRect();
        card.style.setProperty("--mx", `${x - at.left}px`);
        card.style.setProperty("--my", `${y - at.top}px`);
      }
      if (!frame) frame = requestAnimationFrame(follow);
    };

    const leave = () => {
      shown = false;
      light.removeAttribute("data-on");
      dot.removeAttribute("data-on");
    };

    const click = (e: MouseEvent) => {
      // detail is 0 for keyboard presses, which have no place on screen.
      if (!e.detail || !(e.target as Element).closest(CLICKABLE)) return;
      const burst = document.createElement("span");
      burst.className = "staff-burst";
      burst.style.left = `${e.clientX}px`;
      burst.style.top = `${e.clientY}px`;
      burst.addEventListener("animationend", () => burst.remove());
      box.appendChild(burst);
    };

    document.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("click", click, true);
    document.documentElement.addEventListener("pointerleave", leave);
    window.addEventListener("blur", leave);
    return () => {
      stopScroll();
      cancelAnimationFrame(frame);
      document.removeEventListener("pointermove", move);
      document.removeEventListener("click", click, true);
      document.documentElement.removeEventListener("pointerleave", leave);
      window.removeEventListener("blur", leave);
    };
  }, []);

  return (
    <div aria-hidden="true">
      <div ref={glow} className="staff-glow" />
      <div ref={ring} className="staff-ring" />
      <div ref={layer} className="staff-layer" />
    </div>
  );
}
