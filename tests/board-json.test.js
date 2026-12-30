import { describe, expect, it } from "vitest";
import { validateBoard } from "board-json";
import { boardModel } from "../src/domain.js";
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  boardJsonFromModel,
  estimateTextWidth,
  truncateText,
} from "../src/board-json.js";

// All fixture values are dummy data.
const now = new Date("2030-01-02T03:04:05+09:00");

const fullData = {
  weather: { icon: "☀️", tempMin: 2, tempMax: 10, precipChance: 20 },
  events: {
    upcoming: [
      { start: "2030-01-02T10:00:00+09:00", title: "予定A" },
      {
        start: "2030-01-02T11:00:00+09:00",
        title: "とても長い予定のタイトルでボードの幅を超えてしまうもの",
      },
    ],
  },
  reader: { snsUnread: 4, snsUnreadBySns: { x: 0, instagram: 4, threads: 150 } },
  asset: { deltaPercent: 0.4 },
  social: { followersDelta: 5 },
  health: {
    sleepMinutes: 361,
    sleepAsOf: "2030-01-02",
    stepsPreviousDay: 12345,
    stepsAsOf: "2030-01-01",
  },
};

describe("estimateTextWidth / truncateText", () => {
  it("estimates ASCII, digits, symbols and CJK widths", () => {
    expect(estimateTextWidth("WED 2", 36)).toBeGreaterThan(0);
    expect(estimateTextWidth("予定", 36)).toBe(72);
    expect(estimateTextWidth("+0.4%", 10)).toBeCloseTo(
      (0.6 + 0.56 + 0.32 + 0.56 + 0.85) * 10
    );
    expect(estimateTextWidth("a/b:c.d·-°", 10)).toBeGreaterThan(0);
    expect(estimateTextWidth("@", 10)).toBe(9.5);
    expect(estimateTextWidth("!", 10)).toBe(5.5);
    expect(estimateTextWidth("☀️", 10)).toBe(10);
  });

  it("truncates with an ellipsis only when needed", () => {
    expect(truncateText("予定A", 590, 36)).toBe("予定A");
    const cut = truncateText("あ".repeat(30), 590, 36);
    expect(cut.endsWith("…")).toBe(true);
    expect(estimateTextWidth(cut, 36)).toBeLessThanOrEqual(590);
  });
});

describe("boardJsonFromModel", () => {
  it("produces a valid Board JSON v1 document within the object limit", () => {
    const { board, links } = boardJsonFromModel(boardModel(fullData, now));
    expect(BOARD_WIDTH).toBe(1200);
    expect(BOARD_HEIGHT).toBe(675);
    expect(board.objects.length).toBeLessThanOrEqual(50);
    expect(() => validateBoard(board)).not.toThrow();
    const ids = board.objects.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const object of board.objects) {
      expect(object.x).toBeGreaterThanOrEqual(0);
      expect(object.y).toBeGreaterThanOrEqual(0);
      expect(object.x + object.w).toBeLessThanOrEqual(BOARD_WIDTH);
    }
    // Long event titles are truncated, not wrapped.
    const events = board.objects.find((o) => o.id === "events");
    expect(events.text).toContain("…");
    expect(events.text.split("\n")).toHaveLength(2);
    // Every DOM-board link target is present as an overlay rect.
    expect(links.map((l) => l.label)).toEqual([
      "天気",
      "予定",
      "X 未読 0",
      "Instagram 未読 4",
      "Threads 未読 99+",
      "資産",
      "フォロワー数",
      "睡眠と歩数",
      "Gemini",
      "Dot",
      "Claude duet",
    ]);
    for (const l of links) {
      expect(l.href.startsWith("https://")).toBe(true);
      expect(l.x + l.w).toBeLessThanOrEqual(BOARD_WIDTH);
      expect(l.y + l.h).toBeLessThanOrEqual(BOARD_HEIGHT);
    }
  });

  it("falls back like the DOM board when sections are missing", () => {
    const { board, links } = boardJsonFromModel(boardModel(null, now));
    expect(() => validateBoard(board)).not.toThrow();
    expect(board.objects.some((o) => o.id === "events-heading")).toBe(false);
    expect(board.objects.find((o) => o.id === "events").text).toBe("—");
    expect(board.objects.some((o) => o.id === "sns-fallback-badge")).toBe(true);
    expect(board.objects.some((o) => o.id === "steps-date")).toBe(false);
    expect(links.map((l) => l.label)).toContain("SNS未読");
  });

  it("uses the weather summary fallback and positive fallback badge", () => {
    const data = {
      weather: { summary: "くもり" },
      events: { upcoming: [] },
      reader: { snsUnread: 150 },
      health: {
        sleepMinutes: 361,
        sleepAsOf: "2030-01-02",
        stepsPreviousDay: 100,
        stepsAsOf: "2030-01-02",
      },
    };
    const { board } = boardJsonFromModel(boardModel(data, now));
    expect(board.objects.find((o) => o.id === "weather").text).toBe("くもり");
    expect(board.objects.find((o) => o.id === "sns-fallback-count").text).toBe("99+");
    expect(board.objects.find((o) => o.id === "steps-date").text).toBe("1/2");
    expect(board.objects.find((o) => o.id === "events").text).toBe("");
  });
});
