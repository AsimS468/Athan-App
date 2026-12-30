import { useEffect, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import "./monthly-calendar.css";

const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2000, i, 1).toLocaleDateString("en", { month: "long" }));
const EVENTS = ["Fajr", "Sunrise", "Dhuhr", "Asr", "Maghrib", "Isha", "Qiyaam"];
const YEARS = Array.from({ length: 201 }, (_, i) => 1900 + i);
const dateKey = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;
const clampYear = y => Math.max(1900, Math.min(2100, y));
const monthStart = d => new Date(clampYear(d.getFullYear()), d.getMonth(), 1);

export default function MonthlyCalendar({ today, settings, scheduleKey, volumeReady, alertQueue, formatTime, simulated, memory, memoryKey }) {
  const [month, setMonth] = useState(() => memory?.current && memory.current.key === memoryKey ? new Date(memory.current.year, memory.current.month, 1) : monthStart(today));
  const [view, setView] = useState(() => memory?.current && memory.current.key === memoryKey ? memory.current.view : "times");
  const [result, setResult] = useState(null);
  const [retry, setRetry] = useState(0);
  const year = month.getFullYear(), index = month.getMonth();
  useEffect(() => { if (memory) { memory.current = { key: memoryKey, year, month: index, view }; try { localStorage.setItem("athan-calendar-resume-v1", JSON.stringify(memory.current)); } catch {} } }, [memory, memoryKey, year, index, view]);
  const count = new Date(year, index+1, 0).getDate();
  const todayKey = dateKey(today);
  const key = JSON.stringify([year, index, scheduleKey, retry]);
  const active = result?.key === key ? result : null;
  const rows = active?.rows ?? [];
  const estimated = rows.some(row => row.events.some(e => e.estimated));
  const unavailable = rows.some(row => row.error || EVENTS.some(n => !row.events.some(e => e.name === n)));
  useEffect(() => {
    if (!volumeReady) return;
    let alive = true;
    async function load() {
      try {
        // Wait until React's latest preferences reach the native scheduler.
        await alertQueue.current;
        if (!alive) return;
        const rows = await invoke("get_monthly_prayer_schedule", { year, month: index+1 });
        if (alive) setResult({ key, rows });
      } catch (error) {
        if (alive) setResult({ key, error: String(error) });
      }
    }
    load();
    return () => { alive = false; };
  }, [key, year, index, volumeReady, alertQueue]);
  function move(delta) {
    setMonth(old => {
      const next = new Date(old.getFullYear(),old.getMonth()+delta,1);
      return next.getFullYear() < 1900 || next.getFullYear() > 2100 ? old : next;
    });
  }
  const location = [settings.city, simulated ? "" : (settings.province || settings.regionShort), settings.country].filter(Boolean).join(", ");
  return <section className="panel settings-panel monthly-calendar">
    <div className="monthly-toolbar">
      <button className="monthly-arrow" onClick={()=>move(-1)} disabled={year===1900&&index===0} aria-label="Previous month">‹</button>
      <select aria-label="Month" value={index} onChange={e=>setMonth(new Date(year,Number(e.target.value),1))}>{MONTHS.map((m,i)=><option value={i} key={m}>{m}</option>)}</select>
      <select aria-label="Year" value={year} onChange={e=>setMonth(new Date(Number(e.target.value),index,1))}>{YEARS.map(y=><option key={y}>{y}</option>)}</select>
      <button className="monthly-arrow" onClick={()=>move(1)} disabled={year===2100&&index===11} aria-label="Next month">›</button>
      <button className="monthly-today" onClick={()=>setMonth(monthStart(today))}>Today</button>
    </div>
    <div className="monthly-meta">
      <div><strong>{location || "No location selected"}</strong><small>{settings.method} · {settings.madhab} · {settings.timezone}{simulated ? " · Simulated location" : ""}</small></div>
      <div className="monthly-views" aria-label="Calendar view">
        <button aria-pressed={view==="times"} onClick={()=>setView("times")}>Prayer times</button>
        <button aria-pressed={view==="grid"} onClick={()=>setView("grid")}>Month grid</button>
      </div>
    </div>
    {view==="grid" ? <div className="calendar-grid monthly-date-grid">
      {["Sun","Mon","Tue","Wed","Thu","Fri","Sat"].map(d=><span key={d} className="muted">{d}</span>)}
      {Array.from({length:month.getDay()},(_,i)=><span key={`blank-${i}`}/>)}
      {Array.from({length:count},(_,i)=>{const d=new Date(year,index,i+1);return <span key={i} className={dateKey(d)===todayKey?"calendar-today":""}>{i+1}</span>;})}
    </div> : <>
      {!active ? <div className="monthly-status" role="status">Calculating monthly prayer times…</div> : active.error ? <div className="monthly-status" role="alert"><strong>Prayer times unavailable</strong><p>{active.error}</p><button className="monthly-today" onClick={()=>setRetry(n=>n+1)}>Retry</button></div> : <div className="monthly-table-wrap" tabIndex={0} aria-label="Scrollable monthly prayer timetable">
        <table className="monthly-table" aria-label={`${MONTHS[index]} ${year} prayer times`}>
          <thead><tr><th scope="col">Day</th>{EVENTS.map(name=><th scope="col" key={name}>{name}</th>)}</tr></thead>
          <tbody>{rows.map(row=><tr key={row.date} className={row.date===todayKey?"monthly-current-day":""} aria-current={row.date===todayKey?"date":undefined}>
            <th scope="row" title={row.error || row.date}>{String(row.day).padStart(2,"0")}{row.error&&<span className="monthly-warning" title={row.error}> !</span>}</th>
            {EVENTS.map(name=>{const events=row.events.filter(e=>e.name===name);return <td key={name}>{events.length?events.map(e=><span key={e.timestampMs} className={e.estimated?"monthly-estimated":""} title={e.estimated?"Estimated using high-latitude adjustment":undefined}>{e.estimated?"~":""}{formatTime(e.time,settings.hour24)}</span>):"—"}</td>;})}
          </tr>)}</tbody>
        </table>
      </div>}
      {active?.rows&&<p className="monthly-footnote">Times use each event’s local calendar date.{estimated&&" ~ Estimated times."}{unavailable&&" — Unavailable; ! indicates a calculation error."}</p>}
    </>}
  </section>;
}
