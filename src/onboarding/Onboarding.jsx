import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import regions from "./zones.json";
import "./onboarding.css";
import "./setup-transition.css";

// Keep these in sync with setup-transition.css.
const EXIT_MS = 200;
const ENTER_MS = 420;
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

const STEPS = ["Welcome", "Notifications", "Location & time", "Calculation", "Juristic method", "Startup & audio", "Ready"];
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
const countryOptions = regions.countries
  .map((code) => ({ code, name: countryNames.of(code) }))
  .sort((a, b) => a.name.localeCompare(b.name));
const systemZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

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
  const timezone = systemZone();
  const countryCode = regions.zones[timezone] || "";
  return {
    ...defaults,
    timezone,
    countryCode,
    city: "",
    province: "",
    country: countryCode ? countryNames.of(countryCode) : "",
    latitude: "",
    longitude: "",
    method: recommendedMethod(countryCode),
    notificationsEnabled: true,
    useDeviceTimezone: true,
  };
}

function placeNameFromAddress(address = {}) {
  return (
    address.city ||
    address.town ||
    address.village ||
    address.municipality ||
    address.hamlet ||
    address.suburb ||
    ""
  );
}

function regionNameFromAddress(address = {}) {
  return (
    address.state ||
    address.province ||
    address.region ||
    address.state_district ||
    address.county ||
    ""
  );
}

async function reverseGeocode(lat, lon) {
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", String(lat));
  url.searchParams.set("lon", String(lon));
  url.searchParams.set("zoom", "10");
  url.searchParams.set("addressdetails", "1");

  const response = await fetch(url.toString(), {
    headers: {
      Accept: "application/json",
    },
  });

  if (!response.ok) {
    throw new Error(`Reverse geocoding failed (${response.status})`);
  }

  const data = await response.json();
  const address = data.address || {};
  const code = (address.country_code || "").toUpperCase();
  return {
    city: placeNameFromAddress(address),
    province: regionNameFromAddress(address),
    country: address.country || (code ? countryNames.of(code) : ""),
    countryCode: code,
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

  const computerDateTime = useMemo(() => new Date().toLocaleString(), []);

  const set = (key, value) => setDraft((old) => ({ ...old, [key]: value }));

  function chooseCountry(code) {
    setDraft((old) => ({
      ...old,
      countryCode: code,
      country: code ? countryNames.of(code) : "",
      method: recommendedMethod(code),
    }));
  }

  function useDevice() {
    setBusy(true);
    setError("");
    setMessage("");

    if (!navigator.geolocation) {
      setError("Device location is unavailable. Enter your coordinates manually.");
      setBusy(false);
      return;
    }

    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const timezone = systemZone();
          const geo = await reverseGeocode(coords.latitude, coords.longitude);
          const fallbackCode = regions.zones[timezone] || geo.countryCode || "";
          const finalCode = geo.countryCode || fallbackCode;
          setDraft((old) => ({
            ...old,
            latitude: coords.latitude.toFixed(5),
            longitude: coords.longitude.toFixed(5),
            timezone,
            useDeviceTimezone: true,
            city: geo.city || old.city,
            province: geo.province || old.province,
            countryCode: finalCode || old.countryCode,
            country: geo.country || (finalCode ? countryNames.of(finalCode) : old.country),
            method: recommendedMethod(finalCode || old.countryCode),
          }));
          setMessage("Location filled from your device. Review the city, province or state, and country before continuing.");
        } catch {
          const timezone = systemZone();
          const code = regions.zones[timezone] || "";
          setDraft((old) => ({
            ...old,
            latitude: coords.latitude.toFixed(5),
            longitude: coords.longitude.toFixed(5),
            timezone,
            useDeviceTimezone: true,
            countryCode: code || old.countryCode,
            country: code ? countryNames.of(code) : old.country,
            method: recommendedMethod(code || old.countryCode),
          }));
          setMessage("Coordinates were received, but the place name could not be filled automatically. Please confirm the city, province or state, and country.");
        } finally {
          setBusy(false);
        }
      },
      (e) => {
        setError(`Could not get device location: ${e.message}. Enter the details manually or allow location in Windows settings.`);
        setBusy(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  }

  function validLocation() {
    const lat = Number(draft.latitude);
    const lon = Number(draft.longitude);
    if (
      !draft.countryCode ||
      !draft.country.trim() ||
      !draft.city.trim() ||
      !draft.province.trim() ||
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
    if (step === 2 && !validLocation()) {
      setError("Enter a valid city, province or state, country, coordinates, and IANA time zone.");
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
              <p>
                Use your current device location or enter the details manually. Athan should know your city,
                province or state, country, coordinates, and time zone before calculations are added.
              </p>
              <button className="setup-secondary" onClick={useDevice} disabled={busy}>
                {busy ? "Getting location…" : "Use current device location"}
              </button>
              <div className="setup-grid">
                <Field name="Country / region">
                  <select value={draft.countryCode} onChange={(e) => chooseCountry(e.target.value)}>
                    <option value="">Choose country</option>
                    {countryOptions.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field name="Country name">
                  <input value={draft.country} onChange={(e) => set("country", e.target.value)} placeholder="Canada" />
                </Field>
                <Field name="City">
                  <input value={draft.city} onChange={(e) => set("city", e.target.value)} placeholder="Mississauga" />
                </Field>
                <Field name="Province / territory / state">
                  <input value={draft.province} onChange={(e) => set("province", e.target.value)} placeholder="Ontario" />
                </Field>
                <Field name="Latitude">
                  <input type="number" step="any" min="-90" max="90" value={draft.latitude} onChange={(e) => set("latitude", e.target.value)} />
                </Field>
                <Field name="Longitude">
                  <input type="number" step="any" min="-180" max="180" value={draft.longitude} onChange={(e) => set("longitude", e.target.value)} />
                </Field>
                <Field name="IANA time zone" wide>
                  <input value={draft.timezone} onChange={(e) => setDraft((old) => ({ ...old, timezone: e.target.value, useDeviceTimezone: false }))} />
                </Field>
              </div>
              <div className="setup-inline-actions">
                <button className="setup-secondary" onClick={() => setDraft((old) => ({ ...old, timezone: systemZone(), useDeviceTimezone: true }))}>
                  Use computer time zone
                </button>
                <p className="setup-small">Current computer date and time: {computerDateTime}. Athan reads the system clock; no separate permission is needed.</p>
              </div>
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
                  ["Location", `${draft.city}, ${draft.province}, ${draft.country}`],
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
