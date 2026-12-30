import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { useWindowActivity } from "./window-activity.js";
import MonthlyCalendar from "./calendar/MonthlyCalendar.jsx";
import "./app-motion.css";
import "./resource-idle.css";
import { useResourceIdle } from "./use-resource-idle.js";
import "./App.css";
import Onboarding from "./onboarding/Onboarding.jsx";
import LocationPicker from "./location/LocationPicker.jsx";
import { systemTimeZone } from "./location/device-location.mjs";
import { HIJRI_METHODS, hijriAt, formatHijri, hijriSourceLabel, normalizeHijriOffset } from "./calendar/hijri.mjs";
import appIcon from "./assets/athan-icon.png";

// Optional Vite extension. A missing dev directory produces an empty glob.
const devExtension = Object.values(import.meta.glob("./dev/bridge.jsx", { eager: true }))[0];
const useDev = devExtension?.useDev ?? function useNoDev() { return { available: false, context: null }; };

// Local SVG icons: no extra npm dependency required.
const icons = {
  settings: (
    <>
      <circle cx="12" cy="12" r="3.1" />
      <polygon points="12.00,4.20 13.85,2.68 15.64,3.22 16.33,5.51 17.52,6.48 19.90,6.72 20.78,8.36 19.65,10.48 19.80,12.00 21.32,13.85 20.78,15.64 18.49,16.33 17.52,17.52 17.28,19.90 15.64,20.78 13.52,19.65 12.00,19.80 10.15,21.32 8.36,20.78 7.67,18.49 6.48,17.52 4.10,17.28 3.22,15.64 4.35,13.52 4.20,12.00 2.68,10.15 3.22,8.36 5.51,7.67 6.48,6.48 6.72,4.10 8.36,3.22 10.48,4.35" />
    </>
  ),
  stop: (
    <rect
      x="6"
      y="6"
      width="12"
      height="12"
      rx="1"
      fill="currentColor"
      stroke="none"
    />
  ),
  bellOff: (
    <>
      <path d="M9.3 4.3A6 6 0 0 1 18 10c0 4 3 6 3 6h-4M6 8c0 6-3 7-3 8h10M10 20h4M3 3l18 18" />
    </>
  ),
  scales: (
    <>
      <path d="M12 3v18m-6 0h12M4 7h16M6 7l-4 8h8L6 7m12 0-4 8h8l-4-8" />
    </>
  ),
  calculator: (
    <>
      <rect x="5" y="3" width="14" height="18" rx="2" />
      <path d="M8 7h8M8 11h1m6 0h1m-8 4h1m6 0h1m-8 3h1m6 0h1" />
    </>
  ),
  home: (
    <>
      <path d="m3 10 9-7 9 7v10H3z" />
      <path d="M9 20v-7h6v7" />
    </>
  ),
  pin: (
    <>
      <path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z" />
      <circle cx="12" cy="10" r="2.5" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
    </>
  ),
  sunrise: (
    <>
      <path d="M3 17h18M5 21h14M7 17a5 5 0 0 1 10 0M12 3v5m-6 2 2 2m10-2-2 2M3 13h2m14 0h2" />
    </>
  ),
  sunset: (
    <>
      <path d="M3 17h18M5 21h14M7 17a5 5 0 0 1 10 0M12 3v5m-2-2 2 2 2-2m-8 4 2 2m10-2-2 2" />
    </>
  ),
  moon: <path d="M20.5 15.5A9 9 0 0 1 8.5 3.5a9 9 0 1 0 12 12Z" />,
  cloud: (
    <>
      <path d="M3 17h18M6 21h12M7 17a5 5 0 0 1 10 0M12 5v3m-6 2 2 2m10-2-2 2" />
      <path d="M19 3v4m-2-2h4" />
    </>
  ),
  compass: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="m16 8-2.5 5.5L8 16l2.5-5.5z" />
    </>
  ),
  volume: (
    <>
      <path d="M3 9h4l5-4v14l-5-4H3zM16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12" />
    </>
  ),
  bell: (
    <>
      <path d="M18 8a6 6 0 0 0-12 0c0 6-3 7-3 8h18c0-1-3-2-3-8M10 20h4" />
    </>
  ),
  mute: (
    <>
      <path d="M3 9h4l5-4v14l-5-4H3zM16 9l5 6m0-6-5 6" />
    </>
  ),
  play: <path d="m8 5 12 7-12 7z" fill="currentColor" stroke="none" />,
  pause: (
    <>
      <path d="M9 5v14m6-14v14" strokeWidth="3" />
    </>
  ),
  chevron: <path d="m9 6 6 6-6 6" />,
  close: <path d="m6 6 12 12M18 6 6 18" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="2" />
      <path d="M7 3v4m10-4v4M3 10h18" />
    </>
  ),
  sliders: (
    <>
      <path d="M4 6h16M4 12h16M4 18h16" />
      <circle cx="8" cy="6" r="2" fill="var(--panel)" />
      <circle cx="15" cy="12" r="2" fill="var(--panel)" />
      <circle cx="10" cy="18" r="2" fill="var(--panel)" />
    </>
  ),
  music: (
    <>
      <path d="M9 18V5l11-2v13M9 9l11-2" />
      <ellipse cx="6" cy="18" rx="3" ry="2" />
      <ellipse cx="17" cy="16" rx="3" ry="2" />
    </>
  ),
  book: (
    <>
      <path d="M12 5c-3-2-6-2-9-1v15c3-1 6-1 9 1 3-2 6-2 9-1V4c-3-1-6-1-9 1zM12 5v15" />
    </>
  ),
  monitor: (
    <>
      <rect x="3" y="4" width="18" height="13" rx="2" />
      <path d="M12 17v4m-5 0h10" />
    </>
  ),
  upload: (
    <>
      <path d="M12 16V3m-5 5 5-5 5 5M4 16v5h16v-5" />
    </>
  ),
  check: <path d="m5 12 4 4L19 6" />,
  arrow: <path d="M19 12H5m6-6-6 6 6 6" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5m0-9v.1" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="9" />
      <ellipse cx="12" cy="12" rx="4" ry="9" />
      <path d="M3 12h18" />
    </>
  ),
};
function Icon({ name, size = 20, ...props }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      {icons[name]}
    </svg>
  );
}

