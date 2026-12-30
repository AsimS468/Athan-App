import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

export const IDLE_MS = 60_000;

// Effects: one timer and passive input listeners only while the GUI is visible.
// Pointer movement updates a timestamp, not React state or native IPC.
export function useResourceIdle(active) {
  const [idle, setIdle] = useState(false);
  useEffect(() => {
    if (!active) { setIdle(false); return; }
    let stopped = false, timer, sleeping = false, last = performance.now();
    const events = ["pointermove", "pointerdown", "keydown", "wheel", "focus"];
    function report(value) {
      setIdle(value);
      invoke("main_ui_idle", { idle: value }).catch(e => console.warn("Resource policy:", e));
    }
    function check() {
      if (stopped) return;
      const remaining = IDLE_MS - (performance.now() - last);
      if (remaining <= 0) { sleeping = true; report(true); }
      else timer = setTimeout(check, remaining);
    }
    function input() {
      last = performance.now();
      if (sleeping) { sleeping = false; report(false); timer = setTimeout(check, IDLE_MS); }
    }
    report(false);
    for (const event of events) window.addEventListener(event, input, { passive: true, capture: true });
    timer = setTimeout(check, IDLE_MS);
    return () => {
      stopped = true;
      clearTimeout(timer);
      for (const event of events) window.removeEventListener(event, input, true);
    };
  }, [active]);
  return active && idle;
}
