import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { getCurrentWindow } from "@tauri-apps/api/window";
import DevWindow from "./DevWindow.jsx";
import "./dev.css";

export function isDevWindow() {
  try { return getCurrentWindow().label === "athan-dev"; }
  catch { return false; }
}
export { DevWindow };

// Effects: read native simulation state. Rust remains the source of truth.
export function useDev(settings, active = true) {
  const [context, setContext] = useState(null);
  const [available, setAvailable] = useState(false);
  useEffect(() => {
    if (!active) return;
    let stopped = false, timer;
    async function refresh() {
      try {
        const next = await invoke("dev_context");
        if (!stopped) { setContext(next); setAvailable(true); }
      } catch {
        if (!stopped) { setAvailable(false); setContext(null); }
        return;
      }
      if (!stopped) timer = setTimeout(refresh, 500);
    }
    refresh();
    return () => { stopped = true; clearTimeout(timer); };
  }, [active]);
  return {
    available, context,
    open: () => invoke("dev_open", { location: Object.fromEntries(
      ["city", "country", "latitude", "longitude", "timezone"].map(k => [k, String(settings[k] ?? "")])
    ) }),
  };
}
