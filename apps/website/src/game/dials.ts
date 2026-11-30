/** What the operator's panel controls. The sim reads these every tick. */
export interface Dials {
  /** 0.4 (moon) .. 2.0 (heavy). Low gravity: higher jumps, slimes float. */
  gravity: number;
  /** 0 .. 24. Skeletons walk at night; dawn doors open at dawn. */
  hour: number;
  /** 0 (dark) .. 1 (bright). Secret passages show in low light; bats like the dark. */
  torch: number;
  /** 0.5 .. 2.0. Scales music and simulation speed. */
  tempo: number;
  /** Toggle switch. The hero likes music. */
  music: boolean;
}

export const DIAL_RANGES = {
  gravity: { min: 0.4, max: 2.0 },
  hour: { min: 0, max: 24 },
  torch: { min: 0, max: 1 },
  tempo: { min: 0.5, max: 2.0 },
} as const;

export const DEFAULT_DIALS: Dials = {
  gravity: 1,
  hour: 22,
  torch: 0.8,
  tempo: 1,
  music: true,
};

export const FLOAT_GRAVITY = 0.8;
export const SECRET_TORCH = 0.35;

export function isNight(hour: number): boolean {
  const h = ((hour % 24) + 24) % 24;
  return h < 5 || h >= 19;
}

export function isDawn(hour: number): boolean {
  const h = ((hour % 24) + 24) % 24;
  return h >= 5 && h < 7.5;
}

export type DayPhase = "NIGHT" | "DAWN" | "DAY" | "DUSK";

export function dayPhase(hour: number): DayPhase {
  const h = ((hour % 24) + 24) % 24;
  if (isNight(h)) return "NIGHT";
  if (isDawn(h)) return "DAWN";
  if (h >= 17) return "DUSK";
  return "DAY";
}

export function slimesFloat(d: Dials): boolean {
  return d.gravity < FLOAT_GRAVITY;
}

export function secretsVisible(d: Dials): boolean {
  return d.torch <= SECRET_TORCH;
}

export function formatHour(hour: number): string {
  const h = Math.floor(((hour % 24) + 24) % 24);
  const m = Math.floor((hour - Math.floor(hour)) * 60);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
