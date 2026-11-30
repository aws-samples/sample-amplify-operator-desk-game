import { createClient } from "@aws-amplifygen3/backend-client-js";
import {
  lastName as localLastName,
  MAX_NAME,
  MAX_SCORES,
  qualifies as localQualifies,
  rank,
  type Run,
  type Score,
  saveScore as localSave,
  topScores as localTop,
} from "./leaderboard.ts";

export interface Scoreboard {
  /** "global" is the shared database board; "local" is this browser only. */
  readonly kind: "global" | "local";
  top(): Promise<Score[]>;
  qualifies(run: Run): Promise<boolean>;
  /** Saves a run; returns the top ten and the saved run's place in it (-1 if outside). */
  save(name: string, run: Run): Promise<{ scores: Score[]; position: number }>;
  lastName(): string;
}

export interface Operator {
  id: string;
  /** Display name, already cut to what the board accepts. */
  name: string;
}

/** Sign-in for the global board. Null on a build with no backend. */
export interface Account {
  current(): Promise<Operator | null>;
  /** Sends the browser to GitHub. `run`, if given, is saved once they come back signed in. */
  signInWithGitHub(run?: Run): Promise<void>;
  signOut(): Promise<void>;
  /** A run won just before signing in, if it is recent. Reading it clears it. */
  takePendingRun(): Run | null;
}

interface Row {
  id: number;
  operator: string;
  knob_turns: number;
  run_seconds: number | string;
  created_at: string;
}

const NAME_KEY = "dungeon-operator:last-name";
const PENDING_KEY = "dungeon-operator:pending-run";
const PENDING_MAX_AGE_MS = 15 * 60 * 1000;

function rememberName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // Storage blocked: the name just isn't prefilled next time.
  }
}

function toScore(r: Row): Score & { id: number } {
  return {
    id: r.id,
    name: r.operator,
    turns: r.knob_turns,
    seconds: Number(r.run_seconds),
    at: r.created_at,
  };
}

function boardName(name?: string, email?: string): string {
  const n = (name ?? "").trim() || (email ?? "").split("@")[0].trim() || "OPERATOR";
  return n.slice(0, MAX_NAME).trim() || "OPERATOR";
}

const localBoard: Scoreboard = {
  kind: "local",
  top: async () => localTop(),
  qualifies: async (run) => localQualifies(run),
  save: async (name, run) => localSave(name, run),
  lastName: () => localLastName(),
};

type Backend = ReturnType<typeof createClient>;

function globalBoard(backend: Backend): Scoreboard {
  async function fetchTop(): Promise<(Score & { id: number })[]> {
    const { data, error } = await backend
      .from("leaderboard")
      .select("id, operator, knob_turns, run_seconds, created_at")
      .order("knob_turns", { ascending: true })
      .order("run_seconds", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(MAX_SCORES);
    if (error) throw new Error(error.message);
    return ((data ?? []) as Row[]).map(toScore);
  }

  return {
    kind: "global",
    top: fetchTop,
    async qualifies(run) {
      const scores = await fetchTop();
      if (scores.length < MAX_SCORES) return true;
      const candidate: Score = { name: "", ...run, at: new Date().toISOString() };
      return rank(candidate, scores[scores.length - 1]) < 0;
    },
    async save(name, run) {
      const operator = name.trim().slice(0, MAX_NAME) || "OPERATOR";
      // The database sets owner_id to the signed-in user; signed out, it refuses.
      const { data, error } = await backend
        .from("leaderboard")
        .insert({
          operator,
          knob_turns: run.turns,
          run_seconds: Math.round(run.seconds * 100) / 100,
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      rememberName(operator);
      const scores = await fetchTop();
      const id = (data as { id: number } | null)?.id;
      return { scores, position: scores.findIndex((s) => s.id === id) };
    },
    lastName: () => localLastName(),
  };
}

function githubAccount(backend: Backend): Account {
  return {
    async current() {
      const { data, error } = await backend.auth.getSession();
      const user = data?.session?.user;
      if (error || !user) return null;
      return { id: user.id, name: boardName(user.name, user.email) };
    },
    async signInWithGitHub(run) {
      if (run) sessionStorage.setItem(PENDING_KEY, JSON.stringify({ ...run, at: Date.now() }));
      // GitHub returns to the site's root, where this client finishes the sign-in.
      const { data, error } = await backend.auth.signIn.social({
        provider: "github",
        callbackURL: `${location.origin}/`,
      });
      if (error || !data?.url) {
        sessionStorage.removeItem(PENDING_KEY);
        throw new Error(error?.message ?? "GitHub sign-in isn't available right now.");
      }
      location.assign(data.url);
    },
    async signOut() {
      await backend.auth.signOut();
    },
    takePendingRun() {
      const raw = sessionStorage.getItem(PENDING_KEY);
      sessionStorage.removeItem(PENDING_KEY);
      if (!raw) return null;
      try {
        const p = JSON.parse(raw) as Run & { at: number };
        if (Date.now() - p.at > PENDING_MAX_AGE_MS) return null;
        if (!Number.isFinite(p.turns) || !Number.isFinite(p.seconds)) return null;
        return { turns: p.turns, seconds: p.seconds };
      } catch {
        return null;
      }
    },
  };
}

const url = import.meta.env.AMPLIFY_BACKEND_URL as string;
const key = import.meta.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY as string;

// Created when the page loads: a GitHub sign-in comes back to the root page with
// a one-time code, and this client exchanges it for the session there.
const backend = url && key ? createClient(url, key) : null;

export const scoreboard: Scoreboard = backend ? globalBoard(backend) : localBoard;
export const account: Account | null = backend ? githubAccount(backend) : null;
