// U4-events: Landfall (event invites in chats) — pure helpers, no DOM. The same file ships in Sonar web
// (js/landfallcore.js) and Ripple web (landfallcore.js); keep them identical.
//  - Timed plans are shown in the viewer's own clock (epoch ms `start` / `end`).
//  - All-day plans show `date` / `endDate` (YYYY-MM-DD) exactly as given — no time-zone shift.
// Spec: Sonar docs/u4/events.md.

export const RSVPS = ["going", "maybe", "cant"];
export const RSVP_LABEL = { going: "Going", maybe: "Maybe", cant: "Can't" };
/** Heads-up choices in the sheet: [minutes, label]. The server also accepts 5 and 120 (the apps may send them). */
export const REMINDS = [[0, "None"], [15, "15 min"], [30, "30 min"], [60, "1 h"], [1440, "1 day"]];
const SERVER_REMINDS = [0, 5, 15, 30, 60, 120, 1440];
export const remindLabel = (m) => (REMINDS.find(([v]) => v === m) || [0, m === 5 ? "5 min" : m === 120 ? "2 h" : `${m} min`])[1];
/** Quick ideas for the title: [emoji, chip label, title]. */
export const IDEAS = [["🍕", "Food", "Grab food"], ["☕", "Coffee", "Coffee"], ["🎮", "Game night", "Game night"],
  ["🎬", "Movie", "Movie night"], ["🏖️", "Beach", "Beach day"], ["🎂", "Birthday", "Birthday"]];

const HOUR = 3_600_000, DAY = 86_400_000;
const pad = (n) => String(n).padStart(2, "0");
export const DATE_RX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RX = /^\d{2}:\d{2}$/;
/** Local YYYY-MM-DD / HH:MM of a Date or epoch ms. */
export const ymd = (d) => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const hm = (d) => { d = new Date(d); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
/** Local Date for a YYYY-MM-DD (+ optional HH:MM). */
export function fromYmd(s, time = "00:00") {
  const [y, m, d] = String(s).split("-").map(Number);
  const [hh, mm] = String(time || "00:00").split(":").map(Number);
  return new Date(y, m - 1, d, hh || 0, mm || 0, 0, 0);
}
export const addDays = (s, n) => { const d = fromYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const dayDiff = (a, b) => Math.round((fromYmd(b) - fromYmd(a)) / DAY);   // calendar days from a to b (DST-safe)

/** When the plan starts / ends in this viewer's clock: {start, end, date?, last?}. */
export function bounds(lf) {
  if (lf.allDay) {
    const date = DATE_RX.test(lf.date || "") ? lf.date : ymd(Number(lf.start) || Date.now());
    const last = DATE_RX.test(lf.endDate || "") && lf.endDate > date ? lf.endDate : date;
    return { start: fromYmd(date).getTime(), end: fromYmd(addDays(last, 1)).getTime(), date, last };
  }
  const start = Number(lf.start) || 0;
  // no end time: counts as going on for 3 h (the server's "upcoming" uses the same rule)
  return { start, end: Number(lf.end) > start ? Number(lf.end) : start + 3 * HOUR };
}

// ------------------------------------------------------------------ text for the card
const fmtDay = (d, now = Date.now()) => new Date(d).toLocaleDateString(undefined,
  { weekday: "short", month: "short", day: "numeric", year: new Date(d).getFullYear() === new Date(now).getFullYear() ? undefined : "numeric" });
const fmtClock = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });

/** The date tile: {mon: "NOV", day: "28", wk: "Sat"}. */
export function tile(lf) {
  const d = lf.allDay ? fromYmd(bounds(lf).date) : new Date(Number(lf.start) || 0);
  return { mon: d.toLocaleDateString(undefined, { month: "short" }).replace(/\.$/, "").toUpperCase(), day: String(d.getDate()), wk: d.toLocaleDateString(undefined, { weekday: "short" }) };
}

/** "Sat, Nov 28 · 7:00 PM – 9:00 PM" (viewer's clock) or "Sat, Jan 16 – Sun, Jan 17 · All day" (as given). */
export function whenText(lf, now = Date.now()) {
  if (lf.allDay) {
    const b = bounds(lf);
    return fmtDay(fromYmd(b.date), now) + (b.last !== b.date ? ` – ${fmtDay(fromYmd(b.last), now)}` : "") + " · All day";
  }
  const s = Number(lf.start) || 0, e = Number(lf.end) || 0;
  let t = `${fmtDay(s, now)} · ${fmtClock(s)}`;
  if (e > s) t += " – " + (ymd(e) === ymd(s) ? "" : `${fmtDay(e, now)}, `) + fmtClock(e);
  return t;
}

