import { describe, expect, it } from "vitest";
import {
  APP_LINKS,
  LINKS,
  boardModel,
  dateLabel,
  emptyBoardMessage,
  eventLines,
  formatSignedCount,
  formatSignedPercent,
  formatSleep,
  formatSteps,
  hasBoardData,
  headerParts,
  isNum,
  isValidPayload,
  section,
  sleepStepsDateText,
  snsUnreadBadge,
  snsUnreadBadges,
  weatherLine,
  weatherParts,
} from "../src/domain.js";

// All fixture values are dummy data.
const now = new Date("2030-01-02T03:04:05+09:00");

describe("links", () => {
  it("uses web URLs only, never app URL schemes", () => {
    for (const url of [...Object.values(LINKS), ...APP_LINKS.map((a) => a.url)]) {
      expect(url.startsWith("https://")).toBe(true);
    }
    expect(LINKS.asset).toBe("https://freddiefujiwara.com/asset");
    expect(LINKS.social).toBe("https://freddiefujiwara.com/social");
    expect(LINKS.duet).toBe("https://claude.ai/duet");
  });
});

describe("headerParts", () => {
  it("formats weekday and day", () => {
    expect(headerParts(new Date(2030, 0, 2))).toEqual({ dow: "WED", day: "2" });
  });
});

describe("formatters", () => {
  it("signed percent and count", () => {
    expect(formatSignedPercent(0.4)).toBe("+0.4%");
    expect(formatSignedPercent(0)).toBe("0.0%");
    expect(formatSignedPercent(-1.25)).toBe("-1.3%");
    expect(formatSignedPercent(null)).toBe("—");
    expect(formatSignedPercent("1")).toBe("—");
    expect(formatSignedCount(12)).toBe("+12");
    expect(formatSignedCount(0)).toBe("0");
    expect(formatSignedCount(-3)).toBe("-3");
    expect(formatSignedCount(undefined)).toBe("—");
  });

  it("sleep, steps, dates", () => {
    expect(formatSleep(361)).toBe("6:01");
    expect(formatSleep(0)).toBe("0:00");
    expect(formatSleep(-1)).toBe("—");
    expect(formatSleep(null)).toBe("—");
    expect(formatSteps(12345)).toBe("12,345歩");
    expect(formatSteps(0)).toBe("0歩");
    expect(formatSteps(-1)).toBeNull();
    expect(formatSteps("1")).toBeNull();
    expect(dateLabel("2030-01-02")).toBe("1/2");
    expect(dateLabel("2030-13-02")).toBeNull();
    expect(dateLabel("2030-01-32")).toBeNull();
    expect(dateLabel("2030-00-02")).toBeNull();
    expect(dateLabel("2030-01-00")).toBeNull();
    expect(dateLabel(null)).toBeNull();
    expect(dateLabel("x")).toBeNull();
  });

  it("sleep/steps date text", () => {
    const base = { sleepMinutes: 361, sleepAsOf: "2030-01-02", stepsPreviousDay: 100, stepsAsOf: "2030-01-02" };
    expect(sleepStepsDateText(base)).toBe("1/2");
    expect(sleepStepsDateText({ ...base, stepsAsOf: "2030-01-01" }))
      .toBe("睡眠1/2 · 歩数1/1");
    expect(sleepStepsDateText({ ...base, stepsPreviousDay: null })).toBe("1/2");
    expect(sleepStepsDateText({ ...base, sleepMinutes: null })).toBe("1/2");
    expect(sleepStepsDateText(null)).toBeNull();
    expect(sleepStepsDateText({})).toBeNull();
  });
});

describe("weather", () => {
  it("parts and line", () => {
    const data = { weather: { icon: "☀️", tempMin: -1.4, tempMax: 10.2, precipChance: 0 } };
    expect(weatherParts(data)).toEqual({ icon: "☀️", temp: "-1°/10°", precip: "0%" });
    expect(weatherLine(data)).toBe("☀️ -1°/10° 0%");
    expect(weatherParts({ weather: { tempMax: 10 } }))
      .toEqual({ icon: "—", temp: "—/10°", precip: "—" });
    expect(weatherParts({ weather: { icon: "", precipChance: 20 } }))
      .toEqual({ icon: "—", temp: "—/—", precip: "20%" });
    expect(weatherParts({ weather: { summary: "くもり" } })).toBeNull();
    expect(weatherLine({ weather: { summary: "くもり" } })).toBe("くもり");
    expect(weatherLine({ weather: {} })).toBe("—");
    expect(weatherLine(null)).toBe("—");
    expect(weatherParts(null)).toBeNull();
  });
});

