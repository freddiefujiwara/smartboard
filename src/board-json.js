// Board JSON v1 rendering of the smartboard model (prototype).
//
// The data definitions stay in domain.js (boardModel); this module
// only turns that model into a Board JSON v1 document
// (1200x675, rect/text/line objects, at most 50 objects) plus the
// link rectangles the host overlays as transparent anchors.
// Login and token delivery stay in the DOM layer (main.js).
//
// Board JSON text is left-aligned with one global font weight and
// one global rect radius, so centering is done here with an
// estimated text width, and long event lines are truncated here
// (the canvas renderer would otherwise wrap them).

import { APP_LINKS, LINKS } from "./domain.js";

export const BOARD_WIDTH = 1200;
export const BOARD_HEIGHT = 675;

// Renderer-wide style: Board JSON has no per-object font weight or
// corner radius, so one weight (500) and one radius serve pills
// and cards alike. That is the main visual compromise vs the DOM
// board (light weather text, fully round pills, softer cards).
export const BOARD_JSON_STYLE = {
  background: "#0b1118",
  rectRadius: 44,
  lineWidth: 2,
  fontFamily:
    '-apple-system, BlinkMacSystemFont, "Hiragino Sans", "Noto Sans JP", sans-serif',
  fontWeight: 500,
  lineHeight: 1.35,
};

const COLORS = {
  board: "#141e28",
  boardBorder: "#26384a",
  pill: "#1d2a38",
  pillBorder: "#33465a",
  datePill: "#24384a",
  text: "#ffffff",
  muted: "#9fb3c8",
  accent: "#7fd4ff",
  positivePill: "#3a1f2b",
  positiveBorder: "#6e2b3d",
  positiveText: "#ff7a90",
  badge: "#636366",
  badgePositive: "#ff3b30",
};

// Rough advance widths as a fraction of the font size. Only used
// for centering and truncation, never for data.
function charFactor(char) {
  const code = char.codePointAt(0);
  if (code === 0xfe0f) return 0; // emoji variation selector
  if (char === "@") return 0.95;
  if (char === " ") return 0.3;
  if (/[0-9]/.test(char)) return 0.56;
  if (/[A-Z]/.test(char)) return 0.68;
  if (/[a-z]/.test(char)) return 0.52;
  if (char === "%") return 0.85;
  if (char === "+") return 0.6;
  if ("/:.·".includes(char)) return 0.32;
  if ("-°".includes(char)) return 0.4;
  if (char.codePointAt(0) < 0x1100) return 0.55;
  return 1;
}

export function estimateTextWidth(text, fontSize) {
  let width = 0;
  for (const char of text) width += charFactor(char) * fontSize;
  return width;
}

export function truncateText(text, maxWidth, fontSize) {
  if (estimateTextWidth(text, fontSize) <= maxWidth) return text;
  let cut = "";
  for (const char of text) {
    if (estimateTextWidth(cut + char + "…", fontSize) > maxWidth) break;
    cut += char;
  }
  return cut + "…";
}