const PRAYERS = [
  { id: "fajr", name: "Fajr", icon: "cloud", caption: "Dawn" },
  { id: "dhuhr", name: "Dhuhr", icon: "sun", caption: "Midday" },
  { id: "asr", name: "Asr", icon: "sun", caption: "Afternoon" },
  {
    id: "maghrib",
    name: "Maghrib",
    icon: "sunset",
    caption: "Sunset",
  },
  { id: "isha", name: "Isha", icon: "moon", caption: "Night" },
];
const DISPLAY_TIMES = [
  PRAYERS[0],
  { id: "sunrise", name: "Sunrise", },
  ...PRAYERS.slice(1),
  { id: "qiyam", name: "Qiyaam", },
];
const METHODS = [
  "ISNA (North America)",
  "Muslim World League",
  "Umm al-Qura",
  "Egyptian General Authority",
  "University of Islamic Sciences, Karachi",
  "Dubai",
  "Kuwait",
  "Singapore",
  "Custom",
];
const NAV = [
  { id: "home", title: "Home", icon: "home", desc: "Today's prayer times" },
  {
    id: "location",
    title: "Location & time",
    icon: "pin",
    desc: "City, coordinates & time zone",
  },
  {
    id: "calculation",
    title: "Calculation method",
    icon: "sliders",
    desc: "Authority, angles & adjustments",
  },
  {
    id: "juristic",
    title: "Juristic method",
    icon: "book",
    desc: "Standard or Hanafi Asr",
  },
  {
    id: "recitations",
    title: "Athan recitations",
    icon: "music",
  },
  {
    id: "notifications",
    title: "Notifications",
    icon: "bell",
  },
  {
    id: "audio",
    title: "Audio",
    icon: "volume",
  },
  {
    id: "qiblah",
    title: "Qiblah direction",
    icon: "compass",
  },
  { id: "calendar", title: "Calendar", icon: "calendar", },
  {
    id: "desktop",
    title: "Desktop",
    icon: "monitor",
  },
];
const DEFAULTS = {
  city: "",
  province: "",
  regionShort: "",
  countryCode: "",
  country: "",
  latitude: "",
  longitude: "",
  timezone: systemTimeZone(),
  locationSource: "manual",
  automaticTime: true,
  method: "Muslim World League",
  madhab: "Standard",
  highLatitude: "Middle of the night",
  fajrAngle: 15,
  ishaAngle: 15,
  offsets: Object.fromEntries(DISPLAY_TIMES.map((p) => [p.id, 0])),
  modes: {
    fajr: "athan",
    sunrise: "athan",
    dhuhr: "athan",
    asr: "athan",
    maghrib: "athan",
    isha: "athan",
    qiyam: "athan",
  },
  reciters: Object.fromEntries(PRAYERS.map((p) => [p.id, "none"])),
  defaultRecording: "bundled/otherprayers/Nasser Al-Qatami.mp3",
  defaultFajrRecording: "bundled/fajr/Nasser Al-Qatami.mp3",
  audioDefaultsVersion: 1,
  volume: 50,
  dua: true,
  bismillah: true,
  autoStart: false,
  notificationsEnabled: true,
  useDeviceTimezone: false,
  tray: true,
  miniWindow: false,
  hour24: false,
  hijriMethod: "legacy",
  hijriOffset: 0,
};
function loadSettings() {
  try {
    const saved = JSON.parse(
      localStorage.getItem("athan-ui-settings-v1") || "{}",
    );
    return {
      ...DEFAULTS,
      ...saved,
      hijriMethod: HIJRI_METHODS.some(m => m.value === saved.hijriMethod) ? saved.hijriMethod : DEFAULTS.hijriMethod,
      hijriOffset: normalizeHijriOffset(saved.hijriOffset),
      province: saved.province ?? "",
      regionShort: saved.regionShort ?? "",
      countryCode: saved.countryCode ?? "",
      tray: true,
      // Upgrade the old empty defaults once, without replacing chosen recordings.
      audioDefaultsVersion: DEFAULTS.audioDefaultsVersion,
      defaultRecording:
        saved.audioDefaultsVersion !== DEFAULTS.audioDefaultsVersion &&
        (!saved.defaultRecording || saved.defaultRecording === "none")
          ? DEFAULTS.defaultRecording
          : saved.defaultRecording ?? DEFAULTS.defaultRecording,
      defaultFajrRecording:
        saved.audioDefaultsVersion !== DEFAULTS.audioDefaultsVersion &&
        (!saved.defaultFajrRecording || saved.defaultFajrRecording === "none")
          ? DEFAULTS.defaultFajrRecording
          : saved.defaultFajrRecording ?? DEFAULTS.defaultFajrRecording,
      modes: { ...DEFAULTS.modes, ...saved.modes },
      reciters: Object.fromEntries(PRAYERS.map((p) => [p.id, saved.reciters?.[p.id] ?? "none"])),
      offsets: { ...DEFAULTS.offsets, ...saved.offsets },
    };
  } catch {
    return DEFAULTS;
  }
}
function formatTime(time, hour24) {
  if (!time || time === "—") return "—";
  const [h, m] = time.split(":").map(Number);
  return hour24
    ? time
    : `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
function durationText(seconds) {
  return [
    Math.floor(seconds / 3600),
    Math.floor((seconds % 3600) / 60),
    seconds % 60,
  ]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
function qiblahBearing(lat, lon) {
  if (String(lat).trim() === "" || String(lon).trim() === "") return null;
  lat = Number(lat);
  lon = Number(lon);
  if (
    !Number.isFinite(lat) ||
    !Number.isFinite(lon) ||
    Math.abs(lat) > 90 ||
    Math.abs(lon) > 180
  )
    return null;
  const rad = Math.PI / 180,
    a = lat * rad,
    b = 21.4225 * rad,
    d = (39.8262 - lon) * rad;
  if (Math.abs(lat - 21.4225) < 1e-7 && Math.abs(lon - 39.8262) < 1e-7)
    return null;
  return (
    (Math.atan2(
      Math.sin(d),
      Math.cos(a) * Math.tan(b) - Math.sin(a) * Math.cos(d),
    ) /
      rad +
      360) %
    360
  );
}
function Compass({ bearing, large = false }) {
  return (
    <div
      className={`compass ${large ? "compass-large" : ""}`}
      aria-label={
        bearing == null
          ? "Direction unavailable"
          : `Qiblah ${Math.round(bearing)} degrees from true north`
      }
    >
      <span className="north">N</span>
      <span className="east">E</span>
      <span className="south">S</span>
      <span className="west">W</span>
      <div className="compass-ring" />
      {bearing != null && (
        <svg
          className="compass-needle"
          style={{ transform: `rotate(${bearing}deg)` }}
          viewBox="0 0 60 60"
        >
          <path d="M30 5 40 37 30 31 20 37Z" fill="#e1bc76" />
          <circle cx="30" cy="30" r="3" fill="#171b1f" />
        </svg>
      )}
    </div>
  );
}
function ModeControl({ value, onChange, name }) {
  const choices = [
    ["athan", "volume", "Play Athan and notify"],
    ["notification", "bell", "Notification only"],
    ["silent", "bellOff", "Silent"],
  ];
  return (
    <div
      className="mode-control"
      role="group"
      aria-label={`${name} alert mode`}
    >
      {choices.map(([id, icon, label]) => (
        <button
          key={id}
          type="button"
          className={`mode-button ${value === id ? "selected" : ""}`}
          title={label}
          aria-label={`${name}: ${label}`}
          aria-pressed={value === id}
          onClick={() => onChange(id)}
        >
          <Icon name={icon} size={16} />
        </button>
      ))}
    </div>
  );
}
function Toggle({ checked, onChange, label }) {
  return (
    <button
      type="button"
      className={`toggle ${checked ? "on" : ""}`}
      role="switch"
      aria-label={label}
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  );
}
function SettingRow({ title, description, children }) {
  return (
    <div className="setting-row">
      <div>
        <div className="setting-label">{title}</div>
        {description && <div className="setting-desc">{description}</div>}
      </div>
      {children}
    </div>
  );
}
function Field({ label, children }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
function Select({ value, onChange, options, label }) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    >
      {options.map((o) =>
        typeof o === "string" ? (
          <option key={o}>{o}</option>
        ) : (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ),
      )}
    </select>
  );
}
// Vector decorations: no raster background or additional icon packages needed.
function Lattice({ className = "" }) {
  return (
    <svg
      className={className}
      viewBox="0 0 220 220"
      fill="none"
      stroke="currentColor"
      strokeWidth=".8"
      aria-hidden="true"
    >
      {Array.from({ length: 25 }, (_, i) => {
        const x = (i % 5) * 44,
          y = Math.floor(i / 5) * 44;
        return (
          <g key={i} transform={`translate(${x} ${y})`}>
            <path d="M22 0 29 15 44 22 29 29 22 44 15 29 0 22 15 15Z" />
            <rect
              x="9"
              y="9"
              width="26"
              height="26"
              transform="rotate(45 22 22)"
            />
            <path d="M0 0 44 44M44 0 0 44" opacity=".45" />
          </g>
        );
      })}
    </svg>
  );
}
function Mosque({ className = "" }) {
  return (
    <svg className={className} viewBox="0 0 220 140" aria-hidden="true">
      <path
        fill="currentColor"
        d="M0 140V126l15-10 20 7V70h-3v-8h3v-9l7-10 7 10v9h3v8h-3v57l15 4V91h-4c0-22 33-29 46-48 13 19 46 26 46 48h-4v40l22-8V88h-3v-7h3v-10l6-9 6 9v10h3v7h-3v39l22-6 16 8v11Z"
      />
      <path
        fill="currentColor"
        d="M106 47V27h2v20zM111 8a13 13 0 1 0 10 19A11 11 0 0 1 111 8Z"
      />
      <g fill="#141411">
        <path d="M76 126v-16q6-13 12 0v16zM100 126v-16q6-13 12 0v16zM124 126v-16q6-13 12 0v16z" />
      </g>
      <path
        d="M0 134Q50 113 99 137T220 128V140H0Z"
        fill="#141411"
        opacity=".8"
      />
    </svg>
  );
}
function Rosette() {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth=".8"
      aria-hidden="true"
    >
      {[0, 30, 60].map((a) => (
        <rect
          key={a}
          x="5"
          y="5"
          width="14"
          height="14"
          transform={`rotate(${a} 12 12)`}
        />
      ))}
      <circle cx="12" cy="12" r="3" />
    </svg>
  );
}
// A drop area accepts files only for its own prayer category.
const AUDIO_ACCEPT = ".mp3,.wav,.ogg,.oga,.opus,.m4a,.m4b,.aac,.flac,.wma,.asf,.aif,.aiff,.aifc,.alac,.caf,.mka,.mp2,.mp1,.amr,.ac3,.eac3,.au,.ape,.wv,.tta,.mpc,.spx,.m4r,.webm,.mp4";
const MAX_AUDIO_BYTES = 50 * 1024 * 1024;

function AthanDropBox({ title, category, onImport, busy }) {
  const input = useRef(null);
  const [dragging, setDragging] = useState(false);

  return (
    <div
      className={`athan-dropbox ${dragging ? "dropbox-active" : ""}`}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = busy ? "none" : "copy";
        if (!busy) setDragging(true);
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setDragging(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setDragging(false);
        if (!busy) onImport(category, Array.from(event.dataTransfer.files));
      }}
    >
      <input
        ref={input}
        type="file"
        accept={AUDIO_ACCEPT}
        multiple
        hidden
        disabled={busy}
        onChange={(event) => {
          const files = Array.from(event.target.files || []);
          event.target.value = "";
          onImport(category, files);
        }}
      />
      <button
        type="button"
        className="dropbox-button"
        disabled={busy}
        onClick={() => input.current?.click()}
        aria-label={`Import ${title}`}
      >
        <Icon name="upload" size={22} />
        <strong>{title}</strong>
        <span>{busy ? "Importing…" : "Drop audio files or click to browse"}</span>
        <small>MP3, WAV, WMA, AAC, FLAC, Opus, AIFF and more</small>
      </button>
    </div>
  );
}

// Use an ASCII-only header so filenames in Arabic and other scripts survive IPC.
function encodeFileName(name) {
  return Array.from(new TextEncoder().encode(name), (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
}

function MainApp({ activity }) {
  // Keep only the nonvisual React state alive while the window is hidden.
  // A new visibility epoch mounts the visuals with the entrance class already
  // present; there is no fully painted dashboard before the animation begins.
  const { active, epoch, showPrepared } = activity;
  const resourceIdle = useResourceIdle(active);
  const [prepared, setPrepared] = useState(false);
  const [renderEpoch, setRenderEpoch] = useState(-1);
  const [finishedEpoch, setFinishedEpoch] = useState(-1);
  const [pageMotion, setPageMotion] = useState(false);
  const polling = active || !prepared;
  const showVisuals = active && prepared && renderEpoch === epoch;
  const enteringHome = showVisuals && finishedEpoch !== epoch;
  useEffect(() => {
    if (!enteringHome) return;
    const timer = window.setTimeout(() => setFinishedEpoch(epoch), 1400);
    return () => window.clearTimeout(timer);
  }, [enteringHome, epoch]);
  useEffect(() => { if (!active) setPageMotion(false); }, [active]);
  const calendarMemory = useRef(undefined);
  if (calendarMemory.current === undefined) {
    calendarMemory.current = null;
    try {
      if (window.__ATHAN_REOPENED__) calendarMemory.current = JSON.parse(localStorage.getItem("athan-calendar-resume-v1") || "null");
      else localStorage.removeItem("athan-calendar-resume-v1");
    } catch {}
  }
  const [savedSettings, setSettings] = useState(() => {
    const saved = loadSettings();
    if (saved.useDeviceTimezone) saved.timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || saved.timezone;
    return saved;
  });
  useEffect(() => {
    let alive = true;
    invoke("launch_on_startup_status").then(enabled=>{if(alive)setSettings(old=>({...old,autoStart:enabled}));}).catch(e=>console.error("Startup status:",e));
    return ()=>{alive=false;};
  },[]);
  const dev = useDev(savedSettings, polling);
  const settings = dev.context ? { ...savedSettings, ...dev.context.location } : savedSettings;
  const [page, setPage] = useState(() => {
    if (!window.__ATHAN_REOPENED__) return "home";
    try { const saved = localStorage.getItem("athan-page-resume-v1"); return NAV.some(n => n.id === saved) && !["dev", "settings"].includes(saved) ? saved : "home"; } catch { return "home"; }
  });
  useEffect(() => { try { localStorage.setItem("athan-page-resume-v1", page); } catch {} }, [page]);
  useEffect(() => {
    if (!active || !pageMotion) return;
    const timer = window.setTimeout(() => setPageMotion(false), 1050);
    return () => window.clearTimeout(timer);
  }, [page, pageMotion, active]);
  const [drawer, setDrawer] = useState(false);
  const [realNow, setNow] = useState(() => new Date());
  const now = dev.context ? new Date(dev.context.nowMs) : realNow;
  const [recordings, setRecordings] = useState([]);
  const [libraryLoading, setLibraryLoading] = useState(true);
  const [libraryError, setLibraryError] = useState("");
  const [importing, setImporting] = useState(false);
  const importLock = useRef(false);
  const [player, setPlayer] = useState({ recordingId: null, playing: false, scheduled: false, error: null });
  const playing = player.playing;
  const [notice, setNotice] = useState("");
  const [volumeReady, setVolumeReady] = useState(false);
  const [volumeSaveState, setVolumeSaveState] = useState("loading");
  const initialVolume = useRef(settings.volume);
  const volumeQueue = useRef(Promise.resolve());
  const volumeRevision = useRef(0);
  const drawerRef = useRef(null);
  const alertQueue = useRef(Promise.resolve());
  const alertSyncOk = useRef(false);
  const volumeSyncOk = useRef(false);
  const update = (key, value) =>
    setSettings((prev) => ({ ...prev, [key]: value }));
  const updateMap = (key, id, value) =>
    setSettings((prev) => ({ ...prev, [key]: { ...prev[key], [id]: value } }));
  useEffect(() => {
    if (!polling) return;
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), resourceIdle && !dev.context ? 5000 : 1000);
    return () => clearInterval(timer);
  }, [polling, resourceIdle, !!dev.context]);
  useEffect(() => {
    try {
      localStorage.setItem("athan-ui-settings-v1", JSON.stringify(savedSettings));
    } catch {
      /* Storage may be unavailable. */
    }
  }, [savedSettings]);
  // Rust's saved volume is authoritative. Only use localStorage to migrate
  // the first time this version is launched.
  useEffect(() => {
    let active = true;
    const oldVolume = initialVolume.current;
    const previousVolume = Number.isInteger(oldVolume) && oldVolume >= 0 && oldVolume <= 100
      ? oldVolume : null;
    invoke("get_volume", { previousVolume })
      .then((volume) => {
        if (!active) return;
        setSettings((prev) => ({ ...prev, volume }));
        volumeSyncOk.current = true;
        setVolumeSaveState("saved");
      })
      .catch((error) => {
        if (!active) return;
        setVolumeSaveState("error");
        setNotice(`Could not load saved volume: ${error}`);
      })
      .finally(() => { if (active) setVolumeReady(true); });
    return () => { active = false; };
  }, []);

  // Both sliders and mute share one ordered write queue. Keep the UI responsive
  // while saving each requested value without allowing older writes to win.
  function changeVolume(value) {
    if (!volumeReady) return;
    const volume = Math.max(0, Math.min(100, Math.round(value)));
    if (!Number.isFinite(volume)) return;
    setSettings((prev) => ({ ...prev, volume }));
    volumeSyncOk.current = false;
    setVolumeSaveState("saving");
    const revision = ++volumeRevision.current;
    volumeQueue.current = volumeQueue.current.then(async () => {
      // Skip queued intermediate slider positions superseded by a newer one.
      if (revision !== volumeRevision.current) return;
      try {
        await invoke("set_volume", { volume });
        if (revision === volumeRevision.current) { volumeSyncOk.current = true; setVolumeSaveState("saved"); }
      } catch (error) {
        if (revision === volumeRevision.current) {
          setVolumeSaveState("error");
          setNotice(`Could not save volume: ${error}`);
        }
      }
    });
  }

  // React only displays the native player's status. Playback never depends on this poll.
  useEffect(() => {
    if (!polling) return;
    let stopped = false, timer;
    async function refresh() {
      try {
        const status = await invoke("playback_status");
        if (!stopped) setPlayer(old => old.recordingId === status.recordingId && old.playing === status.playing && old.scheduled === status.scheduled && old.error === status.error ? old : status);
      } catch (error) {
        if (!stopped) console.error("Native player status:", error);
      } finally {
        if (!stopped) timer = setTimeout(refresh, resourceIdle ? 2000 : 500);
      }
    }
    refresh();
    return () => { stopped = true; clearTimeout(timer); };
  }, [polling, resourceIdle]);
  useEffect(() => {
    if (player.error) setNotice(player.error);
  }, [player.error]);
  useEffect(() => {
    if (!showVisuals || !drawer) return;
    const previous = document.activeElement;
    drawerRef.current?.focus();
    const handler = (e) => {
      if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", handler);
    return () => {
      window.removeEventListener("keydown", handler);
      previous?.focus?.();
    };
  }, [drawer, showVisuals]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  // Discover the bundled and imported recordings whenever the app starts.
  async function refreshLibrary() {
    setLibraryLoading(true);
    setLibraryError("");
    try {
      const items = await invoke("list_recordings");
      setRecordings(items);
    } catch (error) {
      setLibraryError(String(error));
    } finally {
      setLibraryLoading(false);
    }
  }
  useEffect(() => {
    refreshLibrary();
    // Prevent dropping a file outside the boxes from navigating away from the app.
    const preventDrop = (event) => event.preventDefault();
    window.addEventListener("dragover", preventDrop);
    window.addEventListener("drop", preventDrop);
    return () => {
      window.removeEventListener("dragover", preventDrop);
      window.removeEventListener("drop", preventDrop);
    };
  }, []);
  // Send saved NORMAL settings, never developer overrides, to the background scheduler.
  // Wait for the persisted volume to load before the one-time startup sound.
  useEffect(() => {
    if (!volumeReady) return;
    const preferences = {
      location: Object.fromEntries(["city", "country", "latitude", "longitude", "timezone"].map(
        (key) => [key, String(savedSettings[key] ?? "")]
      )),
      calculation: {
        method: savedSettings.method,
        madhab: savedSettings.madhab,
        highLatitude: savedSettings.highLatitude,
        fajrAngle: Number(savedSettings.fajrAngle),
        ishaAngle: Number(savedSettings.ishaAngle),
        offsets: Object.fromEntries(Object.entries(savedSettings.offsets).map(([k,v])=>[k, Math.trunc(Number(v) || 0)])),
      },
      modes: savedSettings.modes,
      reciters: savedSettings.reciters,
      defaultRecording: savedSettings.defaultRecording,
      defaultFajrRecording: savedSettings.defaultFajrRecording,
      dua: savedSettings.dua,
      bismillah: savedSettings.bismillah,
      notificationsEnabled: savedSettings.notificationsEnabled,
    };
    alertSyncOk.current = false;
    alertQueue.current = alertQueue.current.then(async () => {
      try { await invoke("set_alert_preferences", { preferences }); alertSyncOk.current = true; }
      catch (error) { alertSyncOk.current = false; setNotice(`Could not update prayer alerts: ${error}`); }
    });
  }, [savedSettings.city, savedSettings.country, savedSettings.latitude,
      savedSettings.longitude, savedSettings.timezone, savedSettings.modes,
      savedSettings.reciters, savedSettings.defaultRecording, savedSettings.defaultFajrRecording,
      savedSettings.dua, savedSettings.bismillah, savedSettings.notificationsEnabled,
      savedSettings.method, savedSettings.madhab, savedSettings.highLatitude,
      savedSettings.fajrAngle, savedSettings.ishaAngle, savedSettings.offsets, volumeReady]);

  // Keep exactly one close listener. A render or setting change must not
  // unsubscribe it while the native close request is in flight.
  const closeState = useRef({ volumeReady, importing, savedSettings });
  useLayoutEffect(() => { closeState.current = { volumeReady, importing, savedSettings }; }, [volumeReady, importing, savedSettings]);
  useEffect(() => {
    let disposed = false, off, busy = false;
    listen("athan-close-ui", async ({ payload: ticket }) => {
      if (disposed || busy) return;
      busy = true;
      try {
        const captured = closeState.current;
        if (!captured.volumeReady || captured.importing || importLock.current) return;
        localStorage.setItem("athan-ui-settings-v1", JSON.stringify(captured.savedSettings));
        const alerts = alertQueue.current, volume = volumeQueue.current;
        await Promise.all([alerts, volume]);
        // Allow already-scheduled React effects to publish their write queues.
        await new Promise(resolve => setTimeout(resolve, 0));
        if (!disposed && closeState.current === captured &&
            alerts === alertQueue.current && volume === volumeQueue.current &&
            alertSyncOk.current && volumeSyncOk.current && !importLock.current) {
          await invoke("main_ui_close_ready", { ticket });
        }
        // If anything changed, Rust retries this ticket while still hidden.
        // Never acknowledge a failed write or force-discard a pending import.
      } catch (e) { console.error("Window close preparation:", e); }
      finally { busy = false; }
    }).then(unlisten => { if (disposed) unlisten(); else off = unlisten; }).catch(console.error);
    return () => { disposed = true; off?.(); };
  }, []);

  // Rust computes all dated times. The UI never computes its own schedule.
  const [snapshot, setSnapshot] = useState(null);
  const [scheduleError, setScheduleError] = useState("");
  const scheduleKey = JSON.stringify([
    savedSettings.latitude, savedSettings.longitude, savedSettings.timezone,
    savedSettings.method, savedSettings.madhab, savedSettings.highLatitude,
    savedSettings.fajrAngle, savedSettings.ishaAngle, savedSettings.offsets,
    dev.context?.revision ?? null,
  ]);
  // The schedule is dated and stable between preference/date changes. The
  // frontend clock continues ticking once per second; no need to copy the
  // same native events every second. Dev keeps its original fast refresh.
  const dateKeyFormatter = useMemo(() => {
    const options = {year:"numeric", month:"2-digit", day:"2-digit"};
    try { return new Intl.DateTimeFormat("en-CA", {...options, timeZone:settings.timezone}); }
    catch { return new Intl.DateTimeFormat("en-CA", options); }
  }, [settings.timezone]);
  const scheduleDate = dateKeyFormatter.format(now);
  const simulated = !!dev.context;
  useEffect(() => {
    if (!volumeReady || !polling) return;
    let alive = true, timer;
    // Retain the last snapshot in memory, but wait for a fresh one before
    // mounting a restored dashboard.
    setScheduleError("");
    async function refresh() {
      try {
        await alertQueue.current;
        if (!alive) return;
        const data = await invoke("get_prayer_schedule");
        if (alive) { setSnapshot(data); setScheduleError(""); if (active) setRenderEpoch(epoch); }
      } catch (error) {
        if (alive) { setSnapshot(null); setScheduleError(String(error)); if (active) setRenderEpoch(epoch); }
      } finally {
        if (alive) timer = setTimeout(refresh, simulated ? 1000 : 30000);
      }
    }
    refresh();
    return () => { alive = false; clearTimeout(timer); };
  }, [scheduleKey, scheduleDate, simulated, volumeReady, polling, active, epoch]);
  // Initialize the audio library, saved volume and native timetable once,
  // even though the window starts hidden. A failed timetable lookup still
  // permits the interface to open and display its existing error message.
  useEffect(() => {
    if (!prepared && volumeReady && !libraryLoading && (snapshot || scheduleError)) {
      setPrepared(true);
    }
  }, [prepared, volumeReady, libraryLoading, snapshot, scheduleError]);
  useEffect(() => { if (prepared) showPrepared(); }, [prepared, showPrepared]);
  const events = snapshot?.events ?? [];
  const scheduleToday = DISPLAY_TIMES.map(p => {
    const e = events.find(e => e.localDate === snapshot?.date && e.name === p.name);
    return { ...p, time: e?.time ?? "—", estimated: !!e?.estimated, timestampMs: e?.timestampMs };
  });
  const obligatory = events.filter(e => PRAYERS.some(p=>p.name === e.name));
  const instant = now.getTime();
  const nextEvent = obligatory.find(e=>e.timestampMs>instant);
  const currentEvent = [...obligatory].reverse().find(e=>e.timestampMs<=instant);
  const view = e => e ? { ...PRAYERS.find(p=>p.name===e.name), ...e } : {id:"",name:"Prayer times",time:"—"};
  const next = view(nextEvent), current = view(currentEvent);
  const remaining = nextEvent ? Math.max(0, Math.ceil((nextEvent.timestampMs-instant)/1000)) : 0;
  const elapsed = currentEvent ? Math.max(0,(instant-currentEvent.timestampMs)/1000) : 0;
  const progress = elapsed+remaining > 0 ? Math.max(0,Math.min(100,100*elapsed/(elapsed+remaining))) : 0;
  const hoursLeft = Math.floor(remaining/3600), minutesLeft = Math.floor(remaining%3600/60);
  const remainingLabel = remaining < 60 ? "a few seconds" : [
    hoursLeft ? `${hoursLeft} hour${hoursLeft===1?"":"s"}` : "",
    minutesLeft ? `${minutesLeft} minute${minutesLeft===1?"":"s"}` : "",
  ].filter(Boolean).join(" and ");
  const estimatedToday = scheduleToday.some(p=>p.estimated);
  // Reuse expensive Intl formatters and compute the Hijri day once per
  // local date instead of allocating calendar objects on every clock tick.
  const formatters = useMemo(() => {
    const make = options => {
      try { return new Intl.DateTimeFormat("en-CA", { ...options, timeZone: settings.timezone }); }
      catch { return new Intl.DateTimeFormat("en-CA", options); }
    };
    return {
      clock: make({hour:"numeric", minute:"2-digit", hour12: !settings.hour24}),
      date: make({weekday:"long", month:"short", day:"numeric", year:"numeric"}),
    };
  }, [settings.timezone, settings.hour24]);
  const hijriDate = useMemo(() => {
    try { return hijriAt(now, settings.timezone, settings.hijriMethod, settings.hijriOffset); }
    catch { return null; }
    // Hijri date changes at the local date boundary, not on ordinary ticks.
  }, [scheduleDate, settings.timezone, settings.hijriMethod, settings.hijriOffset]);
  const calendarToday = useMemo(() => {
    const parts = dateKeyFormatter.formatToParts(now);
    const part = key => Number(parts.find(p => p.type === key)?.value);
    return new Date(part("year"), part("month") - 1, part("day"));
  }, [dateKeyFormatter, scheduleDate]);
  const bearing = qiblahBearing(settings.latitude, settings.longitude);
  const categoryFor = (prayerId) => prayerId === "fajr" ? "fajr" : "otherprayers";
  const categoryRecordings = (category) => recordings.filter((r) => r.category === category);
  const recordingOptions = (category, placeholder = "No recording selected") => [
    { value: "none", label: placeholder },
    ...categoryRecordings(category).map((r) => ({
      value: r.id,
      label: r.name + (r.source === "custom" ? " (Imported)" : ""),
    })),
  ];
  const validSelection = (category, id) =>
    categoryRecordings(category).some((r) => r.id === id) ? id : "none";
  const currentCategory = categoryFor(current.id);
  const currentDefault = currentCategory === "fajr"
    ? settings.defaultFajrRecording : settings.defaultRecording;
  const currentRecording =
    categoryRecordings(currentCategory).find((r) => r.id === settings.reciters[current.id]) ||
    categoryRecordings(currentCategory).find((r) => r.id === currentDefault);
  function navigate(id) {
    if (id !== page) {
      setFinishedEpoch(epoch);
      setPageMotion(true);
      setPage(id);
    }
    setDrawer(false);
    document.querySelector(".main-content")?.scrollTo(0, 0);
  }
  // Send file bytes to Rust; Rust writes them to the correct sounds subfolder.
  async function importRecordings(category, files) {
    if (!files.length || importLock.current) return;
    importLock.current = true;
    setImporting(true);
    const failed = [];
    let added = 0;
    try {
      for (const file of files) {
        try {
          if (file.size === 0 || file.size > MAX_AUDIO_BYTES) {
            throw new Error("Choose a non-empty audio file up to 50 MB.");
          }
          await invoke("import_athan", new Uint8Array(await file.arrayBuffer()), {
            headers: {
              "x-athan-category": category,
              "x-athan-filename": encodeFileName(file.name),
            },
          });
          added += 1;
        } catch (error) {
          failed.push(`${file.name}: ${String(error)}`);
        }
      }
      await refreshLibrary();
      setNotice([
        added ? `${added} recording${added === 1 ? "" : "s"} saved to ${category}.` : "",
        ...failed,
      ].filter(Boolean).join(" "));
    } finally {
      importLock.current = false;
      setImporting(false);
    }
  }

  // The native player is shared by previews and background prayer alerts.
  async function playerCommand(command, args = {}) {
    try {
      await invoke(command, args);
    } catch (error) {
      setNotice(`Audio error: ${error}`);
    }
  }
  function previewRecording(recording) {
    if (!recording) {
      setNotice("Select an Athan recording first.");
      navigate("recitations");
      return;
    }
    playerCommand("preview_recording", { id: recording.id });
  }
  function playButton() {
    if (!player.recordingId && !currentRecording) {
      setNotice("Select an Athan recording first.");
      navigate("recitations");
      return;
    }
    playerCommand("toggle_playback", { id: currentRecording?.id ?? null });
  }
  const stopButton = () => playerCommand("stop_playback");
  const activeNav = NAV.find((n) => n.id === page);
  const mode = (p) => (
    <ModeControl
      name={p.name}
      value={settings.modes[p.id]}
      onChange={(v) => updateMap("modes", p.id, v)}
    />
  );
  // Returning null destroys the entire visual subtree (including calendar,
  // SVG artwork and CSS animations). Preferences and backend IPC stay alive.
  if (!showVisuals) return null;
  return (
    <div className={`athan-app${enteringHome ? " setup-home-entering" : ""}${resourceIdle ? " athan-resource-idle" : ""}`}>
      <aside className="desktop-sidebar">
        <button className="desktop-brand" onClick={() => navigate("home")}>
          <img src={appIcon} alt="" />
          <span>
            Athan
            <i />
          </span>
        </button>
        <nav aria-label="Main navigation">
          {[
            { id: "home", title: "Home", icon: "home" },
            { id: "recitations", title: "Athans", icon: "volume" },
            { id: "calendar", title: "Calendar", icon: "calendar" },
            { id: "notifications", title: "Notifications", icon: "bell" },
            { id: "settings", title: "Settings", icon: "settings" },
            ...(dev.available ? [{ id: "dev", title: "Dev", icon: "sliders" }] : []),
          ].map((n) => (
            <button
              key={n.id}
              title={n.title}
              aria-label={n.title}
              className={`desktop-nav ${page === n.id || (n.id === "settings" && (drawer || !["home", "recitations", "calendar", "notifications"].includes(page))) ? "desktop-nav-active" : ""}${n.id === "settings" && dev.context ? " athan-dev-active" : ""}`}
              onClick={() =>
                n.id === "dev" ? dev.open().catch((error) => setNotice(`Could not open Dev: ${error}`)) : n.id === "settings" ? setDrawer((v) => !v) : navigate(n.id)
              }
            >
              <Icon name={n.icon} size={23} />
              <span>{n.title}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-art">
          <Lattice className="sidebar-lattice" />
          <Mosque className="sidebar-mosque" />
        </div>
      </aside>
      <main
        className={`main-content ${page === "home" ? "home-content" : ""}${page === "calendar" ? " calendar-content" : ""}${pageMotion && !enteringHome ? " athan-page-entering" : ""}`}
        key={page}
      >
        {page === "home" ? (
          <div className="desktop-dashboard">
            <div className="dashboard-left">
              <section
                className="reference-hero ornament-panel"
                aria-label="Current prayer"
              >
                <Lattice className="corner-pattern corner-tl" />
                <Lattice className="corner-pattern corner-tr" />
                <Lattice className="corner-pattern corner-bl" />
                <Lattice className="corner-pattern corner-br" />
                <svg
                  className="hero-arch"
                  viewBox="0 0 500 220"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <defs>
                    <linearGradient id="arch-gold" x1="0" x2="0" y1="0" y2="1">
                      <stop stopColor="#e6bd63" />
                      <stop offset="1" stopColor="#6b5830" stopOpacity=".18" />
                    </linearGradient>
                  </defs>
                  <path
                    d="M0 215Q12 151 54 145Q58 112 115 100Q119 68 166 53Q225 32 250 4Q275 32 334 53Q381 68 385 100Q442 112 446 145Q488 151 500 215"
                    fill="none"
                    stroke="url(#arch-gold)"
                    strokeWidth="2"
                  />
                </svg>
                <div className="reference-hero-inner">
                  <svg
                    className="hero-mosque"
                    viewBox="0 0 60 65"
                    aria-hidden="true"
                  >
                    <path
                      fill="currentColor"
                      d="M29 19V12h2v7c4 8 22 10 22 27H7c0-17 18-19 22-27ZM7 47h46v5h-5v8h-5v-8h-7v8h-5v-8h-7v8h-5v-8h-7v8H7Z M34 1a7 7 0 1 0 5 10A6 6 0 0 1 34 1Z"
                    />
                  </svg>
                  <h1>{current.name}</h1>
                  <div className="reference-prayer-time">
                    {formatTime(current.time, settings.hour24)}
                  </div>
                  <div className="prayer-progress">
                    <div className="progress-labels">
                      <span>{formatTime(current.time, settings.hour24)}</span>
                      <span>{formatTime(next.time, settings.hour24)}</span>
                    </div>
                    <div
                      className="progress-track"
                      role="progressbar"
                      aria-label="Time elapsed between prayers"
                      aria-valuenow={Math.round(progress)}
                      aria-valuemin={0}
                      aria-valuemax={100}
                    >
                      <span style={{ width: `${progress}%` }} />
                    </div>
                  </div>
                  <div className="ornament-divider">
                    <span />
                    <Rosette />
                    <span />
                  </div>
                  <p className="next-message">
                    {scheduleError ? "Prayer times unavailable. Check location and calculation settings." : nextEvent ? `Next is ${next.name} after ${remainingLabel}.` : "Calculating prayer times…"}
                    {estimatedToday && <small style={{display:"block",opacity:.8}}>~ Estimated high-latitude times</small>}
                  </p>
                </div>
              </section>
              <section
                className="reference-player ornament-panel"
                aria-label="Athan player"
              >
                <button
                  className="round-button play-gold"
                  onClick={playButton}
                  aria-label={playing ? "Pause Athan" : "Play Athan"}
                >
                  <Icon name={playing ? "pause" : "play"} size={20} />
                </button>
                <button
                  className="round-button"
                  onClick={stopButton}
                  aria-label="Stop Athan"
                >
                  <Icon name="stop" size={20} />
                </button>
                <button
                  className="round-button"
                  disabled={!volumeReady}
                  onClick={() => changeVolume(settings.volume ? 0 : 50)}
                  aria-label={settings.volume ? "Mute audio" : "Unmute audio"}
                >
                  <Icon name={settings.volume ? "volume" : "mute"} size={20} />
                </button>
                <input
                  className="gold-range"
                  type="range"
                  min="0"
                  max="100"
                  value={settings.volume}
                  aria-label="Athan volume"
                  style={{ "--range-fill": `${settings.volume}%` }}
                  disabled={!volumeReady}
                  onChange={(e) => changeVolume(Number(e.target.value))}
                />
                <span className="volume-value">{settings.volume}%</span>
              </section>
              <section className="reference-location ornament-panel">
                <Lattice className="corner-pattern corner-bl" />
                <Lattice className="corner-pattern corner-br" />
                <div className="location-line">
                  <button
                    onClick={() => navigate("location")}
                    title="Change location"
                  >
                    <Icon name="pin" size={20} />
                    <span>
                      {settings.city || "Choose location"}
                      {(() => {
                        const suffix = dev.context ? settings.country : (settings.regionShort || settings.province || settings.country);
                        return suffix ? `, ${suffix}` : "";
                      })()}
                    </span>
                  </button>
                  <span className="vertical-rule" />
                  <span>
                    <Icon name="clock" size={20} />
                    {formatters.clock.format(now)}
                  </span>
                </div>
                <div className="date-line">
                  <Icon name="calendar" size={18} />
                  {formatters.date.format(now)}
                </div>
                <div className="date-line" title={hijriDate ? `${hijriSourceLabel(hijriDate.source)} — estimated; adjust in Location & time settings` : "Hijri date unavailable"}>
                  <Icon name="moon" size={18} />
                  {hijriDate ? formatHijri(hijriDate) : "Hijri date unavailable"}
                </div>
              </section>
            </div>
            <section
              className="reference-schedule ornament-panel"
              aria-label="Prayer schedule"
            >
              {scheduleToday.map((p) => (
                <div
                  className={`reference-row ${p.id === current.id ? "current-row" : ""}`}
                  key={p.id}
                >
                  <span className="reference-name">{p.name}</span>
                  {mode(p)}
                  <time className="reference-time" title={p.estimated ? "Estimated high-latitude time" : p.time === "—" ? "Time unavailable" : undefined}>
                    {p.estimated ? "~" : ""}{formatTime(p.time, settings.hour24)}
                  </time>
                </div>
              ))}
            </section>
            <section
              className="reference-settings ornament-panel"
              aria-label="Quick settings"
            >
              <label className="quick-field quick-athan">
                <span>
                  Athan
                </span>
                <Select
                  label="Default Athan recording"
                  value={validSelection(currentCategory, currentDefault)}
                  onChange={(v) => update(
                    currentCategory === "fajr" ? "defaultFajrRecording" : "defaultRecording", v,
                  )}
                  options={recordingOptions(currentCategory, "Select Athan")}
                />
              </label>
              <label className="quick-field quick-juristic">
                <span>
                  Juristic
                </span>
                <Select
                  label="Juristic method"
                  value={settings.madhab}
                  onChange={(v) => update("madhab", v)}
                  options={["Standard", "Hanafi"]}
                />
              </label>
              <label className="quick-field quick-calculation">
                <span>
                  Calculation
                </span>
                <Select
                  label="Calculation method"
                  value={settings.method}
                  onChange={(v) => {
                    update("method", v);
                    if (v === "Custom") navigate("calculation");
                  }}
                  options={METHODS.map((m) => ({
                    value: m,
                    label: m === METHODS[0] ? "ISNA" : m,
                  }))}
                />
              </label>
            </section>
          </div>
        ) : (
          <>
            <button className="back-link" onClick={() => navigate("home")}>
              <Icon name="arrow" size={17} /> Back to overview
            </button>
            <div className="page-heading settings-heading">
              <div>
                <div className="eyebrow">SETTINGS</div>
                <h1>{activeNav.title}</h1>
                <p>{activeNav.desc}</p>
              </div>
            </div>
            {page === "calendar" && <MonthlyCalendar key={`${dev.context?.revision ?? 0}`} memory={calendarMemory} memoryKey={dev.context?.revision ?? 0} settings={settings} scheduleKey={scheduleKey} volumeReady={volumeReady} alertQueue={alertQueue} formatTime={formatTime} simulated={!!dev.context} today={calendarToday} />}
            {page === "location" && (
              <section className="panel settings-panel">
                <h2>Your location</h2>
                {dev.context && <p className="muted">Dev Mode is active. These fields edit your normal saved location; the simulated location is controlled in the Dev window.</p>}
                <p className="muted">
                  Use your computer’s location or choose a city anywhere in the world.
                  The saved coordinates determine the Qiblah direction and prayer times.
                </p>
                <LocationPicker value={savedSettings} onApply={location => {
                  setSettings(old => ({ ...old, ...location }));
                  setNotice("Location saved.");
                }} />
                <SettingRow title="Daylight saving time" description="Automatically follows the selected IANA time zone, including historical and fractional offsets.">
                  <span className="gold-text">Automatic</span>
                </SettingRow>
                <SettingRow
                  title="24-hour clock"
                  description="Show times such as 17:04 instead of 5:04 PM."
                >
                  <Toggle
                    label="24-hour clock"
                    checked={settings.hour24}
                    onChange={(v) => update("hour24", v)}
                  />
                </SettingRow>
                <h2>Hijri calendar</h2>
                <SettingRow title="Calendar method" description="Original Athan uses its published Makkah dates for 1435–1450 AH, then Umm al-Qura outside that range.">
                  <Select label="Hijri calendar method" value={savedSettings.hijriMethod} options={HIJRI_METHODS} onChange={v => update("hijriMethod", v)} />
                </SettingRow>
                <SettingRow title="Adjust Hijri date" description="Match your local moon-sighting announcement. Only changes the Hijri date.">
                  <Select label="Hijri date adjustment" value={String(savedSettings.hijriOffset)} onChange={v => update("hijriOffset", normalizeHijriOffset(v))} options={[-2,-1,0,1,2].map(n => ({ value: String(n), label: n === 0 ? "No adjustment" : `${n > 0 ? "+" : ""}${n} day${Math.abs(n) === 1 ? "" : "s"}` }))} />
                </SettingRow>
                <p className="muted">{hijriDate ? `${formatHijri(hijriDate)} · ${hijriSourceLabel(hijriDate.source)}` : "Hijri date unavailable"}. Calculated dates may differ from local moon sightings.</p>
              </section>
            )}
            {page === "calculation" && (
              <>
                <section className="panel settings-panel">
                  <h2>Calculation authority</h2>
                  <p className="muted">
                    Choose the convention used to determine Fajr and Isha. High-latitude estimates are marked with ~. If sunrise or sunset does not occur, the fallback uses a reference latitude of 48.5°. If Isha and Fajr coincide, the one-seventh rule separates them.
                  </p>
                  <Field label="Method">
                    <Select
                      label="Calculation method"
                      value={settings.method}
                      onChange={(v) => update("method", v)}
                      options={METHODS}
                    />
                  </Field>
                  {settings.method === "Custom" && (
                    <div className="fields-grid">
                      <Field label="Fajr angle (degrees)">
                        <input
                          type="number"
                          min="0"
                          max="30"
                          step="0.1"
                          value={settings.fajrAngle}
                          onChange={(e) => update("fajrAngle", e.target.value)}
                        />
                      </Field>
                      <Field label="Isha angle (degrees)">
                        <input
                          type="number"
                          min="0"
                          max="30"
                          step="0.1"
                          value={settings.ishaAngle}
                          onChange={(e) => update("ishaAngle", e.target.value)}
                        />
                      </Field>
                    </div>
                  )}
                  <Field label="High latitude adjustment">
                    <Select
                      label="High latitude adjustment"
                      value={settings.highLatitude}
                      onChange={(v) => update("highLatitude", v)}
                      options={[
                        "Middle of the night",
                        "One seventh of the night",
                        "Twilight angle",
                      ]}
                    />
                  </Field>
                </section>
                <section className="panel settings-panel">
                  <h2>Manual adjustments</h2>
                  <p className="muted">
                    Offsets in minutes, applied to calculated prayer times. Use your local mosque timetable to check adjustments.
                  </p>
                  {DISPLAY_TIMES.map((p) => (
                    <SettingRow key={p.id} title={p.name}>
                      <input
                        aria-label={`${p.name} offset in minutes`}
                        className="small-input"
                        type="number"
                        min="-60"
                        max="60"
                        value={settings.offsets[p.id]}
                        onChange={(e) =>
                          updateMap("offsets", p.id, e.target.value)
                        }
                      />
                    </SettingRow>
                  ))}
                </section>
              </>
            )}
            {page === "juristic" && (
              <section className="panel settings-panel">
                <h2>Asr calculation</h2>
                <p className="muted">
                  Select the shadow-length convention for Asr.
                </p>
                {[
                  {
                    name: "Standard",
                    desc: "Additional shadow length equals the object's height.",
                  },
                  {
                    name: "Hanafi",
                    desc: "Additional shadow length equals twice the object's height.",
                  },
                ].map((m) => (
                  <button
                    key={m.name}
                    className={`option-card ${settings.madhab === m.name ? "active-option" : ""}`}
                    onClick={() => update("madhab", m.name)}
                    aria-pressed={settings.madhab === m.name}
                  >
                    <div>
                      <strong>{m.name}</strong>
                      <p>{m.desc}</p>
                    </div>
                    <span className="radio-indicator">
                      {settings.madhab === m.name && (
                        <Icon name="check" size={15} />
                      )}
                    </span>
                  </button>
                ))}
              </section>
            )}
            {page === "recitations" && (
              <>
                <section className="panel settings-panel">
                  <h2>Import Athans</h2>
                  <div className="athan-drop-grid">
                    <AthanDropBox title="Fajr Athans" category="fajr"
                      onImport={importRecordings} busy={importing} />
                    <AthanDropBox title="Other Athans" category="otherprayers"
                      onImport={importRecordings} busy={importing} />
                  </div>
                  <p className="muted">Files are copied to the audio library and remain available after restarting. Originals are not moved.</p>
                  {libraryError && <p className="audio-library-error" role="alert">{libraryError}</p>}
                  <button className="secondary-button" onClick={refreshLibrary}
                    disabled={libraryLoading || importing}>
                    {libraryLoading ? "Loading recordings…" : "Refresh library"}
                  </button>
                </section>
                <section className="panel settings-panel">
                  <h2>Default Athans</h2>
                  <Field label="Fajr Athan">
                    <Select label="Default Fajr Athan"
                      value={validSelection("fajr", settings.defaultFajrRecording)}
                      onChange={(v) => update("defaultFajrRecording", v)}
                      options={recordingOptions("fajr")} />
                  </Field>
                  <Field label="Other Athans">
                    <Select label="Default regular Athan"
                      value={validSelection("otherprayers", settings.defaultRecording)}
                      onChange={(v) => update("defaultRecording", v)}
                      options={recordingOptions("otherprayers")} />
                  </Field>
                </section>
                <section className="panel settings-panel">
                  <h2>Dua &amp; Bismillah</h2>
                  <SettingRow title="Bismillah on startup"
                    description="Play Bismillah once when Athan starts, not when reopening its window.">
                    <Toggle label="Bismillah on startup" checked={settings.bismillah}
                      onChange={(v) => update("bismillah", v)} />
                  </SettingRow>
                  <SettingRow title="Dua after Athan"
                    description="Play the dua after a scheduled Athan finishes. Excludes Sunrise, Qiyaam and notification-only or silent alerts.">
                    <Toggle label="Dua after Athan" checked={settings.dua}
                      onChange={(v) => update("dua", v)} />
                  </SettingRow>
                </section>
                {[["fajr", "Fajr recordings"], ["otherprayers", "Other prayer recordings"]].map(([category, title]) => (
                  <section className="panel settings-panel" key={category}>
                    <h2>{title} ({categoryRecordings(category).length})</h2>
                    {categoryRecordings(category).length === 0 ? (
                      <p className="muted">{libraryLoading ? "Loading…" : "No recordings in this folder."}</p>
                    ) : categoryRecordings(category).map((r) => (
                      <SettingRow key={r.id} title={r.name}
                        description={r.source === "custom" ? "Imported recording" : r.filename}>
                        <button className="icon-button" aria-label={`Preview ${r.name}`}
                          onClick={() => previewRecording(r)}>
                          <Icon name={playing && player.recordingId === r.id ? "pause" : "play"} />
                        </button>
                      </SettingRow>
                    ))}
                  </section>
                ))}
                <section className="panel settings-panel">
                  <h2>Recitation per prayer</h2>
                  <p className="muted">Override the default recording for each of the five prayers.</p>
                  {PRAYERS.map((p) => (
                    <SettingRow key={p.id} title={p.name}>
                      <Select label={`${p.name} recitation`}
                        value={validSelection(categoryFor(p.id), settings.reciters[p.id])}
                        onChange={(v) => updateMap("reciters", p.id, v)}
                        options={recordingOptions(categoryFor(p.id), "Use default")} />
                    </SettingRow>
                  ))}
                </section>
              </>
            )}
            {page === "notifications" && (
              <section className="panel settings-panel">
                <h2>Prayer alerts</h2>
                <SettingRow title="Windows notifications" description="Allow Windows prayer notifications. Audio remains independent.">
                  <Toggle label="Windows notifications" checked={settings.notificationsEnabled} onChange={v=>update("notificationsEnabled",v)}/>
                </SettingRow>
                <p className="muted">
                  Choose audio and notification, notification only, or silent for all seven events. Sunrise and Qiyaam are reminders, not additional obligatory prayers. For Sunrise and Qiyaam, speaker mode plays the built-in triple beep. Notification-only uses the Windows notification sound.
                </p>
                {DISPLAY_TIMES.map((p) => (
                  <SettingRow
                    key={p.id}
                    title={p.name}
                    description={
                      {
                        athan: ["sunrise", "qiyam"].includes(p.id) ? "Play triple beep and notify" : "Play recording and notify",
                        notification: "Notification only",
                        silent: "Silent",
                      }[settings.modes[p.id]]
                    }
                  >
                    {mode(p)}
                  </SettingRow>
                ))}
              </section>
            )}
            {page === "audio" && (
              <section className="panel settings-panel">
                <h2>Playback</h2>
                <SettingRow
                  title="Athan volume"
                  description="Saved by Rust and restored on the next launch. Applies to all playback."
                >
                  <span className="gold-text">{settings.volume}%</span>
                </SettingRow>
                <input
                  aria-label="Athan volume"
                  className="volume-range"
                  type="range"
                  min="0"
                  max="100"
                  value={settings.volume}
                  disabled={!volumeReady}
                  onChange={(e) => changeVolume(Number(e.target.value))}
                />
                <p className="muted" role="status">
                  {volumeSaveState === "loading" ? "Loading saved volume…" :
                    volumeSaveState === "saving" ? "Saving volume…" :
                    volumeSaveState === "error" ? "Volume is not saved to disk. Try changing it again." :
                    "Volume saved to disk."}
                </p>
                <button
                  className="secondary-button"
                  onClick={() => navigate("recitations")}
                >
                  Manage recordings <Icon name="chevron" size={16} />
                </button>
              </section>
            )}
            {page === "qiblah" && (
              <section className="panel settings-panel qiblah-detail">
                <h2>Direction to the Kaaba</h2>
                <Compass bearing={bearing} large />
                <div className="bearing-number">
                  {bearing == null ? "Unavailable" : `${bearing.toFixed(1)}°`}
                </div>
                <p className="muted">
                  Clockwise from true north ·{" "}
                  {settings.city || "Saved location"}
                </p>
                <button
                  className="secondary-button"
                  onClick={() => navigate("location")}
                >
                  <Icon name="pin" size={17} /> Edit location
                </button>
              </section>
            )}
            {page === "desktop" && (
              <section className="panel settings-panel">
                <h2>Windows integration</h2>
                <SettingRow
                  title="Keep running in system tray"
                  description="Closing the window hides Athan. Right-click its system tray icon and select Exit to quit."
                >
                  <span className="gold-text">Always on</span>
                </SettingRow>
                {[
                  {
                    key: "autoStart",
                    title: "Launch on startup",
                    desc: "Start Athan when you sign in to Windows.",
                  },
                  {
                    key: "miniWindow",
                    title: "Show next-prayer mini window",
                    desc: "Preference only; the mini window is not implemented yet.",
                  },
                ].map((s) => (
                  <SettingRow key={s.key} title={s.title} description={s.desc}>
                    <Toggle
                      label={s.title}
                      checked={settings[s.key]}
                      onChange={async (v) => {
                        if (s.key === "autoStart") {
                          try { await invoke("set_launch_on_startup", { enabled: v }); }
                          catch (e) { setNotice(`Could not change startup: ${e}`); return; }
                        }
                        update(s.key, v);
                      }}
                    />
                  </SettingRow>
                ))}
              </section>
            )}
            <div className="saved-line">
              <Icon name="check" size={16} /> Preferences saved{" "}
            </div>
          </>
        )}
      </main>
      {drawer && (
        <div className="drawer-scrim" onClick={() => setDrawer(false)} />
      )}
      <aside
        ref={drawerRef}
        tabIndex={-1}
        aria-label="Settings navigation"
        aria-hidden={!drawer}
        inert={!drawer ? true : undefined}
        className={`drawer ${drawer ? "drawer-open" : ""}`}
      >
        <div className="drawer-top">
          <div>
            <div className="eyebrow">PREFERENCES</div>
            <h2>Settings</h2>
          </div>
          <button
            className="icon-button"
            aria-label="Close settings"
            onClick={() => setDrawer(false)}
          >
            <Icon name="close" />
          </button>
        </div>
        <nav>
          {NAV.map((n, i) => (
            <div key={n.id}>
              {i === 1 && <div className="nav-section">PRAYER & LOCATION</div>}
              {i === 4 && <div className="nav-section">AUDIO & ALERTS</div>}
              {i === 7 && <div className="nav-section">MORE</div>}
              <button
                className={`nav-item ${page === n.id ? "nav-active" : ""}`}
                onClick={() => navigate(n.id)}
              >
                <Icon name={n.icon} size={20} />
                <span>{n.title}</span>
                <Icon name="chevron" size={15} />
              </button>
            </div>
          ))}
        </nav>
        <div className="drawer-footer">
          <span className="status-dot" /> Athan desktop{" "}
          <span>v0.1 · UI prototype</span>
        </div>
      </aside>
      {notice && (
        <div className="toast" role="status">
          <Icon name="info" size={18} />
          {notice}
          <button
            className="small-icon"
            aria-label="Dismiss message"
            onClick={() => setNotice("")}
          >
            <Icon name="close" size={17} />
          </button>
        </div>
      )}
    </div>
  );
}
function SetupGate() {
  const activity = useWindowActivity();
  const [ready,setReady] = useState(null);
  const [error,setError] = useState("");
  useEffect(()=>{
    let active=true;
    invoke("setup_completed").then(done=>{if(active){if(!done)localStorage.removeItem("athan-ui-settings-v1");setReady(done);}}).catch(e=>{if(active)setError(String(e));});
    return ()=>{active=false;};
  },[]);
  useEffect(() => {
    if (ready === false || error || activity.error) activity.showPrepared();
  }, [ready, error, activity.error, activity.showPrepared]);
  if(activity.error || error)return <div className="setup-loading athan-ui-failure"><p>Could not load setup state: {activity.error || error}</p><button className="setup-secondary" onClick={()=>window.location.reload()}>Retry</button></div>;
  if(ready===null)return null;
  if(!ready)return <Onboarding defaults={DEFAULTS} methods={METHODS} icon={appIcon} onComplete={()=>setReady("fresh")}/>;
  return <MainApp activity={activity} />;
}
export default function App() {
  if (devExtension?.isDevWindow()) {
    const DevWindow = devExtension.DevWindow;
    return <DevWindow />;
  }
  return <SetupGate />;
}
