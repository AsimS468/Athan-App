import { useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { systemTimeZone } from "../location/device-location.mjs";
import LocationPicker from "../location/LocationPicker.jsx";
import "./onboarding.css";
import "./setup-transition.css";

// Keep these in sync with setup-transition.css.
const EXIT_MS = 200;
const ENTER_MS = 420;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const STEPS = ["Welcome", "Notifications", "Location & time", "Calculation", "Juristic method", "Startup & audio", "Ready"];


// Recommendations only: not astronomical calculations or legal/religious rulings.
export function recommendedMethod(code) {
  if (["US", "CA"].includes(code)) return "ISNA (North America)";
  if (code === "SA") return "Umm al-Qura";
  if (code === "AE") return "Dubai";
  if (code === "KW") return "Kuwait";
  if (code === "SG") return "Singapore";
  if (["PK", "IN", "BD", "AF"].includes(code)) return "University of Islamic Sciences, Karachi";
  if (code === "EG") return "Egyptian General Authority";
  return "Muslim World League";
}

function ToggleRow({ label, detail, value, change }) {
  return (
    <label className="setup-toggle">
      <span>
        <strong>{label}</strong>
        <small>{detail}</small>
      </span>
      <input type="checkbox" checked={value} onChange={(e) => change(e.target.checked)} />
    </label>
  );
}

function Field({ name, children, wide = false }) {
  return (
    <label className={`setup-field ${wide ? "wide" : ""}`}>
      <span>{name}</span>
      {children}
    </label>
  );
}

function initial(defaults) {
  const timezone = systemTimeZone();
  const countryCode = "";
  return {
    ...defaults,
    timezone,
    countryCode,
    city: "",
    province: "",
    regionShort: "",
    country: "",
    locationSource: "manual",
    latitude: "",
    longitude: "",
    method: recommendedMethod(countryCode),
    notificationsEnabled: true,
    useDeviceTimezone: false,
  };
}

export default function Onboarding({ defaults, methods, icon, onComplete }) {
  const [step, setStep] = useState(0);
  const [greeting, setGreeting] = useState(false);
  const [motion, setMotion] = useState(null);
  const [hasNavigated, setHasNavigated] = useState(false);
  // The lock prevents rapid clicks from skipping steps before React re-renders.
  const navigationLock = useRef(false);
  const saveLock = useRef(false);

  function moveTo(target) {
    if (navigationLock.current || greeting) return;
    navigationLock.current = true;
    setHasNavigated(true);
    setMotion({
      target,
      phase: "out",
      direction: target === "greeting" || target > step ? "forward" : "back",
      boundary: step === 0 || target === 0 || target === "greeting",
    });
  }

  // Keep the old step mounted for its exit, then mount the new step for its
  // entrance. Cancel timers if the wizard unmounts (including Dev reset).
  useEffect(() => {
    if (!motion) return;
    const timer = window.setTimeout(() => {
      if (motion.phase === "out") {
        if (motion.target === "greeting") {
          setGreeting(true);
          setMotion(null);
          navigationLock.current = false;
        } else {
          setStep(motion.target);
          setMotion({ ...motion, phase: "in" });
        }
      } else {
        setMotion(null);
        navigationLock.current = false;
      }
    }, reducedMotion() ? 0 : motion.phase === "out" ? EXIT_MS : ENTER_MS);
    return () => window.clearTimeout(timer);
  }, [motion]);

  // Enter the dashboard only after the native setup commit succeeds and
  // the final greeting has been displayed. Clean up on unmount.
  useEffect(() => {
    if (!greeting) return;
    const timer = window.setTimeout(onComplete, 1800);
    return () => window.clearTimeout(timer);
  }, [greeting, onComplete]);
  const [draft, setDraft] = useState(() => initial(defaults));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const [locationPending, setLocationPending] = useState(false);

  const set = (key, value) => setDraft((old) => ({ ...old, [key]: value }));

  function validLocation() {
    const lat = Number(draft.latitude);
    const lon = Number(draft.longitude);
    if (
      !draft.countryCode ||
      !draft.country.trim() ||
      !draft.city.trim() ||
      !draft.latitude.trim() ||
      !draft.longitude.trim() ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      Math.abs(lat) > 90 ||
      Math.abs(lon) > 180
    ) {
      return false;
    }
    try {
      new Intl.DateTimeFormat("en", { timeZone: draft.timezone }).format();
      return true;
    } catch {
      return false;
    }
  }

  async function testNotification() {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      await invoke("test_setup_notification");
      setMessage("Test sent. If no banner appears, check Windows Settings → System → Notifications and Do not disturb.");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function next() {
    if (navigationLock.current || saveLock.current || busy || greeting) return;
    setError("");
    setMessage("");
    if (step === 2 && (locationPending || !validLocation())) {
      setError("Detect your device location or choose a city, then click Use this location.");
      return;
    }
    if (step < STEPS.length - 1) {
      moveTo(step + 1);
      return;
    }
    saveLock.current = true;
    setBusy(true);
    try {
      const saved = {
        ...draft,
        city: draft.city.trim(),
        province: draft.province.trim(),
        country: draft.country.trim(),
        volume: 50,
      };
      localStorage.setItem("athan-ui-settings-v1", JSON.stringify(saved));
      await invoke("finish_setup", { autoStart: saved.autoStart });
      moveTo("greeting");
    } catch (e) {
      setError(`Could not finish setup: ${e}`);
    } finally {
      saveLock.current = false;
      setBusy(false);
    }
  }

  const motionClass = motion
    ? ` setup-motion-${motion.phase} setup-motion-${motion.direction}${motion.boundary ? " setup-motion-boundary" : ""}`
    : "";
  const introClass = !hasNavigated && step === 0 ? " setup-initial" : "";

  return (
    <div className={`setup-shell${step === 0 || greeting ? " setup-splash-shell" : ""}${introClass}${motionClass}`}>
      <div className="setup-ambient" aria-hidden="true">
        <span className="setup-orb orb-a" />
        <span className="setup-orb orb-b" />
        <span className="setup-orb orb-c" />
        <span className="setup-orb orb-d" />
        <span className="setup-orb orb-e" />
        <span className="setup-orb orb-f" />
        <span className="setup-arch arch-left" />
        <span className="setup-arch arch-right" />
        <span className="setup-grid-glow" />
      </div>

      {step === 0 || greeting ? (
        <main className={`setup-splash${greeting ? " setup-greeting" : " setup-welcome"}`}>
          <h1>{greeting ? "Assalamualaikum" : "WELCOME"}</h1>
          {!greeting && (
            <button className="setup-primary setup-welcome-button" disabled={!!motion || busy} onClick={next}>
              Continue
            </button>
          )}
        </main>
      ) : (
      <>
      <aside className="setup-side">
        <img src={icon} alt="" />
        <strong>Athan</strong>
        <p>FIRST-TIME SETUP</p>
        <ol>
          {STEPS.map((label, i) => (
            <li key={label} className={i === step ? "active" : i < step ? "done" : ""}>
              <span>{i < step ? "✓" : i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
      </aside>

      <main className="setup-main">
        <header>
          <span>STEP {step + 1} OF {STEPS.length}</span>
          <div className="setup-progress">
            <i style={{ width: `${(100 * (step + 1)) / STEPS.length}%` }} />
          </div>
        </header>

        <section className="setup-content" key={step}>
          {step === 1 && (
            <>
              <h1>Prayer notifications</h1>
              <p>Receive a Windows notification when a prayer or reminder is due.</p>
              <ToggleRow
                label="Enable notifications"
                detail="Sound settings remain independent of Windows notifications."
                value={draft.notificationsEnabled}
                change={(v) => set("notificationsEnabled", v)}
              />
              <button className="setup-secondary" disabled={busy || !draft.notificationsEnabled} onClick={testNotification}>
                Send test notification
              </button>
              <p className="setup-small">
                Windows controls whether banners appear. Desktop apps do not have a universal notification permission prompt.
              </p>
            </>
          )}

          {step === 2 && (
            <>
              <h1>Location &amp; time</h1>
              <p>Use your computer’s current location or choose a city from the offline list. Confirm your coordinates and time zone before continuing.</p>
              <LocationPicker value={draft} disabled={busy || !!motion} onPendingChange={setLocationPending} onApply={location => { setDraft(old => ({ ...old, ...location, method: recommendedMethod(location.countryCode) })); setError(""); }} />
            </>
          )}

          {step === 3 && (
            <>
              <h1>Calculation method</h1>
              <p>Athan suggests a method based on your selected country. You can change it to match your local mosque.</p>
              <div className="setup-inline-note">
                Suggested for {draft.country || "your location"}: <strong>{recommendedMethod(draft.countryCode)}</strong>
              </div>
              <Field name="Calculation authority">
                <select value={draft.method} onChange={(e) => set("method", e.target.value)}>
                  {methods.map((m) => (
                    <option key={m}>{m}</option>
                  ))}
                </select>
              </Field>
              <p className="setup-small">This saves your preference only. Real calculations will be added later.</p>
            </>
          )}

          {step === 4 && (
            <>
              <h1>Juristic method</h1>
              <p>Select the method used to determine Asr.</p>
              {[
                {
                  value: "Standard",
                  label: "Standard (Imams Shafii, Hanbali, and Maliki)",
                  detail: "Earlier Asr Athan.",
                },
                {
                  value: "Hanafi",
                  label: "Hanafi",
                  detail: "Later Asr Athan.",
                },
              ].map((option) => (
                <label key={option.value} className={`setup-choice ${draft.madhab === option.value ? "selected" : ""}`}>
                  <input type="radio" name="madhab" checked={draft.madhab === option.value} onChange={() => set("madhab", option.value)} />
                  <span>
                    <strong>{option.label}</strong>
                    <small>{option.detail}</small>
                  </span>
                </label>
              ))}
            </>
          )}

          {step === 5 && (
            <>
              <h1>Startup &amp; audio</h1>
              <p>Choose how Athan should behave when you sign in to Windows and when a prayer finishes.</p>
              <ToggleRow label="Launch on startup" detail="Start Athan automatically when you sign in to Windows." value={draft.autoStart} change={(v) => set("autoStart", v)} />
              <ToggleRow label="Bismillah on startup" detail="Play once when Athan starts." value={draft.bismillah} change={(v) => set("bismillah", v)} />
              <ToggleRow label="Dua after Athan" detail="Play after a scheduled obligatory-prayer Athan finishes." value={draft.dua} change={(v) => set("dua", v)} />
            </>
          )}

          {step === 6 && (
            <>
              <h1>You&apos;re ready</h1>
              <p>Review your settings and start Athan.</p>
              <dl className="setup-summary">
                {[
                  ["Location", [draft.city, draft.province, draft.country].filter(Boolean).join(", ")],
                  ["Time zone", draft.timezone],
                  ["Calculation", draft.method],
                  ["Juristic method", draft.madhab],
                  ["Notifications", draft.notificationsEnabled ? "Enabled" : "Off"],
                  ["Startup", draft.autoStart ? "Enabled" : "Off"],
                  ["Bismillah / dua", `${draft.bismillah ? "On" : "Off"} / ${draft.dua ? "On" : "Off"}`],
                  ["Default reciter", "Nasser Al-Qatami (Fajr and other Athans)"],
                  ["Volume", "50%"],
                  ["Alert modes", "Sound on for all events"],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}

          {error && (
            <p className="setup-error" role="alert">
              {error}
            </p>
          )}
          {message && (
            <p className="setup-inline-note" role="status">
              {message}
            </p>
          )}
        </section>

        <footer>
          <button
            className="setup-secondary"
            disabled={step === 0 || busy || !!motion}
            onClick={() => {
              if (navigationLock.current || saveLock.current) return;
              moveTo(step - 1);
              setError("");
              setMessage("");
            }}
          >
            Back
          </button>
          <button className="setup-primary" disabled={busy || !!motion} onClick={next}>
            {step === STEPS.length - 1 ? "Start Athan" : "Continue"}
          </button>
        </footer>
      </main>
      </>
      )}
    </div>
  );
}