describe("eventLines", () => {
  it("today, tomorrow, later; nearest first; past dropped; max 8", () => {
    const events = {
      upcoming: [
        { start: "2030-01-20T09:00:00+09:00", title: "予定C" },
        { start: "2030-01-02T10:00:00+09:00", title: "予定A" },
        { start: "2030-01-03T08:00:00+09:00", title: "予定B" },
        { start: "2030-01-02T01:00:00+09:00", title: "過去" },
        { start: "bad", title: "壊れた" },
        null,
      ],
    };
    expect(eventLines(events, now)).toEqual([
      "10:00 予定A",
      "明日 8:00 予定B",
      "1/20 9:00 予定C",
    ]);
    const many = {
      upcoming: Array.from({ length: 12 }, (_, i) => ({
        start: `2030-01-02T${String(10 + i).padStart(2, "0")}:00:00+09:00`,
        title: `予定${i}`,
      })),
    };
    expect(eventLines(many, now)).toHaveLength(8);
  });

  it("falls back to today/tomorrow and handles empty/missing", () => {
    expect(eventLines({ today: [{ start: "2030-01-02T10:00:00+09:00", title: "予定A" }] }, now))
      .toEqual(["10:00 予定A"]);
    expect(eventLines({ tomorrow: [{ start: "2030-01-03T08:00:00+09:00", title: "予定B" }] }, now))
      .toEqual(["明日 8:00 予定B"]);
    expect(eventLines({ today: [], tomorrow: [] }, now)).toEqual([]);
    expect(eventLines({ upcoming: [] }, now)).toEqual([]);
    expect(eventLines(null, now)).toEqual(["—"]);
    expect(eventLines({}, now)).toEqual(["—"]);
  });
});

describe("sns badges", () => {
  it("fallback total badge", () => {
    expect(snsUnreadBadge(null)).toEqual({ text: "—", muted: true });
    expect(snsUnreadBadge({ reader: {} })).toEqual({ text: "—", muted: true });
    expect(snsUnreadBadge({ reader: { snsUnread: 0 } })).toEqual({ text: "0", muted: true });
    expect(snsUnreadBadge({ reader: { snsUnread: -2 } })).toEqual({ text: "0", muted: true });
    expect(snsUnreadBadge({ reader: { snsUnread: 4 } })).toEqual({ text: "4", muted: false });
    expect(snsUnreadBadge({ reader: { snsUnread: 150 } })).toEqual({ text: "99+", muted: false });
  });

  it("per-SNS badges", () => {
    expect(snsUnreadBadges(null)).toBeNull();
    expect(snsUnreadBadges({ reader: {} })).toBeNull();
    const badges = snsUnreadBadges({
      reader: { snsUnreadBySns: { x: 0, instagram: 4, threads: 150 } },
    });
    expect(badges.map((b) => [b.key, b.text, b.muted])).toEqual([
      ["x", "0", true],
      ["instagram", "4", false],
      ["threads", "99+", false],
    ]);
    const partial = snsUnreadBadges({ reader: { snsUnreadBySns: { x: null } } });
    expect(partial.map((b) => b.text)).toEqual(["—", "—", "—"]);
    expect(partial.every((b) => b.muted)).toBe(true);
  });
});

describe("boardModel", () => {
  it("derives the whole board and partial failures stay partial", () => {
    const model = boardModel({
      weather: { icon: "☀️", tempMin: 2, tempMax: 10, precipChance: 20 },
      events: { upcoming: [{ start: "2030-01-02T10:00:00+09:00", title: "予定A" }] },
      reader: { snsUnread: 4, snsUnreadBySns: { x: 0, instagram: 4, threads: 0 } },
      asset: { deltaPercent: 0 },
      social: { followersDelta: 5 },
      health: { sleepMinutes: 361, sleepAsOf: "2030-01-02", stepsPreviousDay: 12345, stepsAsOf: "2030-01-01" },
    }, now);
    expect(model.assetText).toBe("0.0%");
    expect(model.followerText).toBe("+5");
    expect(model.sleepText).toBe("6:01");
    expect(model.stepsText).toBe("12,345歩");
    expect(model.sleepStepsDate).toBe("睡眠1/2 · 歩数1/1");
    expect(model.showEventHeading).toBe(true);
    expect(model.eventLines).toEqual(["10:00 予定A"]);

    const empty = boardModel(null, now);
    expect(empty.assetText).toBe("—");
    expect(empty.stepsText).toBe("—");
    expect(empty.showEventHeading).toBe(false);
    expect(empty.eventLines).toEqual(["—"]);
    expect(empty.snsBadges).toBeNull();
  });

  it("helpers", () => {
    expect(isNum(1)).toBe(true);
    expect(isNum(NaN)).toBe(false);
    expect(isNum("1")).toBe(false);
    expect(section({ a: { x: 1 } }, "a")).toEqual({ x: 1 });
    expect(section({ a: 1 }, "a")).toBeNull();
    expect(section(null, "a")).toBeNull();
    expect(isValidPayload({ ok: true })).toBe(true);
    expect(isValidPayload({ ok: false })).toBe(false);
    expect(isValidPayload([])).toBe(false);
    expect(isValidPayload(null)).toBe(false);
  });

  it("treats an all-null payload as a load failure, not a board", () => {
    const allNull = {
      ok: true,
      weather: null,
      events: null,
      health: null,
      asset: null,
      reader: null,
      social: null,
    };
    expect(hasBoardData(allNull)).toBe(false);
    expect(hasBoardData(null)).toBe(false);
    expect(hasBoardData({ weather: { icon: "☀️" } })).toBe(true);
    // A valid empty events section is data, not a failure.
    expect(hasBoardData({ events: { upcoming: [] } })).toBe(true);
    expect(emptyBoardMessage(allNull)).toContain("全項目が空");
    expect(emptyBoardMessage({ ...allNull, fetchError: "quota" }))
      .toContain("集約APIの取得エラー");
    expect(emptyBoardMessage({ weather: { icon: "☀️" } })).toBe("");
    expect(emptyBoardMessage(null)).toContain("全項目が空");
  });
});
