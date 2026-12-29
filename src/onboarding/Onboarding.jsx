import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import regions from "./zones.json";
import "./onboarding.css";

const STEPS = ["Welcome", "Notifications", "Location & time", "Calculation", "Juristic method", "Startup & audio", "Ready"];
const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
const countryOptions = regions.countries.map(code => ({ code, name: countryNames.of(code) })).sort((a,b) => a.name.localeCompare(b.name));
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
  return <label className="setup-toggle"><span><strong>{label}</strong><small>{detail}</small></span><input type="checkbox" checked={value} onChange={e => change(e.target.checked)} /></label>;
}
function Field({ name, children }) { return <label className="setup-field"><span>{name}</span>{children}</label>; }
function initial(defaults) {
  const timezone = systemZone();
  const countryCode = regions.zones[timezone] || "";
  return { ...defaults, timezone, countryCode, city: "", country: countryCode ? countryNames.of(countryCode) : "", latitude: "", longitude: "", method: recommendedMethod(countryCode), notificationsEnabled: true, useDeviceTimezone: true };
}
export default function Onboarding({ defaults, methods, icon, onComplete }) {
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState(() => initial(defaults));
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const set = (key, value) => setDraft(old => ({ ...old, [key]: value }));
  function chooseCountry(code) {
    setDraft(old => ({ ...old, countryCode: code, country: code ? countryNames.of(code) : "", method: recommendedMethod(code) }));
  }
  function useDevice() {
    setBusy(true); setError(""); setMessage("");
    if (!navigator.geolocation) { setError("Device location is unavailable. Enter your coordinates manually."); setBusy(false); return; }
    navigator.geolocation.getCurrentPosition(({coords}) => {
      const timezone = systemZone();
      const code = regions.zones[timezone] || "";
      setDraft(old => ({ ...old, latitude: coords.latitude.toFixed(5), longitude: coords.longitude.toFixed(5), timezone, useDeviceTimezone: true, countryCode: code || old.countryCode, country: code ? countryNames.of(code) : old.country, method: recommendedMethod(code || old.countryCode) }));
      setMessage("Coordinates received. Confirm your country and enter your city if desired."); setBusy(false);
    }, e => { setError(`Could not get device location: ${e.message}. Enter coordinates manually or allow location in Windows settings.`); setBusy(false); }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 0 });
  }
  function validLocation() {
    const lat = Number(draft.latitude), lon = Number(draft.longitude);
    if (!draft.countryCode || !draft.latitude.trim() || !draft.longitude.trim() || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180) return false;
    try { new Intl.DateTimeFormat("en", { timeZone: draft.timezone }).format(); return true; } catch { return false; }
  }
  async function testNotification() {
    setBusy(true); setError(""); setMessage("");
    try { await invoke("test_setup_notification"); setMessage("Test sent. If no banner appears, check Windows Settings → System → Notifications and Do not disturb."); }
    catch (e) { setError(String(e)); }
    finally { setBusy(false); }
  }
  async function next() {
    setError(""); setMessage("");
    if (step === 2 && !validLocation()) { setError("Choose a country and enter valid latitude, longitude and IANA time zone."); return; }
    if (step < STEPS.length-1) { setStep(s => s+1); return; }
    setBusy(true);
    try {
      // Write UI settings before committing the native first-launch marker.
      // A reset or unfinished wizard ignores any stale localStorage values.
      const saved = { ...draft, city: draft.city.trim() || draft.country, volume: 50 };
      localStorage.setItem("athan-ui-settings-v1", JSON.stringify(saved));
      await invoke("finish_setup", { autoStart: saved.autoStart });
      onComplete();
    } catch (e) { setError(`Could not finish setup: ${e}`); }
    finally { setBusy(false); }
  }
  return <div className="setup-shell">
    <aside className="setup-side"><img src={icon} alt=""/><strong>Athan</strong><p>FIRST-TIME SETUP</p><ol>{STEPS.map((label,i) => <li key={label} className={i===step?"active":i<step?"done":""}><span>{i<step?"✓":i+1}</span>{label}</li>)}</ol></aside>
    <main className="setup-main"><header><span>STEP {step+1} OF {STEPS.length}</span><div className="setup-progress"><i style={{width:`${100*(step+1)/STEPS.length}%`}}/></div></header>
      <section className="setup-content" key={step}>
        {step===0 && <><h1>Welcome to Athan</h1><p>Set up your prayer reminders, location and preferences. Athan continues running in the system tray even when its window is closed.</p><div className="setup-note">Your default Athans are Nasser Al-Qatami, volume is 50%, and all seven events have sound enabled.</div><p className="setup-note">Development build: prayer times are still placeholders until the calculation engine is implemented.</p></>}
        {step===1 && <><h1>Prayer notifications</h1><p>Receive a Windows notification when a prayer or reminder is due.</p><ToggleRow label="Enable notifications" detail="Sound settings remain independent of Windows notifications." value={draft.notificationsEnabled} change={v=>set("notificationsEnabled",v)}/><button className="setup-secondary" disabled={busy||!draft.notificationsEnabled} onClick={testNotification}>Send test notification</button><p className="setup-small">Windows controls whether banners appear. Desktop apps do not have a universal notification permission prompt.</p></>}
        {step===2 && <><h1>Location &amp; time</h1><p>Use your device location or enter coordinates manually. Your location stays on this device; no third-party lookup is used.</p><button className="setup-secondary" onClick={useDevice} disabled={busy}>{busy?"Getting location…":"Allow and use device location"}</button><div className="setup-grid"><Field name="Country / region"><select value={draft.countryCode} onChange={e=>chooseCountry(e.target.value)}><option value="">Choose country</option>{countryOptions.map(c=><option key={c.code} value={c.code}>{c.name}</option>)}</select></Field><Field name="City (optional)"><input value={draft.city} onChange={e=>set("city",e.target.value)} placeholder="Your city"/></Field><Field name="Latitude"><input type="number" step="any" min="-90" max="90" value={draft.latitude} onChange={e=>set("latitude",e.target.value)}/></Field><Field name="Longitude"><input type="number" step="any" min="-180" max="180" value={draft.longitude} onChange={e=>set("longitude",e.target.value)}/></Field><Field name="IANA time zone"><input value={draft.timezone} onChange={e=>setDraft(old=>({...old,timezone:e.target.value,useDeviceTimezone:false}))}/></Field><button className="setup-secondary" onClick={()=>setDraft(old=>({...old,timezone:systemZone(),useDeviceTimezone:true}))}>Use computer time zone</button></div><p className="setup-small">Current computer date and time: {new Date().toLocaleString()}. Athan reads the system clock; no separate permission is needed.</p></>}
        {step===3 && <><h1>Calculation method</h1><p>Athan suggests a method based on your selected country. You can change it to match your local mosque.</p><div className="setup-note">Suggested for {draft.country}: <strong>{recommendedMethod(draft.countryCode)}</strong></div><Field name="Calculation authority"><select value={draft.method} onChange={e=>set("method",e.target.value)}>{methods.map(m=><option key={m}>{m}</option>)}</select></Field><p className="setup-small">This saves your preference only. Real calculations will be added later.</p></>}
        {step===4 && <><h1>Juristic method</h1><p>Select the method used to determine Asr. This is your choice, rather than an automatic assumption based on your location.</p>{["Standard","Hanafi"].map(m=><label key={m} className={`setup-choice ${draft.madhab===m?"selected":""}`}><input type="radio" name="madhab" checked={draft.madhab===m} onChange={()=>set("madhab",m)}/><span><strong>{m}</strong><small>{m==="Hanafi"?"Hanafi Asr shadow factor":"Standard Asr shadow factor"}</small></span></label>)}</>}
        {step===5 && <><h1>Startup &amp; audio</h1><p>Choose how Athan should behave when you sign in to Windows and when a prayer finishes.</p><ToggleRow label="Launch on startup" detail="Start Athan automatically when you sign in to Windows." value={draft.autoStart} change={v=>set("autoStart",v)}/><ToggleRow label="Bismillah on startup" detail="Play once when Athan starts." value={draft.bismillah} change={v=>set("bismillah",v)}/><ToggleRow label="Dua after Athan" detail="Play after a scheduled obligatory-prayer Athan finishes." value={draft.dua} change={v=>set("dua",v)}/></>}
        {step===6 && <><h1>You're ready</h1><p>Review your settings and start Athan.</p><dl className="setup-summary">{[["Location",`${draft.city||draft.country}, ${draft.timezone}`],["Calculation",draft.method],["Juristic method",draft.madhab],["Notifications",draft.notificationsEnabled?"Enabled":"Off"],["Startup",draft.autoStart?"Enabled":"Off"],["Bismillah / dua",`${draft.bismillah?"On":"Off"} / ${draft.dua?"On":"Off"}`],["Default reciter","Nasser Al-Qatami (Fajr and other Athans)"],["Volume","50%"],["Alert modes","Sound on for all events"]].map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></>}
        {error&&<p className="setup-error" role="alert">{error}</p>}{message&&<p className="setup-note" role="status">{message}</p>}
      </section>
      <footer><button className="setup-secondary" disabled={step===0||busy} onClick={()=>{setStep(s=>s-1);setError("");setMessage("");}}>Back</button><button className="setup-primary" disabled={busy} onClick={next}>{step===STEPS.length-1?"Start Athan":"Continue"}</button></footer>
    </main>
  </div>;
}
