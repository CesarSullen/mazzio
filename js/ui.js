// Builds an element without touching innerHTML, so user text is never parsed as markup.
export function h(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(props ?? {}).forEach(([key, value]) => {
    if (value === undefined || value === null || value === false) return;
    if (key === "class") node.className = value;
    else if (key === "style") Object.entries(value).forEach(([name, item]) => node.style.setProperty(name, item));
    else if (key.startsWith("on")) node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value === true ? "" : value);
  });
  children.flat(Infinity).forEach((child) => {
    if (child === null || child === undefined || child === false) return;
    node.append(child.nodeType ? child : document.createTextNode(String(child)));
  });
  return node;
}

export function icon(name, extraClass = "") {
  return h("span", { class: `icon icon-${name} ${extraClass}`.trim(), "aria-hidden": "true" });
}

const TOAST_MS = 3200;

export function toast(message, { action = null, duration = TOAST_MS } = {}) {
  const holder = document.querySelector(".toasts");
  if (!holder) return () => {};

  const node = h("div", { class: "toast", role: "status" }, h("span", { class: "toast-text" }, message));
  const dismiss = () => {
    clearTimeout(timer);
    node.classList.add("toast-out");
    node.addEventListener("animationend", () => node.remove(), { once: true });
    setTimeout(() => node.remove(), 400);
  };
  if (action) {
    node.append(
      h("button", { class: "toast-action", type: "button", onClick: () => { dismiss(); action.onClick(); } }, action.label),
    );
  }
  holder.replaceChildren(node);
  const timer = setTimeout(dismiss, duration);
  return dismiss;
}

const phoneQuery = window.matchMedia("(max-width: 767px)");

// On phones the top of the sheet can be dragged down to close it; a quick flick closes it too.
function enableSheetDrag(sheet, backdrop, handle, onClose) {
  let startY = null;
  let offset = 0;
  let lastY = 0;
  let lastTime = 0;
  let velocity = 0;

  handle.addEventListener("pointerdown", (event) => {
    if (!phoneQuery.matches) return;
    startY = lastY = event.clientY;
    lastTime = event.timeStamp;
    offset = 0;
    velocity = 0;
    handle.setPointerCapture(event.pointerId);
  });

  handle.addEventListener("pointermove", (event) => {
    if (startY === null) return;
    const elapsed = event.timeStamp - lastTime;
    if (elapsed > 0) velocity = (event.clientY - lastY) / elapsed;
    lastY = event.clientY;
    lastTime = event.timeStamp;
    offset = Math.max(0, event.clientY - startY);
    sheet.style.transform = `translateY(${offset}px)`;
    backdrop.style.opacity = String(1 - Math.min(1, offset / sheet.offsetHeight));
  });

  function release() {
    if (startY === null) return;
    startY = null;

    if (offset > 120 || (velocity > 0.5 && offset > 24)) {
      onClose();
      return;
    }

    sheet.classList.add("snap-back");
    sheet.style.transform = "";
    backdrop.style.opacity = "";
    setTimeout(() => sheet.classList.remove("snap-back"), 300);
  }

  handle.addEventListener("pointerup", release);
  handle.addEventListener("pointercancel", release);
}

// On iOS the keyboard does not resize the layout viewport, so the sheet is lifted by hand
function liftAboveKeyboard(sheet) {
  const viewport = window.visualViewport;
  if (!viewport || !phoneQuery.matches) return () => {};
  const fit = () => {
    const keyboard = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
    sheet.style.bottom = keyboard ? `${keyboard}px` : "";
    sheet.style.maxHeight = keyboard ? `${viewport.height - 16}px` : "";
    if (keyboard && window.scrollY) window.scrollTo(0, 0);
  };
  const delayedFit = () => setTimeout(fit, 150);
  viewport.addEventListener("resize", fit);
  viewport.addEventListener("scroll", fit);
  sheet.addEventListener("focusin", delayedFit);
  return () => {
    viewport.removeEventListener("resize", fit);
    viewport.removeEventListener("scroll", fit);
  };
}

// Bottom sheet on phones, centered dialog on desktop.
export function openSheet({ title, content }) {
  const backdrop = h("div", { class: "backdrop" });
  const handle = h("div", { class: "sheet-header" }, h("div", { class: "sheet-grip" }), h("h2", { class: "sheet-title" }, title));
  const sheet = h("div", { class: "sheet", role: "dialog", "aria-label": title }, handle, content);

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    backdrop.classList.add("backdrop-out");
    sheet.classList.add("sheet-out");
    document.removeEventListener("keydown", onKey);
    stopLifting();
    setTimeout(() => {
      backdrop.remove();
      sheet.remove();
    }, 220);
  };
  const onKey = (event) => {
    if (event.key === "Escape") close();
  };
  backdrop.addEventListener("click", close);
  document.addEventListener("keydown", onKey);
  document.body.append(backdrop, sheet);
  enableSheetDrag(sheet, backdrop, handle, close);
  const stopLifting = liftAboveKeyboard(sheet);
  return close;
}

// Small list of actions next to a button.
export function openMenu(anchor, items) {
  const rect = anchor.getBoundingClientRect();
  const backdrop = h("div", { class: "menu-backdrop" });
  const menu = h(
    "div",
    { class: "menu", role: "menu", style: { "--top": `${rect.bottom + 8}px`, "--right": `${Math.max(12, window.innerWidth - rect.right)}px` } },
    items.map((item) =>
      h(
        "button",
        {
          class: `menu-item${item.danger ? " menu-item-danger" : ""}`,
          type: "button",
          role: "menuitem",
          onClick: () => {
            close();
            item.onClick();
          },
        },
        icon(item.icon),
        h("span", {}, item.label),
      ),
    ),
  );

  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    document.removeEventListener("keydown", onKey);
    backdrop.remove();
    menu.classList.add("menu-out");
    setTimeout(() => menu.remove(), 160);
  };
  const onKey = (event) => {
    if (event.key === "Escape") close();
  };
  backdrop.addEventListener("click", close);
  document.addEventListener("keydown", onKey);
  document.body.append(backdrop, menu);
  return close;
}

export function debounce(fn, wait = 120) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

export function slugify(text) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "receta";
}

export function downloadText(filename, text) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const link = h("a", { href: url, download: filename });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
