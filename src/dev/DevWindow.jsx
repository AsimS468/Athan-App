import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";

const PRAYERS = [
  "Qiyaam",
  "Fajr",
  "Sunrise",
  "Dhuhr",
  "Asr",
  "Maghrib",
  "Isha",
];
const LOCATIONS = {
  Toronto: {
    city: "Toronto",
    country: "Canada",
    latitude: "43.6532",
    longitude: "-79.3832",
    timezone: "America/Toronto",
  },
  Makkah: {
    city: "Makkah",
    country: "Saudi Arabia",
    latitude: "21.4225",
    longitude: "39.8262",
    timezone: "Asia/Riyadh",
  },
  London: {
    city: "London",
    country: "United Kingdom",
    latitude: "51.5072",
    longitude: "-0.1276",
    timezone: "Europe/London",
  },
};
function clockParts(ms, timezone) {
  let parts;
  const opts = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  };
  try {
    parts = new Intl.DateTimeFormat("en-CA", {
      ...opts,
      timeZone: timezone,
    }).formatToParts(ms);
  } catch {
    parts = new Intl.DateTimeFormat("en-CA", opts).formatToParts(ms);
  }
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    time: `${p.hour}:${p.minute}:${p.second}`,
  };
}
function Field({ label, children }) {
  return (
    <label className="dev-field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Panel({ title, number, children }) {
  return (
    <section className="dev-panel">
      <h2>
        <span>{number}</span>
        {title}
      </h2>
      {children}
    </section>
  );
}
function Switch({ enabled, onClick, disabled }) {
  return (
    <button
      type="button"
      role="switch"
      aria-label="Dev mode"
      aria-checked={enabled}
      className={`dev-switch ${enabled ? "on" : ""}`}
      onClick={onClick}
      disabled={disabled}
    >
      <span />
    </button>
  );
}

export default function DevWindow() {
  const [status, setStatus] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [prayer, setPrayer] = useState("Fajr");
  const lock = useRef(false),
    revision = useRef(0);
  function loadDraft(s) {
    setDraft({ ...s.location, ...clockParts(s.nowMs, s.location.timezone) });
  }
  useEffect(() => {
    let stopped = false,
      timer;
    async function refresh() {
      const seq = revision.current;
      try {
        const s = await invoke("dev_status");
        if (!stopped && !lock.current && revision.current === seq) {
          setStatus(s);
          setDraft(
            (old) =>
              old || {
                ...s.location,
                ...clockParts(s.nowMs, s.location.timezone),
              },
          );
        }
      } catch (e) {
        if (!stopped && !lock.current) setError(String(e));
      } finally {
        if (!stopped) timer = setTimeout(refresh, 250);
      }
    }
    refresh();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);
  const set = (k, v) => setDraft((old) => ({ ...old, [k]: v }));
  async function action(command, args, success) {
    if (lock.current) return;
    lock.current = true;
    revision.current += 1;
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const s = await invoke(command, args);
      setStatus(s);
      loadDraft(s);
      setMessage(success);
    } catch (e) {
      setError(String(e));
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function apply() {
    const { date, time, ...location } = draft;
    return action(
      "dev_set",
      { date, time, location },
      "Simulated clock and location applied.",
    );
  }
  const enabled = !!status?.enabled;
  const clock = status
    ? clockParts(status.nowMs, status.location.timezone)
    : { time: "--:--:--", date: "---- -- --" };
  return (
    <main className="dev-window">
      <header className="dev-header">
        <div>
          <p className="dev-kicker">ATHAN / TEST ENVIRONMENT</p>
          <h1>Developer tools</h1>
        </div>
        <span className={`dev-status ${enabled ? "live" : ""}`}>
          {enabled ? "SIMULATING" : "OFF"}
        </span>
      </header>
      <section className="dev-clock">
        <div className="dev-clock-label">
          {enabled ? "SIMULATED CLOCK" : "REAL CLOCK"}
        </div>
        <strong>{clock.time}</strong>
        <p>
          {clock.date} · {status?.location.timezone || "Loading…"}
        </p>
        <p>
          {status?.location.city}
          {status?.location.country ? `, ${status.location.country}` : ""}
        </p>
      </section>
      <section className="dev-toggle-row">
        <div>
          <h2>Dev mode</h2>
          <p>Override time, date and location across Athan.</p>
        </div>
        <Switch
          enabled={enabled}
          disabled={!draft || busy}
          onClick={() =>
            enabled
              ? action(
                  "dev_disable",
                  {},
                  "Real clock and saved location restored.",
                )
              : apply()
          }
        />
      </section>
      {draft && (
        <>
          <Panel number="01" title="Date & time">
            <div className="dev-grid">
              <Field label="Date">
                <input
                  type="date"
                  value={draft.date}
                  onChange={(e) => set("date", e.target.value)}
                />
              </Field>
              <Field label="Time (24-hour)">
                <input
                  type="time"
                  step="1"
                  value={draft.time}
                  onChange={(e) => set("time", e.target.value)}
                />
              </Field>
            </div>
            <button
              type="button"
              className="dev-secondary"
              onClick={() => loadDraft(status)}
              disabled={busy}
            >
              Copy current clock into fields
            </button>
          </Panel>
          <Panel number="02" title="Test location">
            <div className="dev-presets">
              {Object.entries(LOCATIONS).map(([name, loc]) => (
                <button
                  key={name}
                  type="button"
                  className="dev-secondary"
                  disabled={busy}
                  onClick={() => setDraft((old) => ({ ...old, ...loc }))}
                >
                  {name}
                </button>
              ))}
            </div>
            <div className="dev-grid">
              {[
                ["city", "City"],
                ["country", "Country"],
                ["latitude", "Latitude"],
                ["longitude", "Longitude"],
                ["timezone", "IANA time zone"],
              ].map(([key, label]) => (
                <Field key={key} label={label}>
                  <input
                    value={draft[key]}
                    onChange={(e) => set(key, e.target.value)}
                    inputMode={
                      ["latitude", "longitude"].includes(key)
                        ? "decimal"
                        : undefined
                    }
                  />
                </Field>
              ))}
            </div>
            <button
              className="dev-primary"
              type="button"
              onClick={apply}
              disabled={!enabled || busy}
            >
              Apply date, time & location
            </button>
            <p className="dev-help">
              {enabled
                ? "Changes take effect when applied. The clock continues at normal speed."
                : "Set your test values, then turn Dev mode on."}
            </p>
          </Panel>
          <Panel number="03" title="Prayer trigger test">
            <div className="dev-jump">
              <Field label="Prayer">
                <select
                  value={prayer}
                  onChange={(e) => setPrayer(e.target.value)}
                >
                  {PRAYERS.map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </select>
              </Field>
              <button
                type="button"
                className="dev-primary"
                disabled={!enabled || busy}
                onClick={() =>
                  action(
                    "dev_jump",
                    { prayer },
                    `Jumped to 5 seconds before ${prayer}.`,
                  )
                }
              >
                Jump to −5 sec
              </button>
            </div>
            <p className="dev-help">
              Uses the active simulated date and applied location. For now,
              prayer times are placeholders from your main app. The background
              scheduler uses your saved alert settings.
            </p>
          </Panel>
        </>
      )}
      {error && (
        <p className="dev-error" role="alert">
          {error}
        </p>
      )}
      {message && (
        <p className="dev-message" role="status">
          {message}
        </p>
      )}
      <footer>
        Closing this window turns Dev mode off. Closing the main Athan window
        does not.
      </footer>
    </main>
  );
}