/**
 * The countdown chip: {text, state} — state is later | soon (< 1 h) | now | ended | cancelled.
 * "in 2 days", "in 3 h 20 min", "Starts in 12 min", "Happening now", "Ended", "Cancelled".
 */
export function countdown(lf, now = Date.now()) {
  if (!lf) return { text: "", state: "none" };
  if (lf.cancelled) return { text: "Cancelled", state: "cancelled" };
  const b = bounds(lf);
  if (now >= b.end) return { text: "Ended", state: "ended" };
  if (now >= b.start) return { text: lf.allDay && b.last === b.date ? "Today" : "Happening now", state: "now" };
  const ms = b.start - now;
  if (lf.allDay || ms >= DAY) {
    const days = Math.max(1, dayDiff(ymd(now), lf.allDay ? b.date : ymd(b.start)));
    if (days === 1) return { text: "Tomorrow", state: "later" };
    if (days < 14) return { text: `in ${days} days`, state: "later" };
    if (days < 60) return { text: `in ${Math.round(days / 7)} weeks`, state: "later" };
    const mo = Math.round(days / 30.4);
    return { text: `in ${mo} month${mo === 1 ? "" : "s"}`, state: "later" };
  }
  const min = Math.max(1, Math.ceil(ms / 60_000));
  if (min < 60) return { text: `Starts in ${min} min`, state: "soon" };
  const hh = Math.floor(min / 60), mm = min % 60;
  return { text: `in ${hh} h${mm ? ` ${mm} min` : ""}`, state: "later" };
}

/** {going: [uid…], maybe: […], cant: […]} in the order people answered. */
export function groupRsvps(rsvp) {
  const g = { going: [], maybe: [], cant: [] };
  for (const [uid, a] of Object.entries(rsvp || {})) if (g[a]) g[a].push(uid);
  return g;
}

export const mapsHref = (place) => "https://www.openstreetmap.org/search?query=" + encodeURIComponent(String(place || ""));
/** Chat-list / notification preview: "📅 Beach day" (the first line of the server's plain-text card). */
export function previewText(text) {
  const first = String(text || "").split("\n")[0].trim();
  return first || "📅 Plan";
}