export function boardJsonFromModel(model) {
  const objects = [];
  const links = [];
  const rect = (id, x, y, w, h, color) =>
    objects.push({ id, type: "rect", x, y, w, h, color });
  // A bordered surface costs two objects (border + inset fill);
  // the whole board stays under the 50-object Board JSON limit
  // because the event lines share one multi-line text object.
  const surface = (id, x, y, w, h, fill, border) => {
    rect(`${id}-border`, x, y, w, h, border);
    rect(id, x + 2, y + 2, w - 4, h - 4, fill);
  };
  const text = (id, value, x, y, w, fontSize, color) =>
    objects.push({
      id, type: "text", x, y,
      w: Math.min(w, BOARD_WIDTH - x), h: fontSize, color, text: value,
    });
  const centered = (id, value, cx, y, fontSize, color) => {
    const width = estimateTextWidth(value, fontSize);
    text(id, value, Math.round(cx - width / 2), y, Math.ceil(width * 1.3) + 12, fontSize, color);
  };
  const link = (id, href, label, x, y, w, h) =>
    links.push({ id, href, label, x, y, w, h });

  rect("board", 0, 0, BOARD_WIDTH, BOARD_HEIGHT, COLORS.board);

  // Left column: date pill + weather, then events.
  surface("date-pill", 46, 40, 220, 106, COLORS.datePill, COLORS.pillBorder);
  text("date-dow", model.header.dow, 74, 78, 90, 33, COLORS.muted);
  text("date-day", model.header.day, 163, 62, 90, 60, COLORS.text);
  if (model.weather) {
    const main = `${model.weather.icon} ${model.weather.temp}`;
    text("weather", main, 286, 62, 320, 60, COLORS.text);
    const precipX = 286 + estimateTextWidth(main, 60) + 16;
    text("weather-precip", model.weather.precip, Math.round(precipX), 72, 120, 44, COLORS.accent);
  } else {
    text("weather", truncateText(model.weatherFallback, 350, 49), 286, 72, 350, 49, COLORS.text);
  }
  link("weather-link", LINKS.weather, "天気", 46, 40, 590, 106);

  if (model.showEventHeading) {
    text("events-heading", "予定", 46, 186, 200, 36, COLORS.muted);
  }
  const lines = model.eventLines.map((line) => truncateText(line, 590, 36));
  text("events", lines.join("\n"), 46, 236, 590, 36, COLORS.text);
  link("calendar-link", LINKS.calendar, "予定", 46, 170, 590, 465);

  // Right column: SNS pills, asset/follower card, sleep/steps
  // card, app pills. Same order and links as the DOM board.
  const rightX = 656;
  const pillW = 158;
  const pillGap = 12;
  if (model.snsBadges) {
    model.snsBadges.forEach((sns, i) => {
      const x = rightX + i * (pillW + pillGap);
      surface(
        `sns-${sns.key}`, x, 40, pillW, 90,
        sns.muted ? COLORS.pill : COLORS.positivePill,
        sns.muted ? COLORS.pillBorder : COLORS.positiveBorder
      );
      const groupW = estimateTextWidth(sns.icon, 40) + 22 + estimateTextWidth(sns.text, 43);
      const startX = x + (pillW - groupW) / 2;
      text(`sns-${sns.key}-icon`, sns.icon, Math.round(startX), 64, 70, 40, sns.color);
      text(
        `sns-${sns.key}-count`, sns.text,
        Math.round(startX + estimateTextWidth(sns.icon, 40) + 22), 62, 90, 43,
        sns.muted ? COLORS.text : COLORS.positiveText
      );
      link(`sns-${sns.key}-link`, sns.url, `${sns.label} 未読 ${sns.text}`, x, 40, pillW, 90);
    });
  } else {
    surface("sns-fallback", rightX, 40, 498, 90, COLORS.pill, COLORS.pillBorder);
    const badge = model.snsFallbackBadge;
    const badgeW = Math.max(66, estimateTextWidth(badge.text, 43) + 34);
    rect(
      "sns-fallback-badge", Math.round(rightX + (498 - badgeW) / 2), 52,
      Math.round(badgeW), 66, badge.muted ? COLORS.badge : COLORS.badgePositive
    );
    centered("sns-fallback-count", badge.text, rightX + 249, 62, 43, COLORS.text);
    link("sns-fallback-link", LINKS.reader, "SNS未読", rightX, 40, 498, 90);
  }

  const card = (id, y) => surface(id, rightX, y, 498, 164, COLORS.pill, COLORS.pillBorder);
  // A vertical line would need w: 0, which Board JSON rejects,
  // so dividers are thin rects.
  const divider = (id, y) => rect(id, 904, y + 20, 2, 124, COLORS.pillBorder);

  card("asset-card", 150);
  divider("asset-divider", 150);
  text("asset-label", "資産", 682, 172, 200, 30, COLORS.muted);
  text("asset-value", model.assetText, 682, 218, 222, 72, COLORS.accent);
  text("follower-label", "フォロワー数", 944, 172, 200, 30, COLORS.muted);
  text("follower-value", model.followerText, 944, 218, 200, 72, COLORS.accent);
  link("asset-link", LINKS.asset, "資産", rightX, 150, 249, 164);
  link("social-link", LINKS.social, "フォロワー数", rightX + 249, 150, 249, 164);

  card("sleep-card", 330);
  divider("sleep-divider", 330);
  text("sleep-label", "睡眠", 682, 352, 200, 30, COLORS.muted);
  text("sleep-value", model.sleepText, 682, 398, 222, 72, COLORS.text);
  text("steps-label", "歩数", 944, 352, 100, 30, COLORS.muted);
  if (model.sleepStepsDate) {
    // The long form (睡眠M/D · 歩数M/D) does not fit beside the
    // label in a half card; it moves to the card's bottom right.
    const long = estimateTextWidth(model.sleepStepsDate, 30) > 120;
    const dateSize = long ? 24 : 30;
    const dateW = estimateTextWidth(model.sleepStepsDate, dateSize);
    text(
      "steps-date", model.sleepStepsDate, Math.round(1128 - dateW),
      long ? 458 : 352, Math.ceil(dateW * 1.3) + 12, dateSize, COLORS.muted
    );
  }
  text("steps-value", model.stepsText, 944, 408, 210, 50, COLORS.text);
  link("health-link", LINKS.health, "睡眠と歩数", rightX, 330, 498, 164);

  APP_LINKS.forEach((appLink, i) => {
    const x = rightX + i * (pillW + pillGap);
    surface(`app-${i}`, x, 514, pillW, 100, appLink.pill, COLORS.pillBorder);
    centered(`app-${i}-icon`, appLink.icon, x + pillW / 2, 528, 72, appLink.color);
    link(`app-${i}-link`, appLink.url, appLink.name, x, 514, pillW, 100);
  });

  return {
    board: { schema: 1, demo: true, objects },
    links,
  };
}
