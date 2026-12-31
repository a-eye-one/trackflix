"use client";
import { useEffect, useState } from "react";

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

function instructions(ua: string): { title: string; steps: string[] } {
  const ios = /iphone|ipad|ipod/i.test(ua);
  const android = /android/i.test(ua);
  if (ios && /crios/i.test(ua)) return { title: "Install on iPhone/iPad (Chrome)", steps: ["Tap the Share button — the box with an arrow pointing up (⬆) at the right end of Chrome's address bar. If you don't see it, tap … (three dots) at the bottom right, then “Share…”. ", "Scroll down in the share sheet and tap “Add to Home Screen”.", "Tap “Add” at the top right."] };
  if (ios && /fxios/i.test(ua)) return { title: "Install on iPhone/iPad (Firefox)", steps: ["Open this page in Safari for the smoothest install.", "In Safari, tap Share, then “Add to Home Screen”.", "Tap “Add”."] };
  if (ios) return { title: "Install on iPhone/iPad (Safari)", steps: ["Tap the … (three dots) next to Safari's address bar.", "Tap “Share” in that menu.", "Scroll down in the share sheet and tap “Add to Home Screen”.", "Tap “Add” at the top right."] };
  if (android && /firefox/i.test(ua)) return { title: "Install on Android (Firefox)", steps: ["Tap the ⋮ (three dots) at the top right of Firefox.", "Tap “Install” (or “Add to Home screen” if Install is not shown).", "Tap “Add” / “Install” to confirm."] };
  if (android && /samsungbrowser/i.test(ua)) return { title: "Install on Android (Samsung Internet)", steps: ["Tap the ☰ (three lines) at the bottom right of Samsung Internet.", "Tap “Add page to”.", "Tap “Home screen”, then “Add”."] };
  if (android) return { title: "Install on Android", steps: ["Tap the ⋮ (three dots) at the top right of Chrome.", "Tap “Install app” (or “Add to Home screen”).", "Tap “Install” to confirm."] };
  if (/edg/i.test(ua)) return { title: "Install on desktop (Edge)", steps: ["Click the install icon in the address bar, or ⋯ menu → Apps.", "Choose “Install Trackflix”."] };
  return { title: "Install Trackflix", steps: ["Click the install icon in the address bar if shown.", "Otherwise open the browser menu and choose “Install app” / “Add to Home screen”."] };
}

export default function InstallBanner() {
  const [show, setShow] = useState(false);
  const [deferred, setDeferred] = useState<BIPEvent | null>(null);
  const [help, setHelp] = useState(false);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;
    if (standalone || localStorage.getItem("trackflix-install-dismissed")) return;
    setShow(true);
    const onBIP = (e: Event) => { e.preventDefault(); setDeferred(e as BIPEvent); };
    const onInstalled = () => setShow(false);
    window.addEventListener("beforeinstallprompt", onBIP);
    window.addEventListener("appinstalled", onInstalled);
    return () => { window.removeEventListener("beforeinstallprompt", onBIP); window.removeEventListener("appinstalled", onInstalled); };
  }, []);
  if (!show) return null;
  const dismiss = () => { localStorage.setItem("trackflix-install-dismissed", "1"); setShow(false); };
  const install = async () => {
    if (deferred) { await deferred.prompt(); const c = await deferred.userChoice; if (c.outcome === "accepted") setShow(false); setDeferred(null); }
    else setHelp(true);
  };
  const info = instructions(navigator.userAgent);
  return (
    <>
      <div className="install-banner" role="region" aria-label="Install Trackflix">
        <span>Install Trackflix as an app</span>
        <button type="button" className="install-btn" onClick={install}>Install</button>
        <button type="button" className="install-dismiss" aria-label="Dismiss install banner" onClick={dismiss}>×</button>
      </div>
      {help && (
        <div className="install-modal-backdrop" onClick={() => setHelp(false)}>
          <div className="install-modal" role="dialog" aria-modal="true" aria-label={info.title} onClick={(e) => e.stopPropagation()}>
            <h2>{info.title}</h2>
            <ol>{info.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            <button type="button" className="install-btn" onClick={() => setHelp(false)}>Got it</button>
          </div>
        </div>
      )}
    </>
  );
}
