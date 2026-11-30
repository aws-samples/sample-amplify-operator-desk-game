import { describe, expect, test } from "vite-plus/test";
import {
  lastName,
  MAX_SCORES,
  qualifies,
  saveScore,
  type ScoreStorage,
  topScores,
} from "../src/leaderboard.ts";

function memoryStorage(initial: Record<string, string> = {}): ScoreStorage {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
  };
}

describe("local high scores", () => {
  test("rank by fewest turns, then fastest time", () => {
    const s = memoryStorage();
    saveScore("SLOW", { turns: 6, seconds: 50 }, s);
    saveScore("MANY", { turns: 9, seconds: 20 }, s);
    saveScore("FAST", { turns: 6, seconds: 31.456 }, s);
    const names = topScores(s).map((x) => x.name);
    expect(names).toEqual(["FAST", "SLOW", "MANY"]);
    expect(topScores(s)[0].seconds).toBe(31.46);
  });

  test("keep only the top ten and report where a run landed", () => {
    const s = memoryStorage();
    for (let i = 0; i < MAX_SCORES; i++) saveScore(`P${i}`, { turns: 5 + i, seconds: 30 }, s);
    expect(qualifies({ turns: 20, seconds: 30 }, s)).toBe(false);
    expect(qualifies({ turns: 6, seconds: 1 }, s)).toBe(true);

    const miss = saveScore("LATE", { turns: 20, seconds: 30 }, s);
    expect(miss.position).toBe(-1);
    const hit = saveScore("BEST", { turns: 4, seconds: 30 }, s);
    expect(hit.position).toBe(0);
    expect(topScores(s)).toHaveLength(MAX_SCORES);
  });

  test("names are trimmed, capped and remembered", () => {
    const s = memoryStorage();
    saveScore("   a very long operator name   ", { turns: 6, seconds: 40 }, s);
    expect(topScores(s)[0].name).toBe("a very long oper");
    expect(lastName(s)).toBe("a very long oper");
    saveScore("   ", { turns: 6, seconds: 40 }, s);
    expect(topScores(s).some((x) => x.name === "OPERATOR")).toBe(true);
  });

  test("ignore corrupt or hand-edited storage", () => {
    const s = memoryStorage({
      "dungeon-operator:high-scores":
        '[{"name":"OK","turns":6,"seconds":30,"at":"2026-01-01"},{"name":1},"x"]',
    });
    expect(topScores(s).map((x) => x.name)).toEqual(["OK"]);
    expect(topScores(memoryStorage({ "dungeon-operator:high-scores": "not json" }))).toEqual([]);
  });

  test("blocked storage still returns a table for this session", () => {
    expect(topScores(null)).toEqual([]);
    expect(saveScore("NOPE", { turns: 6, seconds: 30 }, null).position).toBe(0);
  });
});
