// Pure display logic for /smartboard/.
//
// The board is the StatusBoard widget (Scriptable) reproduced on
// the web: same data (statusboard-gas aggregate), same labels,
// same fallbacks ("—" for a missing section, dark-red SNS pills
// when positive, grey at zero, "99+" above 99). Formatting rules
// mirror statusboard/StatusBoard.js; only the link targets differ
// (web URLs instead of app URL schemes, for PC use).

export const LINKS = {
  weather: "https://weather.yahoo.co.jp/weather/",
  calendar: "https://calendar.google.com/calendar/",
  asset: "https://freddiefujiwara.com/asset",
  social: "https://freddiefujiwara.com/social",
  reader: "https://freddiefujiwara.com/reader",
  health: "https://freddiefujiwara.com/health",
  x: "https://x.com/home",
  instagram: "https://www.instagram.com/",
  threads: "https://www.threads.net/",
  gemini: "https://gemini.google.com/",
  dot: "https://chatgpt.com/",
  duet: "https://claude.ai/duet",
};

export const APP_LINKS = [
  { name: "Gemini", icon: "✦", color: "#a78bfa", pill: "#1d2a38", url: LINKS.gemini },
  { name: "Dot", icon: "●", color: "#f5f5f7", pill: "#1d2a38", url: LINKS.dot },
  { name: "Claude duet", icon: "✳", color: "#ffffff", pill: "#0a7a42", url: LINKS.duet },
];

export const SNS_ICONS = [
  { key: "x", icon: "𝕏", color: "#f5f5f7", url: LINKS.x, label: "X" },
  { key: "instagram", icon: "◎", color: "#ff375f", url: LINKS.instagram, label: "Instagram" },
  { key: "threads", icon: "@", color: "#f5f5f7", url: LINKS.threads, label: "Threads" },
];

export function headerParts(date) {
  const dow = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"][date.getDay()];
  return { dow, day: String(date.getDate()) };
}

export function isNum(value) {
  return typeof value === "number" && isFinite(value);
}

export function section(data, name) {
  const value = data && data[name];
  return value && typeof value === "object" ? value : null;
}

export function formatSignedPercent(value) {
  if (!isNum(value)) return "—";
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(1)}%`;
}

export function formatSignedCount(value) {
  if (!isNum(value)) return "—";
  const rounded = Math.round(value);
  return rounded > 0 ? `+${rounded}` : `${rounded}`;
}

export function formatSleep(sleepMinutes) {
  if (!isNum(sleepMinutes) || sleepMinutes < 0) return "—";
  const total = Math.round(sleepMinutes);
  const minutes = String(total % 60).padStart(2, "0");
  return `${Math.floor(total / 60)}:${minutes}`;
}

export function dateLabel(asOf) {
  if (typeof asOf !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(asOf);
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${month}/${day}`;
}

export function formatSteps(value) {
  if (!isNum(value) || value < 0) return null;
  return `${String(Math.round(value)).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}歩`;
}

export function sleepStepsDateText(health) {
  const sleepDate = health && formatSleep(health.sleepMinutes) !== "—"
    ? dateLabel(health.sleepAsOf)
    : null;
  const steps = health ? formatSteps(health.stepsPreviousDay) : null;
  const stepsDate = steps ? dateLabel(health.stepsAsOf) : null;
  if (sleepDate && stepsDate) {
    return stepsDate !== sleepDate
      ? `睡眠${sleepDate} · 歩数${stepsDate}`
      : sleepDate;
  }
  return sleepDate || stepsDate;
}

export function weatherParts(data) {
  const w = section(data, "weather");
  if (!w) return null;
  const hasTemp = isNum(w.tempMin) || isNum(w.tempMax);
  const hasPrecip = isNum(w.precipChance);
  if (!w.icon && !hasTemp && !hasPrecip) return null;
  const min = isNum(w.tempMin) ? `${Math.round(w.tempMin)}°` : "—";
  const max = isNum(w.tempMax) ? `${Math.round(w.tempMax)}°` : "—";
  return {
    icon: typeof w.icon === "string" && w.icon !== "" ? w.icon : "—",
    temp: `${min}/${max}`,
    precip: hasPrecip ? `${Math.round(w.precipChance)}%` : "—",
  };
}

export function weatherLine(data) {
  const parts = weatherParts(data);
  if (parts) return `${parts.icon} ${parts.temp} ${parts.precip}`;
  const w = section(data, "weather");
  if (!w) return "—";
  return typeof w.summary === "string" && w.summary !== "" ? w.summary : "—";
}

