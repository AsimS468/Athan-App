import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

// The native window state is authoritative. Browser visibility changes provide
// an additional early signal, so the old dashboard is hidden before restore.
export function useWindowActivity() {
  const [activity, setActivity] = useState({ active: false, epoch: 0 });
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");
  const serial = useRef(0);
  const alive = useRef(false);
  const opened = useRef(false);
  const opening = useRef(false);
  const apply = useCallback((active) => {
    if (!alive.current) return;
    if (!active) document.documentElement.classList.add("athan-ui-inactive");
    setActivity(old => old.active === active ? old : {
      active,
      epoch: active ? old.epoch + 1 : old.epoch,
    });
  }, []);
  // Effects: query both native visibility and minimization. Ignore stale IPC
  // responses after a newer visibility event or after the hook is disposed.
  const refresh = useCallback(async () => {
    const ticket = ++serial.current;
    try {
      const active = await invoke("main_ui_visible");
      if (alive.current && ticket === serial.current) apply(active);
    } catch (e) {
      if (alive.current && ticket === serial.current) setError(String(e));
    }
  }, [apply]);
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("athan-ui-inactive", !activity.active);
  }, [activity.active]);
  useEffect(() => {
    let stopped = false, unsubscribe;
    alive.current = true;
    function visibilityChanged() {
      if (document.hidden) {
        ++serial.current;
        apply(false);
      } else {
        refresh();
      }
    }
    document.addEventListener("visibilitychange", visibilityChanged);
    listen("athan-window-visibility", () => { if (!stopped) refresh(); })
      .then(off => {
        if (stopped) { off(); return; }
        unsubscribe = off;
        setConnected(true);
        refresh();
      })
      .catch(e => {
        if (!stopped) { setError(String(e)); setConnected(true); }
      });
    return () => {
      stopped = true;
      alive.current = false;
      ++serial.current;
      unsubscribe?.();
      document.removeEventListener("visibilitychange", visibilityChanged);
      document.documentElement.classList.remove("athan-ui-inactive");
    };
  }, [apply, refresh]);

  // Effects: show the native window once the first page is ready. Subsequent
  // minimize/tray restores are handled by Rust and do not call this again.
  const showPrepared = useCallback(async () => {
    if (!connected || opened.current || opening.current) return;
    opening.current = true;
    try {
      await invoke("main_ui_ready");
      opened.current = true;
      await refresh();
    } catch (e) {
      if (alive.current) setError(String(e));
    } finally {
      opening.current = false;
    }
  }, [connected, refresh]);
  return { ...activity, connected, showPrepared, error };
}
