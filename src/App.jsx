import { useEffect, useRef, useState } from "react";
import "./App.css";
import appIcon from "./assets/athan-icon.png";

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
  { id: "fajr", name: "Fajr", time: "06:24", icon: "cloud", caption: "Dawn" },
  { id: "dhuhr", name: "Dhuhr", time: "12:21", icon: "sun", caption: "Midday" },
  { id: "asr", name: "Asr", time: "14:31", icon: "sun", caption: "Afternoon" },
  {
    id: "maghrib",
    name: "Maghrib",
    time: "16:48",
    icon: "sunset",
    caption: "Sunset",
  },
  { id: "isha", name: "Isha", time: "18:15", icon: "moon", caption: "Night" },
];
const DISPLAY_TIMES = [
  PRAYERS[0],
  { id: "sunrise", name: "Sunrise", time: "07:51" },
  ...PRAYERS.slice(1),
  { id: "qiyam", name: "Qiyaam", time: "01:53" },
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
    title: "Audio & dua",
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
  city: "Mississauga",
  country: "Canada",
  latitude: "43.5890",
  longitude: "-79.6441",
  timezone: "America/Toronto",
  automaticTime: true,
  method: METHODS[0],
  madhab: "Standard",
  highLatitude: "Middle of the night",
  fajrAngle: 15,
  ishaAngle: 15,
  offsets: Object.fromEntries(PRAYERS.map((p) => [p.id, 0])),
  modes: {
    fajr: "athan",
    sunrise: "silent",
    dhuhr: "notification",
    asr: "notification",
    maghrib: "athan",
    isha: "athan",
    qiyam: "notification",
  },
  reciters: Object.fromEntries(PRAYERS.map((p) => [p.id, "none"])),
  defaultRecording: "none",
  volume: 50,
  dua: true,
  duaRecording: "none",
  autoStart: false,
  tray: true,
  miniWindow: false,
  hour24: false,
};
function loadSettings() {
  try {
    const saved = JSON.parse(
      localStorage.getItem("athan-ui-settings-v1") || "{}",
    );
    return {
      ...DEFAULTS,
      ...saved,
      modes: { ...DEFAULTS.modes, ...saved.modes },
      reciters: { ...DEFAULTS.reciters, ...saved.reciters },
      offsets: { ...DEFAULTS.offsets, ...saved.offsets },
    };
  } catch {
    return DEFAULTS;
  }
}
function formatTime(time, hour24) {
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
// Sample schedule only. The backend will replace this with actual timestamps.
function previewClock(now, timezone) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);
    const part = (key) => Number(parts.find((p) => p.type === key)?.value || 0);
    return part("hour") * 3600 + part("minute") * 60 + part("second");
  } catch {
    return now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  }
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
    ["athan", "volume", "Play Athan"],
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
function CalendarPage() {
  const [month, setMonth] = useState(
    () => new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  );
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const today = new Date();
  return (
    <section className="panel settings-panel">
      <div className="calendar-heading">
        <button
          className="icon-button"
          aria-label="Previous month"
          onClick={() =>
            setMonth((m) => new Date(m.getFullYear(), m.getMonth() - 1, 1))
          }
        >
          ‹
        </button>
        <h2>
          {month.toLocaleDateString("en-CA", {
            month: "long",
            year: "numeric",
          })}
        </h2>
        <button
          className="icon-button"
          aria-label="Next month"
          onClick={() =>
            setMonth((m) => new Date(m.getFullYear(), m.getMonth() + 1, 1))
          }
        >
          ›
        </button>
      </div>
      <div className="calendar-grid">
        {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => (
          <span key={d} className="muted">
            {d}
          </span>
        ))}
        {Array.from({ length: month.getDay() }, (_, i) => (
          <span key={`blank-${i}`} />
        ))}
        {Array.from({ length: days }, (_, i) => (
          <span
            key={i}
            className={
              today.getFullYear() === month.getFullYear() &&
              today.getMonth() === month.getMonth() &&
              today.getDate() === i + 1
                ? "calendar-today"
                : ""
            }
          >
            {i + 1}
          </span>
        ))}
      </div>
    </section>
  );
}
function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [page, setPage] = useState("home");
  const [drawer, setDrawer] = useState(false);
  const [now, setNow] = useState(() => new Date());
  const [recordings, setRecordings] = useState([]);
  const [playing, setPlaying] = useState(false);
  const [audioName, setAudioName] = useState("");
  const [notice, setNotice] = useState("");
  const audio = useRef(null),
    fileInput = useRef(null),
    drawerRef = useRef(null),
    urls = useRef([]);
  const audioSource = useRef("");
  const update = (key, value) =>
    setSettings((prev) => ({ ...prev, [key]: value }));
  const updateMap = (key, id, value) =>
    setSettings((prev) => ({ ...prev, [key]: { ...prev[key], [id]: value } }));
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    try {
      localStorage.setItem("athan-ui-settings-v1", JSON.stringify(settings));
    } catch {
      /* Storage may be unavailable. */
    }
  }, [settings]);
  useEffect(() => {
    if (audio.current) audio.current.volume = settings.volume / 100;
  }, [settings.volume]);
  useEffect(() => {
    if (!drawer) return;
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
  }, [drawer]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timer);
  }, [notice]);
  useEffect(
    () => () => {
      urls.current.forEach(URL.revokeObjectURL);
    },
    [],
  );
  const secondsNow = previewClock(now, settings.timezone);
  const secondsFor = (p) => {
    const [h, m] = p.time.split(":").map(Number);
    return h * 3600 + m * 60;
  };
  const next = PRAYERS.find((p) => secondsFor(p) > secondsNow) || PRAYERS[0];
  const nextTomorrow = secondsFor(next) <= secondsNow;
  const remaining = secondsFor(next) - secondsNow + (nextTomorrow ? 86400 : 0);
  // Current and upcoming prayer are derived from the sample schedule, not real calculations.
  const current =
    [...PRAYERS].reverse().find((p) => secondsFor(p) <= secondsNow) ||
    PRAYERS[PRAYERS.length - 1];
  const elapsed = (secondsNow - secondsFor(current) + 86400) % 86400;
  const progress = Math.max(
    0,
    Math.min(100, (100 * elapsed) / (elapsed + remaining)),
  );
  const minutesLeft = Math.ceil(remaining / 60);
  const remainingLabel =
    [
      Math.floor(minutesLeft / 60)
        ? `${Math.floor(minutesLeft / 60)} hour${Math.floor(minutesLeft / 60) === 1 ? "" : "s"}`
        : "",
      minutesLeft % 60
        ? `${minutesLeft % 60} minute${minutesLeft % 60 === 1 ? "" : "s"}`
        : "",
    ]
      .filter(Boolean)
      .join(" and ") || "less than a minute";
  const formatDate = (options, locale = "en-CA") => {
    try {
      return new Intl.DateTimeFormat(locale, {
        timeZone: settings.timezone,
        ...options,
      }).format(now);
    } catch {
      return new Intl.DateTimeFormat(locale, options).format(now);
    }
  };
  const bearing = qiblahBearing(settings.latitude, settings.longitude);
  let dateLabel;
  try {
    dateLabel = new Intl.DateTimeFormat("en-CA", {
      timeZone: settings.timezone,
      weekday: "long",
      month: "long",
      day: "numeric",
    }).format(now);
  } catch {
    dateLabel = now.toDateString();
  }
  const recordingOptions = [
    { value: "none", label: "No recording selected" },
    ...recordings.map((r) => ({ value: r.id, label: r.name })),
  ];
  const currentRecording =
    recordings.find((r) => r.id === settings.reciters[current.id]) ||
    recordings.find((r) => r.id === settings.defaultRecording);
  function navigate(id) {
    setPage(id);
    setDrawer(false);
    document.querySelector(".main-content")?.scrollTo(0, 0);
  }
  function importRecordings(event) {
    const files = Array.from(event.target.files || []);
    const added = files.map((file, i) => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { id: `${Date.now()}-${i}`, name: file.name, url };
    });
    setRecordings((prev) => [...prev, ...added]);
    if (added.length)
      setNotice(
        `${added.length} recording${added.length === 1 ? "" : "s"} imported for this session.`,
      );
    event.target.value = "";
  }
  async function previewRecording(recording) {
    if (!recording) {
      setNotice("Import and select an Athan recording first.");
      navigate("recitations");
      return;
    }
    const el = audio.current;
    if (!el) return;
    if (audioSource.current === recording.id && !el.paused) {
      el.pause();
      return;
    }
    if (audioSource.current !== recording.id) {
      el.src = recording.url;
      audioSource.current = recording.id;
    }
    setAudioName(recording.name);
    try {
      await el.play();
    } catch {
      setNotice("This audio file could not be played.");
    }
  }
  const playButton = () => {
    if (playing) audio.current?.pause();
    else previewRecording(currentRecording);
  };
  const stopButton = () => {
    if (audio.current) {
      audio.current.pause();
      audio.current.currentTime = 0;
    }
  };
  const activeNav = NAV.find((n) => n.id === page);
  const mode = (p) => (
    <ModeControl
      name={p.name}
      value={settings.modes[p.id]}
      onChange={(v) => updateMap("modes", p.id, v)}
    />
  );
  return (
    <div className="athan-app">
      <audio
        ref={audio}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)}
      />
      <input
        ref={fileInput}
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.m4a"
        multiple
        hidden
        onChange={importRecordings}
      />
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
          ].map((n) => (
            <button
              key={n.id}
              className={`desktop-nav ${page === n.id || (n.id === "settings" && (drawer || !["home", "recitations", "calendar", "notifications"].includes(page))) ? "desktop-nav-active" : ""}`}
              onClick={() =>
                n.id === "settings" ? setDrawer((v) => !v) : navigate(n.id)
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
        className={`main-content ${page === "home" ? "home-content" : ""}`}
        key={page}
      >
        {page === "home" ? (
          <div className="desktop-dashboard">
            <div className="dashboard-left">
              <section
                className="reference-hero ornament-panel"
                aria-label="Current prayer preview"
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
                    Next is {next.name} after {remainingLabel}.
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
                  onClick={() => update("volume", settings.volume ? 0 : 50)}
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
                  onChange={(e) => update("volume", Number(e.target.value))}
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
                      {settings.city === "Mississauga" &&
                      settings.country === "Canada"
                        ? ", ON"
                        : settings.country
                          ? `, ${settings.country}`
                          : ""}
                    </span>
                  </button>
                  <span className="vertical-rule" />
                  <span>
                    <Icon name="clock" size={20} />
                    {formatDate({
                      hour: "numeric",
                      minute: "2-digit",
                      hour12: !settings.hour24,
                    })}
                  </span>
                </div>
                <div className="date-line">
                  <Icon name="calendar" size={18} />
                  {formatDate({
                    weekday: "long",
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </div>
                <div className="date-line">
                  <Icon name="moon" size={18} />
                  {formatDate(
                    { day: "numeric", month: "long", year: "numeric" },
                    "en-u-ca-islamic-civil",
                  )}
                </div>
              </section>
            </div>
            <section
              className="reference-schedule ornament-panel"
              aria-label="Prayer schedule preview"
            >
              {DISPLAY_TIMES.map((p) => (
                <div
                  className={`reference-row ${p.id === current.id ? "current-row" : ""}`}
                  key={p.id}
                >
                  <span className="reference-name">{p.name}</span>
                  {mode(p)}
                  <time className="reference-time">
                    {formatTime(p.time, settings.hour24)}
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
                  value={
                    recordings.some((r) => r.id === settings.defaultRecording)
                      ? settings.defaultRecording
                      : "none"
                  }
                  onChange={(v) => update("defaultRecording", v)}
                  options={[
                    { value: "none", label: "Default" },
                    ...recordings.map((r) => ({ value: r.id, label: r.name })),
                  ]}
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
            {page === "calendar" && <CalendarPage />}
            {page === "location" && (
              <section className="panel settings-panel">
                <h2>Your location</h2>
                <p className="muted">
                  The saved coordinates determine the Qiblah direction. Prayer
                  calculations will use these values when Rust is connected.
                </p>
                <div className="fields-grid">
                  <Field label="City">
                    <input
                      value={settings.city}
                      onChange={(e) => update("city", e.target.value)}
                    />
                  </Field>
                  <Field label="Country">
                    <input
                      value={settings.country}
                      onChange={(e) => update("country", e.target.value)}
                    />
                  </Field>
                  <Field label="Latitude">
                    <input
                      type="number"
                      min="-90"
                      max="90"
                      step="any"
                      value={settings.latitude}
                      onChange={(e) => update("latitude", e.target.value)}
                    />
                  </Field>
                  <Field label="Longitude">
                    <input
                      type="number"
                      min="-180"
                      max="180"
                      step="any"
                      value={settings.longitude}
                      onChange={(e) => update("longitude", e.target.value)}
                    />
                  </Field>
                  <Field label="IANA time zone">
                    <input
                      value={settings.timezone}
                      onChange={(e) => update("timezone", e.target.value)}
                      placeholder="America/Toronto"
                    />
                  </Field>
                </div>
                <button
                  className="secondary-button"
                  onClick={() => {
                    update(
                      "timezone",
                      Intl.DateTimeFormat().resolvedOptions().timeZone,
                    );
                    setNotice("Computer time zone saved.");
                  }}
                >
                  <Icon name="globe" size={17} /> Use computer time zone
                </button>
                <SettingRow
                  title="Automatic daylight saving"
                  description="Preference for the future calculation engine."
                >
                  <Toggle
                    label="Automatic daylight saving"
                    checked={settings.automaticTime}
                    onChange={(v) => update("automaticTime", v)}
                  />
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
              </section>
            )}
            {page === "calculation" && (
              <>
                <section className="panel settings-panel">
                  <h2>Calculation authority</h2>
                  <p className="muted">
                    Choose the convention used to determine Fajr and Isha.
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
                    Offsets in minutes, applied by the future backend.
                  </p>
                  {PRAYERS.map((p) => (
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
                  <div className="panel-heading">
                    <div>
                      <h2>Recording library</h2>
                      <p>Import your own audio files.</p>
                    </div>
                    <button
                      className="primary-button"
                      onClick={() => fileInput.current?.click()}
                    >
                      <Icon name="upload" size={17} /> Import audio
                    </button>
                  </div>
                  {recordings.length === 0 ? (
                    <div className="empty-state">
                      <Icon name="music" size={30} />
                      <strong>No recordings imported</strong>
                      <span>MP3, WAV and other supported audio formats.</span>
                    </div>
                  ) : (
                    recordings.map((r) => (
                      <SettingRow key={r.id} title={r.name}>
                        <button
                          className="icon-button"
                          aria-label={`Preview ${r.name}`}
                          onClick={() => previewRecording(r)}
                        >
                          <Icon
                            name={
                              playing && audioSource.current === r.id
                                ? "pause"
                                : "play"
                            }
                          />
                        </button>
                      </SettingRow>
                    ))
                  )}
                </section>
                <section className="panel settings-panel">
                  <h2>Recitation per prayer</h2>
                  <p className="muted">
                    You can choose a separate recording for Fajr or any other
                    prayer.
                  </p>
                  {PRAYERS.map((p) => (
                    <SettingRow
                      key={p.id}
                      title={p.name}
                      description={
                        p.id === "fajr"
                          ? "Choose a Fajr-specific Athan."
                          : undefined
                      }
                    >
                      <Select
                        label={`${p.name} recitation`}
                        value={
                          recordings.some(
                            (r) => r.id === settings.reciters[p.id],
                          )
                            ? settings.reciters[p.id]
                            : "none"
                        }
                        onChange={(v) => updateMap("reciters", p.id, v)}
                        options={recordingOptions}
                      />
                    </SettingRow>
                  ))}
                </section>
              </>
            )}
            {page === "notifications" && (
              <section className="panel settings-panel">
                <h2>Prayer alerts</h2>
                <p className="muted">
                  Set each prayer to play an Athan, show a notification only, or
                  stay silent.
                </p>
                {DISPLAY_TIMES.map((p) => (
                  <SettingRow
                    key={p.id}
                    title={p.name}
                    description={
                      {
                        athan: "Play Athan",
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
                  description="Applies to imported audio previews."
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
                  onChange={(e) => update("volume", Number(e.target.value))}
                />
                <SettingRow
                  title="Dua after Athan"
                  description="Enable automatic dua playback when backend is added."
                >
                  <Toggle
                    label="Dua after Athan"
                    checked={settings.dua}
                    onChange={(v) => update("dua", v)}
                  />
                </SettingRow>
                <Field label="Dua recording">
                  <Select
                    label="Dua recording"
                    value={
                      recordings.some((r) => r.id === settings.duaRecording)
                        ? settings.duaRecording
                        : "none"
                    }
                    onChange={(v) => update("duaRecording", v)}
                    options={recordingOptions}
                  />
                </Field>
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
                {[
                  {
                    key: "autoStart",
                    title: "Launch on startup",
                    desc: "Open Athan when Windows starts.",
                  },
                  {
                    key: "tray",
                    title: "Keep running in system tray",
                    desc: "Continue scheduling when the main window is closed.",
                  },
                  {
                    key: "miniWindow",
                    title: "Show next-prayer mini window",
                    desc: "A compact desktop display with the next prayer and countdown.",
                  },
                ].map((s) => (
                  <SettingRow key={s.key} title={s.title} description={s.desc}>
                    <Toggle
                      label={s.title}
                      checked={settings[s.key]}
                      onChange={(v) => update(s.key, v)}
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
export default App;
