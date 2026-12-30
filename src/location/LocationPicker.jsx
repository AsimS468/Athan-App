import { useEffect, useId, useMemo, useRef, useState } from "react";
import "./location-picker.css";
import regions from "../onboarding/zones.json";
import { deviceDraft, getDevicePosition, systemTimeZone } from "./device-location.mjs";
const fallbackCountries = Object.fromEntries(regions.countries.map(code => [code, new Intl.DisplayNames(["en"], {type:"region"}).of(code)]));

// Fetch a bundled, offline asset instead of importing a large JSON module.
// Vite copies public/location/cities.json into the production frontend.
let databasePromise;
function loadDatabase() {
  if (!databasePromise) {
    const url = `${import.meta.env.BASE_URL}location/cities.json`;
    databasePromise = fetch(url).then(async response => {
      if (!response.ok) throw new Error(`City database could not be read (HTTP ${response.status}). Check public/location/cities.json.`);
      const text = await response.text();
      if (text.startsWith("version https://git-lfs.github.com/spec/v1")) throw new Error("The city database is a Git LFS pointer, not JSON. Retrieve the actual file with git lfs pull.");
      let data;
      try { data = JSON.parse(text); }
      catch { throw new Error("Invalid city database JSON. Check public/location/cities.json and restore the original dataset if needed."); }
      if (!Array.isArray(data?.rows) || !data.rows.length || !data.rows.every(row => Array.isArray(row) && row.length >= 8)) {
        throw new Error("City database is empty or has an unexpected format.");
      }
      return data;
    }).catch(error => {
      databasePromise = undefined;
      throw error;
    });
  }
  return databasePromise;
}
const normalize = value => String(value ?? "").normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim();
const caption = r => [r[1], r[2]].filter(Boolean).join(", ");
const letter = name => { const c = normalize(name).charAt(0).toUpperCase(); return /[A-Z]/.test(c) ? c : "#"; };
const formatPlace = value => [value.city, value.province, value.country].filter(Boolean).join(", ");
const initialDraft = value => ({ city: value.city || "", province: value.province || "", country: value.country || "", countryCode: value.countryCode || "", latitude: String(value.latitude ?? ""), longitude: String(value.longitude ?? ""), timezone: value.timezone || "", regionShort: value.regionShort || "", useDeviceTimezone: false, locationSource: "manual" });
const PAGE = 100;

