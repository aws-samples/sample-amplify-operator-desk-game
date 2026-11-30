// High scores live in this browser's localStorage. Nothing leaves the device.

export interface Score {
  name: string;
  turns: number;
  seconds: number;
  /** ISO timestamp of the win. */
  at: string;
}

export interface Run {
  turns: number;
  seconds: number;
}

/** The slice of the Web Storage API this module uses (tests pass a stand-in). */
export type ScoreStorage = Pick<Storage, "getItem" | "setItem">;

const SCORES_KEY = "dungeon-operator:high-scores";
const NAME_KEY = "dungeon-operator:last-name";
export const MAX_SCORES = 10;
export const MAX_NAME = 16;

/** Fewest turns first, then the faster run, then the earlier win. */
export function rank(a: Score, b: Score): number {
  return a.turns - b.turns || a.seconds - b.seconds || a.at.localeCompare(b.at);
}

function isScore(v: unknown): v is Score {
  const s = v as Score;
  return (
    typeof s?.name === "string" &&
    Number.isFinite(s.turns) &&
    Number.isFinite(s.seconds) &&
    typeof s.at === "string"
  );
}

function defaultStorage(): ScoreStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null; // storage blocked: scores just don't persist
  }
}

export function topScores(storage: ScoreStorage | null = defaultStorage()): Score[] {
  if (!storage) return [];
  try {
    const parsed: unknown = JSON.parse(storage.getItem(SCORES_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isScore).sort(rank).slice(0, MAX_SCORES) : [];
  } catch {
    return [];
  }
}

/** Would this run make the top ten? */
export function qualifies(run: Run, storage: ScoreStorage | null = defaultStorage()): boolean {
  const scores = topScores(storage);
  if (scores.length < MAX_SCORES) return true;
  const candidate: Score = { name: "", ...run, at: new Date().toISOString() };
  return rank(candidate, scores[scores.length - 1]) < 0;
}

/**
 * Saves a run and returns the new table with the saved entry's position
 * (`-1` if it didn't make the top ten).
 */
export function saveScore(
  name: string,
  run: Run,
  storage: ScoreStorage | null = defaultStorage(),
  now: Date = new Date(),
): { scores: Score[]; position: number } {
  const entry: Score = {
    name: name.trim().slice(0, MAX_NAME) || "OPERATOR",
    turns: run.turns,
    seconds: Math.round(run.seconds * 100) / 100,
    at: now.toISOString(),
  };
  const scores = [...topScores(storage), entry].sort(rank).slice(0, MAX_SCORES);
  if (storage) {
    try {
      storage.setItem(SCORES_KEY, JSON.stringify(scores));
      storage.setItem(NAME_KEY, entry.name);
    } catch {
      // Storage full or blocked: the table still shows for this session.
    }
  }
  return { scores, position: scores.indexOf(entry) };
}

export function lastName(storage: ScoreStorage | null = defaultStorage()): string {
  try {
    return storage?.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}
