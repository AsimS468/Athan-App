// A device fix provides coordinates, not a city name. Match the coordinates
// locally to suggest a nearby place, never replacing the actual fix.
const radians = degrees => degrees * Math.PI / 180;
export function nearestCity(rows, latitude, longitude) {
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;
  const lat = radians(latitude), lon = radians(longitude);
  let best = null, bestH = Infinity;
  for (const row of rows) {
    const rowLat = Number(row[4]), rowLon = Number(row[5]);
    if (!Number.isFinite(rowLat) || !Number.isFinite(rowLon) || Math.abs(rowLat) > 90 || Math.abs(rowLon) > 180) continue;
    const phi = radians(rowLat), lambda = radians(rowLon);
    const h = Math.sin((phi-lat)/2)**2 + Math.cos(lat)*Math.cos(phi)*Math.sin((lambda-lon)/2)**2;
    if (h < bestH) { bestH = h; best = row; }
  }
  return best ? { row: best, distanceKm: 6371 * 2 * Math.asin(Math.sqrt(Math.max(0, Math.min(1,bestH)))) } : null;
}
export const systemTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
export function deviceDraft(coords, rows, timezone = systemTimeZone()) {
  const {latitude, longitude, accuracy} = coords;
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude)>90 || Math.abs(longitude)>180) throw new Error("The device returned invalid coordinates.");
  const nearest = nearestCity(rows, latitude, longitude);
  // Avoid suggesting a city hundreds of kilometres away in sparse regions.
  const match = nearest && nearest.distanceKm <= 100 ? nearest : null;
  const [city="",province="",country="",countryCode="",,,,regionShort=""] = match?.row || [];
  return {
    draft: {city, province, country, countryCode, latitude: String(latitude), longitude: String(longitude), timezone, regionShort, useDeviceTimezone: true, locationSource: "device"},
    match,
    accuracy: Number.isFinite(accuracy) && accuracy >= 0 ? accuracy : null,
  };
}
// Called only on explicit user action. The WebView/OS owns permission prompts.
export function getDevicePosition() {
  return new Promise((resolve,reject) => {
    if (!globalThis.isSecureContext) { reject(new Error("Device location needs a secure WebView context. You can still choose a city manually.")); return; }
    if (!navigator.geolocation) { reject(new Error("Device location is not available in this WebView.")); return; }
    const timer = setTimeout(() => reject(new Error("Location request timed out. Check Windows location permissions or choose a city.")), 25000);
    navigator.geolocation.getCurrentPosition(position => {clearTimeout(timer);resolve(position.coords);}, error => {
      clearTimeout(timer);
      const messages = {1:"Location access was denied. Allow location access in Windows Settings or choose a city.",2:"Your computer could not determine its location. Choose a city or try again.",3:"Location request timed out. Try again or choose a city."};
      reject(new Error(messages[error.code] || "Device location is unavailable."));
    }, {enableHighAccuracy:true, maximumAge:0, timeout:15000});
  });
}
