// Offers a new version when it is found, and applies it on the next visit if it was not accepted
export function watchServiceWorker({ onUpdate, isBusy = () => false }) {
  if (!("serviceWorker" in navigator)) return;

  let registration = null;
  let offered = false;
  let applying = false;

  const apply = () => {
    if (!registration.waiting) return;
    applying = true;
    document.activeElement?.blur();
    registration.waiting.postMessage({ type: "SKIP_WAITING" });
  };

  const offer = () => {
    offered = true;
    onUpdate(apply);
  };

  // A worker with no controller is the first install, not an update
  const track = (worker) => {
    worker?.addEventListener("statechange", () => {
      if (worker.state === "installed" && navigator.serviceWorker.controller) offer();
    });
  };

  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (applying) location.reload();
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || !registration) return;
    if (!registration.waiting) registration.update().catch(() => {});
    else if (offered && !isBusy()) apply();
    else offer();
  });

  navigator.serviceWorker
    .register("./sw.js")
    .then((reg) => {
      registration = reg;
      // A version left waiting from the last visit is applied right away
      if (reg.waiting && navigator.serviceWorker.controller) apply();
      track(reg.installing);
      reg.addEventListener("updatefound", () => track(reg.installing));
    })
    .catch(console.error);
}
