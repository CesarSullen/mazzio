import { h } from "./ui.js";

const THRESHOLD = 64;
const MAX_PULL = 110;
const MIN_SPIN_MS = 700;

// Pulling down at the top of a screen shows a fried egg and refreshes on release
export function initPullToRefresh({ content, canPull, onRefresh }) {
  const egg = h("img", { class: "ptr-egg", src: "assets/egg-fried.svg", alt: "", draggable: "false" });
  const indicator = h("div", { class: "ptr", "aria-hidden": "true" }, egg);
  document.body.append(indicator);

  let startY = null;
  let startX = 0;
  let locked = false;
  let pull = 0;
  let busy = false;
  let armed = false;

  function show(distance) {
    pull = distance;
    const reached = distance >= THRESHOLD;
    if (reached !== armed) {
      armed = reached;
      if (reached && !busy) navigator.vibrate?.(8);
    }
    content.style.transform = `translateY(${distance}px)`;
    indicator.style.opacity = Math.min(1, distance / 40);
    indicator.style.transform = `translate(-50%, ${distance / 2 - 28}px)`;
    if (!busy) egg.style.transform = `rotate(${distance * 3.2}deg)`;
  }

  function setSettling(on) {
    content.classList.toggle("ptr-settling", on);
    indicator.classList.toggle("settling", on);
  }

  function onStart(event) {
    if (busy || event.touches.length !== 1 || window.scrollY > 0 || !canPull()) return;
    startY = event.touches[0].clientY;
    startX = event.touches[0].clientX;
    locked = false;
    // The blocking listener only exists while a pull is possible, so normal scrolling stays on the fast path
    document.addEventListener("touchmove", onMove, { passive: false });
  }

  function onMove(event) {
    if (startY === null) return;
    const dy = event.touches[0].clientY - startY;
    // A mostly sideways swipe belongs to the chips row
    if (!locked && Math.abs(event.touches[0].clientX - startX) > Math.abs(dy)) {
      startY = null;
      document.removeEventListener("touchmove", onMove);
      return;
    }
    locked = true;
    if (dy <= 0) {
      startY = null;
      document.removeEventListener("touchmove", onMove);
      show(0);
      return;
    }
    event.preventDefault();
    show(Math.min(MAX_PULL, dy * 0.5));
  }

  async function onEnd() {
    document.removeEventListener("touchmove", onMove);
    if (startY === null) return;
    startY = null;
    setSettling(true);

    if (pull >= THRESHOLD) {
      busy = true;
      show(THRESHOLD);
      indicator.classList.add("refreshing");
      await Promise.all([Promise.resolve(onRefresh()).catch(() => {}), new Promise((resolve) => setTimeout(resolve, MIN_SPIN_MS))]);
      indicator.classList.remove("refreshing");
    }

    busy = false;
    show(0);
    setTimeout(() => {
      content.style.transform = "";
      egg.style.transform = "";
      setSettling(false);
    }, 250);
  }

  document.addEventListener("touchstart", onStart, { passive: true });
  document.addEventListener("touchend", onEnd);
  document.addEventListener("touchcancel", onEnd);

  return () => {
    document.removeEventListener("touchstart", onStart);
    document.removeEventListener("touchmove", onMove);
    document.removeEventListener("touchend", onEnd);
    document.removeEventListener("touchcancel", onEnd);
    content.style.transform = "";
    indicator.remove();
  };
}