// Events starting at or after `now`, nearest first, at most 8.
// Today is "H:MM title", tomorrow carries 明日, later days carry
// their date. A missing section reads ["—"]; a valid empty section
// reads [] (no heading, no lines), exactly like the widget.
export function eventLines(events, now, limit = 8) {
  if (!events || (!Array.isArray(events.today) && !Array.isArray(events.tomorrow)
      && !Array.isArray(events.upcoming))) {
    return ["—"];
  }
  const source = Array.isArray(events.upcoming)
    ? events.upcoming
    : [].concat(events.today || [], events.tomorrow || []);
  const all = source
    .map((ev) => ({ start: new Date(ev && ev.start), title: (ev && ev.title) || "" }))
    .filter((ev) => !isNaN(ev.start) && ev.start >= now)
    .sort((a, b) => a.start - b.start)
    .slice(0, limit);
  if (all.length === 0) return [];
  const jst = (d) => new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const dayNumber = (d) => {
    const t = jst(d);
    return Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate()) / 86400000;
  };
  const todayNumber = dayNumber(now);
  return all.map((ev) => {
    const t = jst(ev.start);
    const time = `${t.getUTCHours()}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
    const diff = dayNumber(ev.start) - todayNumber;
    const prefix = diff === 0 ? "" : diff === 1 ? "明日 " : `${t.getUTCMonth() + 1}/${t.getUTCDate()} `;
    return `${prefix}${time} ${ev.title}`;
  });
}

export function snsUnreadBadge(data) {
  const reader = section(data, "reader");
  if (!reader || !isNum(reader.snsUnread)) return { text: "—", muted: true };
  const count = Math.round(reader.snsUnread);
  if (count <= 0) return { text: "0", muted: true };
  return { text: count > 99 ? "99+" : String(count), muted: false };
}

export function snsUnreadBadges(data) {
  const reader = section(data, "reader");
  const split = reader && reader.snsUnreadBySns;
  if (!split || typeof split !== "object") return null;
  return SNS_ICONS.map((sns) => {
    const value = split[sns.key];
    if (!isNum(value)) {
      return { ...sns, text: "—", muted: true };
    }
    const count = Math.round(value);
    return {
      ...sns,
      text: count <= 0 ? "0" : count > 99 ? "99+" : String(count),
      muted: count <= 0,
    };
  });
}

export function isValidPayload(payload) {
  return Boolean(
    payload && typeof payload === "object" && !Array.isArray(payload) &&
    payload.ok === true
  );
}

// Sections the board actually draws. The aggregate returns null
// for a section whose source is unconfigured or failed, so a
// payload can be valid (ok:true) yet carry no board data at all
// (e.g. a staging GAS without its <SECTION>_GAS_URL properties).
// That must not render as a silent all-"—" board.
export const BOARD_SECTIONS = [
  "weather",
  "events",
  "health",
  "asset",
  "reader",
  "social",
];

export function hasBoardData(payload) {
  return BOARD_SECTIONS.some((name) => section(payload, name) !== null);
}

export function emptyBoardMessage(payload) {
  if (hasBoardData(payload)) return "";
  return payload && typeof payload.fetchError === "string" && payload.fetchError
    ? "データを取得できませんでした（集約APIの取得エラー）。"
    : "データを取得できませんでした（全項目が空です）。";
}

// Everything the board draws, derived in one place so the DOM
// layer stays a thin shell and this stays fully testable.
export function boardModel(data, now) {
  const asset = section(data, "asset");
  const social = section(data, "social");
  const health = section(data, "health");
  const lines = eventLines(data && data.events, now);
  return {
    header: headerParts(now),
    weather: weatherParts(data),
    weatherFallback: weatherLine(data),
    showEventHeading: lines.length > 0 && lines[0] !== "—",
    eventLines: lines,
    snsBadges: snsUnreadBadges(data),
    snsFallbackBadge: snsUnreadBadge(data),
    assetText: formatSignedPercent(asset && asset.deltaPercent),
    followerText: formatSignedCount(social && social.followersDelta),
    sleepText: formatSleep(health && health.sleepMinutes),
    stepsText: (health && formatSteps(health.stepsPreviousDay)) || "—",
    sleepStepsDate: sleepStepsDateText(health),
  };
}
