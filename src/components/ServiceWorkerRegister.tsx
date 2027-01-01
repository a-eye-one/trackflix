"use client";

import { useEffect } from "react";

/** Register the SW and keep it current without close/reopen: bypass the
 *  HTTP cache for sw.js, check for updates on load, when the app comes
 *  back to the foreground, and hourly; when a new worker takes control
 *  (skipWaiting + clients.claim in sw.js), reload once to the new build. */
export default function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (!("serviceWorker" in navigator)) return;
    let reg: ServiceWorkerRegistration | null = null;
    let reloading = false;
    const hadController = Boolean(navigator.serviceWorker.controller);
    const onControllerChange = () => {
      // First install claims the page too — only reload on a real update.
      if (!hadController || reloading) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    const checkForUpdate = () => { void reg?.update().catch(() => {}); };
    const onVisible = () => { if (document.visibilityState === "visible") checkForUpdate(); };
    const register = () => {
      navigator.serviceWorker
        .register("/sw.js", { scope: "/", updateViaCache: "none" })
        .then((r) => { reg = r; checkForUpdate(); })
        .catch(() => {
          // PWA is progressive enhancement; ignore registration failures.
        });
    };
    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
    document.addEventListener("visibilitychange", onVisible);
    const timer = window.setInterval(checkForUpdate, 60 * 60 * 1000);
    return () => {
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("visibilitychange", onVisible);
      window.clearInterval(timer);
    };
  }, []);
  return null;
}