// ------------------------------------------------------------------ .ics ("Add to calendar")
const icsEsc = (s) => String(s ?? "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const icsUtc = (ms) => new Date(ms).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
/** Lines longer than 75 octets are folded (CRLF + space), never inside a character. */
function fold(line) {
  const te = new TextEncoder();
  if (te.encode(line).length <= 75) return line;
  const out = []; let cur = "", n = 0;
  for (const ch of line) {
    const b = te.encode(ch).length;
    if (n + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; n = 0; }
    cur += ch; n += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}
/** An iCalendar file for one plan (RFC 5545). opts: {id (message id), url, now}. */
export function icsText(lf, { id = "", url = "", now = Date.now() } = {}) {
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Undertow Studio//Landfall//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", "BEGIN:VEVENT",
    `UID:landfall-${String(id || now).replace(/[^A-Za-z0-9_-]/g, "")}@undertow.studio`, `DTSTAMP:${icsUtc(now)}`, `SEQUENCE:${Math.max(0, (Number(lf.rev) || 1) - 1)}`];
  if (lf.allDay) {
    const b = bounds(lf);
    L.push(`DTSTART;VALUE=DATE:${b.date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${addDays(b.last, 1).replace(/-/g, "")}`);
  } else {
    const s = Number(lf.start) || now;
    L.push(`DTSTART:${icsUtc(s)}`, `DTEND:${icsUtc(Number(lf.end) > s ? Number(lf.end) : s + HOUR)}`);
  }
  L.push(`SUMMARY:${icsEsc(lf.title || "Plan")}`);
  if (lf.place) L.push(`LOCATION:${icsEsc(lf.place)}`);
  const desc = [lf.note, url].filter(Boolean).join("\n\n");
  if (desc) L.push(`DESCRIPTION:${icsEsc(desc)}`);
  if (url) L.push(`URL:${url}`);
  L.push(`STATUS:${lf.cancelled ? "CANCELLED" : "CONFIRMED"}`);
  const r = Number(lf.remind) || 0;
  if (r > 0 && !lf.cancelled) L.push("BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${icsEsc(lf.title || "Plan")}`, `TRIGGER:-PT${r}M`, "END:VALARM");
  L.push("END:VEVENT", "END:VCALENDAR");
  return L.map(fold).join("\r\n") + "\r\n";
}
export function icsFileName(title) {
  const base = String(title || "").normalize("NFKD").replace(/[^\p{L}\p{N} _-]+/gu, "").trim().replace(/\s+/g, "-").slice(0, 40);
  return (base || "plan") + ".ics";
}

// ------------------------------------------------------------------ the "Plan something" sheet
/** The quick date chips: [[label, YYYY-MM-DD]…] — Today, Tomorrow, the coming Saturday. */
export function quickDates(now = Date.now()) {
  const today = ymd(now), wd = new Date(now).getDay();
  return [["Today", today], ["Tomorrow", addDays(today, 1)], ["Saturday", addDays(today, wd === 6 ? 7 : 6 - wd)]];
}
/** A new plan's form: today at the next whole hour, 30 min heads-up. */
export function defaultForm(now = Date.now()) {
  const d = new Date(now); d.setMinutes(0, 0, 0); d.setHours(d.getHours() + 1);
  return { title: "", date: ymd(d), allDay: false, startTime: hm(d), endTime: "", lastDay: "", place: "", note: "", remind: 30 };
}
/** The form for editing an existing plan. */
export function formFrom(lf) {
  const f = { title: lf.title || "", allDay: !!lf.allDay, place: lf.place || "", note: lf.note || "", remind: SERVER_REMINDS.includes(Number(lf.remind)) ? Number(lf.remind) : 30, endTime: "", lastDay: "" };
  if (lf.allDay) {
    const b = bounds(lf);
    return { ...f, date: b.date, lastDay: b.last !== b.date ? b.last : "", startTime: "12:00" };
  }
  const s = Number(lf.start) || Date.now(), e = Number(lf.end) || 0;
  return { ...f, date: ymd(s), startTime: hm(s), endTime: e > s ? hm(e) : "" };
}
/**
 * Form → the `landfall` body for POST /v1/chats/:id/messages or PATCH /v1/landfall/:id.
 * Returns {landfall} or {error, field}. All-day: start = local midnight of the day, `date` = that day,
 * optional last day → `endDate` + end = midnight after it. Timed: an end time at or before the start = the next day.
 */
export function buildLandfall(f, { now = Date.now(), editing = false, tz = "" } = {}) {
  const title = String(f.title || "").replace(/\s+/g, " ").trim();
  if (!title) return { error: "Give it a name", field: "title" };
  if (title.length > 80) return { error: "Keep the name under 80 characters", field: "title" };
  if (!DATE_RX.test(f.date || "")) return { error: "Pick a date", field: "date" };
  const remind = SERVER_REMINDS.includes(Number(f.remind)) ? Number(f.remind) : 30;
  const base = { title, place: String(f.place || "").replace(/\s+/g, " ").trim().slice(0, 120), note: String(f.note || "").trim().slice(0, 500), remind, ...(tz ? { tz } : {}) };
  if (f.allDay) {
    if (!editing && f.date < ymd(now)) return { error: "That day has already passed", field: "date" };
    const last = DATE_RX.test(f.lastDay || "") && f.lastDay > f.date ? f.lastDay : "";
    if (last && dayDiff(f.date, last) > 30) return { error: "Plans can last up to a month", field: "lastDay" };
    return { landfall: { ...base, allDay: true, start: fromYmd(f.date).getTime(), end: last ? fromYmd(addDays(last, 1)).getTime() : 0, date: f.date, ...(last ? { endDate: last } : {}) } };
  }
  if (!TIME_RX.test(f.startTime || "")) return { error: "Pick a start time", field: "startTime" };
  const start = fromYmd(f.date, f.startTime).getTime();
  if (!editing && start < now - 60_000) return { error: "That time has already passed", field: "startTime" };
  let end = 0;
  if (TIME_RX.test(f.endTime || "")) {
    end = fromYmd(f.date, f.endTime).getTime();
    if (end <= start) end = fromYmd(addDays(f.date, 1), f.endTime).getTime();
  }
  return { landfall: { ...base, allDay: false, start, end } };
}