// Effects: selecting a row fills a draft, not the saved location. Apply commits
// a validated, complete location atomically to the calling settings component.
export default function LocationPicker({ value, onApply, onPendingChange, disabled = false }) {
  const [db, setDb] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [filter, setFilter] = useState("");
  const [query, setQuery] = useState("");
  const [initialLetter, setInitialLetter] = useState("");
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [active, setActive] = useState(-1);
  const [pending, setPending] = useState(null);
  const [manual, setManual] = useState(false);
  const [mode, setMode] = useState(value.locationSource === "device" ? "device" : "manual");
  const [locating, setLocating] = useState(false);
  const [deviceDetails, setDeviceDetails] = useState(null);
  const request = useRef(0);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const wrapper = useRef(null);
  
  const list = useRef(null);
  const id = useId();
  useEffect(() => { let alive = true; setLoadError(""); loadDatabase().then(data => { if (alive) { setDb(data); setLoadError(""); } }).catch(e => { if (alive) setLoadError(e.message || String(e)); }); return () => { alive = false; }; }, [loadAttempt]);
  // Do not leave the onboarding navigation locked when the selector unmounts.
  useEffect(() => () => { request.current++; onPendingChange?.(false); }, [onPendingChange]);
  useEffect(() => { if (!open) return; const listener = e => { if (!wrapper.current?.contains(e.target)) setOpen(false); }; document.addEventListener("pointerdown", listener); return () => document.removeEventListener("pointerdown", listener); }, [open]);
  const countries = useMemo(() => Object.entries(db?.countries || fallbackCountries).sort((a,b) => a[1].localeCompare(b[1])), [db]);
  const searchableCountries = useMemo(() => db ? [...new Map(db.rows.map(r => [r[3], r[2]])).entries()].sort((a,b) => a[1].localeCompare(b[1])) : [], [db]);
  const index = useMemo(() => db ? db.rows.map((row, i) => ({ row, i, text: normalize([row[0],row[1],row[2],row[7]].join(" ")) })) : [], [db]);
  const matches = useMemo(() => { const terms = normalize(query).split(/[\s,]+/).filter(Boolean); return index.filter(x => (!filter || x.row[3] === filter) && (!initialLetter || letter(x.row[0]) === initialLetter) && terms.every(term => x.text.includes(term))); }, [index, filter, query, initialLetter]);
  const visible = matches.slice(0, limit);
  const zones = useMemo(() => {
    const all = new Set(["UTC", systemTimeZone(), ...Object.keys(regions.zones), ...Object.values(db?.countryZones || {}).flat()]);
    if (pending?.timezone) all.add(pending.timezone);
    const preferred = db?.countryZones?.[pending?.countryCode] || [];
    return { preferred, others: [...all].filter(z => !preferred.includes(z)).sort() };
  }, [db, pending?.countryCode, pending?.timezone]);
  function updateSearch(value) { setInitialLetter(""); setQuery(value); setOpen(true); setLimit(PAGE); setActive(-1); if (list.current) list.current.scrollTop = 0; }
  function selectRow(row) {
    const [city, province, country, countryCode, latitude, longitude, timezone, regionShort] = row;
    setPending({ city, province, country, countryCode, latitude: String(latitude), longitude: String(longitude), timezone, regionShort, useDeviceTimezone: false, locationSource: "manual" });
    setMode("manual"); setDeviceDetails(null); setManual(false); setOpen(false); setQuery(city); setError(""); setStatus(""); onPendingChange?.(true);
  }
  function edit(key, next) { if (["latitude","longitude"].includes(key)) setDeviceDetails(null); setPending(old => ({ ...old, [key]: next, ...(key === "province" ? { regionShort: "" } : {}), ...(key === "timezone" ? {useDeviceTimezone:false} : {}), ...(["latitude","longitude"].includes(key) ? {locationSource:"manual"} : {}) })); setError(""); }
  function chooseCountry(code) { setPending(old => ({ ...old, countryCode: code, country: (db?.countries || fallbackCountries)[code] || "", province: "", regionShort: "", timezone: mode === "device" ? old.timezone : "" })); }
  function manualEntry() { setMode("manual"); setDeviceDetails(null); setPending(initialDraft(value)); setManual(true); setOpen(false); setError(""); setStatus(""); onPendingChange?.(true); }
  function chooseManual() {
    request.current++; setLocating(false); setMode("manual"); setDeviceDetails(null);
    setPending(null); setManual(false); setQuery(""); setOpen(false); setError(""); setStatus(""); onPendingChange?.(false);
  }
  async function locateDevice() {
    if (disabled || locating) return;
    const token = ++request.current;
    setMode("device"); setOpen(false); setPending(null); setQuery(""); setDeviceDetails(null);
    setLocating(true); setError(""); setStatus(""); onPendingChange?.(true);
    try {
      const coords = await getDevicePosition();
      const data = await loadDatabase().then(data => {
        if (token === request.current) { setDb(data); setLoadError(""); }
        return data;
      }).catch(e => {
        if (token === request.current) setLoadError(e.message || String(e));
        return null;
      });
      if (token !== request.current) return;
      const result = deviceDraft(coords, data?.rows || []);
      setPending(result.draft); setManual(true); setDeviceDetails({ ...result, databaseUnavailable: !data });
    } catch (e) {
      if (token !== request.current) return;
      setError(e.message || String(e)); onPendingChange?.(false);
    } finally { if (token === request.current) setLocating(false); }
  }
  function cancel() { request.current++; setLocating(false); setPending(null); setDeviceDetails(null); setQuery(""); setOpen(false); setError(""); onPendingChange?.(false); }
  function apply() {
    if (!pending) return;
    const lat = Number(pending.latitude), lon = Number(pending.longitude);
    if (!pending.city.trim() || !pending.countryCode || !pending.country.trim() || !pending.latitude.trim() || !pending.longitude.trim() || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat)>90 || Math.abs(lon)>180 || !pending.timezone.trim()) { setError("Enter a city, country, valid coordinates and a time zone."); return; }
    try { new Intl.DateTimeFormat("en", { timeZone: pending.timezone }).format(); } catch { setError("Select a valid IANA time zone."); return; }
    onApply({ ...pending, city: pending.city.trim(), province: pending.province.trim(), latitude: String(lat), longitude: String(lon) });
    setStatus("Location saved."); setDeviceDetails(null); setPending(null); setOpen(false); setError(""); onPendingChange?.(false);
  }
  function keyDown(e) {
    if (e.key === "Escape") { setOpen(false); return; }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault(); setOpen(true); const step = e.key === "ArrowDown" ? 1 : -1;
      const next = Math.max(0, Math.min(visible.length - 1, active + step)); setActive(next);
      requestAnimationFrame(() => document.getElementById(`${id}-option-${next}`)?.scrollIntoView({ block: "nearest" }));
    } else if (e.key === "Enter" && open && visible.length) { e.preventDefault(); selectRow(visible[Math.max(0, active)].row); }
  }
  return <div className="city-picker" ref={wrapper} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
    <p className="city-current">{formatPlace(value) || "No location selected"}</p>
    <div className="city-source-options" role="group" aria-label="Location source">
      <button type="button" aria-pressed={mode === "device"} disabled={disabled || locating} onClick={locateDevice}>{locating ? "Finding location…" : "Use device location"}</button>
      <button type="button" aria-pressed={mode === "manual"} disabled={disabled} onClick={chooseManual}>Choose a city</button>
    </div>
    {mode === "device" && !pending && <p className="city-message">{locating ? "Waiting for your computer’s location service…" : "Get your current coordinates and computer time zone. You can review the result before saving."}</p>}
    {mode === "manual" && <><div className="city-search-fields">
      <label className="city-field"><span>Country filter</span><select value={filter} disabled={!db || disabled} onChange={e => { setFilter(e.target.value); setInitialLetter(""); setLimit(PAGE); setActive(-1); setOpen(true); }}><option value="">All countries</option>{searchableCountries.map(([code,name]) => <option key={code} value={code}>{name}</option>)}</select></label>
      <div className="city-field city-combobox"><label htmlFor={`${id}-search`}>City</label><div className="city-search-input"><input id={`${id}-search`} role="combobox" aria-autocomplete="list" aria-expanded={open} aria-controls={`${id}-list`} aria-activedescendant={open && active >= 0 && visible.length ? `${id}-option-${active}` : undefined} autoComplete="off" value={query} disabled={!db || disabled} onFocus={() => setOpen(true)} onChange={e => updateSearch(e.target.value)} onKeyDown={keyDown} placeholder={db ? "Type or browse cities…" : loadError ? "Database unavailable" : "Loading cities…"}/><button type="button" className="city-chevron" aria-label="Toggle city list" disabled={!db||disabled} onClick={() => { setOpen(o => !o); }}>{open ? "▴" : "▾"}</button></div></div>
    </div>
    {open && db && <><div className="city-alphabet" aria-label="Browse cities by first letter"><button type="button" aria-pressed={!initialLetter} onClick={()=>{setInitialLetter("");setLimit(PAGE);setActive(-1);}}>All</button>{"ABCDEFGHIJKLMNOPQRSTUVWXYZ#".split("").map(c=><button type="button" key={c} aria-pressed={initialLetter===c} onClick={()=>{setInitialLetter(c);setQuery("");setLimit(PAGE);setActive(-1);if(list.current)list.current.scrollTop=0;}}>{c}</button>)}</div><div className="city-results" ref={list}>
      <div role="listbox" id={`${id}-list`} aria-label="Cities" >{visible.map(({row,i},n) => <div key={i}>{(n===0 || letter(row[0])!==letter(visible[n-1].row[0])) && <div className="city-letter" aria-hidden="true">{letter(row[0])}</div>}<button type="button" id={`${id}-option-${n}`} role="option" aria-selected={active===n} className={`city-option ${active===n?"active":""}`} onPointerMove={()=>setActive(n)} onClick={()=>selectRow(row)}><strong>{row[0]}</strong><small>{caption(row)} · {row[4]}, {row[5]}</small></button></div>)}</div>
      {!matches.length && <p className="city-message">No matching cities. Try a different country or enter coordinates manually.</p>}
      {visible.length < matches.length && <button type="button" className="city-more" onClick={()=>setLimit(n=>n+PAGE)}>Show more cities ({matches.length.toLocaleString()} matches)</button>}
    </div></>}
    {loadError && <><p className="city-error">Could not load the offline city database. {loadError}</p><button type="button" className="city-link" disabled={disabled} onClick={() => setLoadAttempt(n => n + 1)}>Retry database</button></>}
    {!pending && <button type="button" className="city-link" disabled={disabled} onClick={manualEntry}>Enter location manually</button>}</>}
    {!pending && error && <p className="city-error" role="alert">{error}</p>}
    {pending && <div className="city-edit">
      <p className="city-selected">{mode === "device" ? "Detected location — review before saving" : manual ? "Manual location" : formatPlace(pending)}</p>
      {deviceDetails && <p className="city-message">{deviceDetails.accuracy !== null ? `Reported accuracy: ${deviceDetails.accuracy >= 1000 ? (deviceDetails.accuracy/1000).toFixed(1)+" km" : Math.round(deviceDetails.accuracy)+" m"}. ` : ""}{deviceDetails.match ? `Suggested place is ${deviceDetails.match.distanceKm.toFixed(1)} km from the detected point. Verify the city, region and country; the nearest database city may not be your actual city.` : deviceDetails.databaseUnavailable ? "The offline database failed to load. Your coordinates are available, but city matching is unavailable. Enter the city and country yourself or retry device location after fixing the database." : "No nearby city could be suggested. Enter the city and country yourself."}</p>}
      <div className="city-details">
        {manual && <><label className="city-field"><span>City</span><input value={pending.city} onChange={e=>edit("city",e.target.value)}/></label><label className="city-field"><span>Country</span><select value={pending.countryCode} onChange={e=>chooseCountry(e.target.value)}><option value="">Select country</option>{countries.map(([code,name])=><option key={code} value={code}>{name}</option>)}</select></label></>}
        <label className="city-field"><span>Province / state / territory (if applicable)</span><input value={pending.province} onChange={e=>edit("province",e.target.value)} placeholder="Optional"/></label>
        <label className="city-field"><span>Latitude</span><input type="number" step="any" min="-90" max="90" value={pending.latitude} onChange={e=>edit("latitude",e.target.value)}/></label>
        <label className="city-field"><span>Longitude</span><input type="number" step="any" min="-180" max="180" value={pending.longitude} onChange={e=>edit("longitude",e.target.value)}/></label>
        <label className="city-field"><span>Time zone {manual ? "" : "(suggested — confirm)"}</span><select value={pending.timezone} onChange={e=>edit("timezone",e.target.value)}><option value="">Select time zone</option>{zones.preferred.length>0&&<optgroup label="Selected country">{zones.preferred.map(z=><option key={z}>{z}</option>)}</optgroup>}<optgroup label="All other zones">{zones.others.map(z=><option key={z}>{z}</option>)}</optgroup></select></label>
      </div>
      <button type="button" className="city-link" onClick={()=>setPending(old=>({...old,timezone:systemTimeZone(),useDeviceTimezone:true}))}>Use computer time zone{pending.useDeviceTimezone ? " ✓" : ""}</button>
      <p className="city-message">{mode === "device" ? "Coordinates come from your device; the city suggestion is from the offline database. Confirm the time zone for your actual location." : manual ? "Enter local coordinates and the city’s time zone." : "Coordinates come from the local city database. Verify the suggested time zone and coordinates before saving."}</p>
      <div className="city-actions"><button type="button" className="city-link" onClick={cancel}>Cancel</button><button type="button" className="city-apply" disabled={disabled} onClick={apply}>Use this location</button></div>
      {error&&<p role="alert" className="city-error">{error}</p>}
    </div>}
    {status&&<p role="status" className="city-message">{status}</p>}
    {db?.source?.startsWith("GeoNames") && <p className="city-message">Location data: GeoNames (geonames.org), CC BY; adapted for Athan.</p>}
  </div>;
}
