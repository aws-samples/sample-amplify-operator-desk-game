import { describe, expect, test } from "vite-plus/test";
import { dayPhase, isDawn, isNight } from "../src/game/dials.ts";
import { FLOOR_Y } from "../src/game/level.ts";
import { Sim } from "../src/game/sim.ts";

function columnHeight(sim: Sim, x: number): number {
  let y = FLOOR_Y;
  while (y < sim.level.height && sim.tileAt(x, y) === "#") y++;
  return y - FLOOR_Y;
}

function landmarks(sim: Sim) {
  const xs = [...Array(sim.level.width).keys()];
  const tallWall = xs.find((x) => columnHeight(sim, x) === 3)!;
  const secret = xs.find((x) => sim.tileAt(x, FLOOR_Y) === "S")!;
  const door = xs.find((x) => sim.tileAt(x, FLOOR_Y) === "D")!;
  const firstSkeleton = sim.level.spawns.find((s) => s.kind === "skeleton")!.x;
  return { tallWall, secret, door, firstSkeleton, arena: sim.level.arenaStartX };
}

/** Run until `stop` or `seconds` of real time pass, at 60 fps. */
function run(sim: Sim, seconds: number, each?: (sim: Sim) => void, stop?: (sim: Sim) => boolean) {
  for (let t = 0; t < seconds * 60; t++) {
    each?.(sim);
    sim.update(1 / 60);
    sim.drainEvents();
    if (sim.status !== "playing" || stop?.(sim)) return;
  }
}

describe("dials", () => {
  test("night is 19:00-05:00 and dawn is 05:00-07:30", () => {
    expect(isNight(22)).toBe(true);
    expect(isNight(4.9)).toBe(true);
    expect(isNight(6)).toBe(false);
    expect(isDawn(6)).toBe(true);
    expect(isDawn(12)).toBe(false);
    expect([3, 6, 12, 18, 22].map(dayPhase)).toEqual(["NIGHT", "DAWN", "DAY", "DUSK", "NIGHT"]);
  });
});

describe("world rules", () => {
  test("secret walls are solid until the torch is dim", () => {
    const sim = new Sim();
    const { secret } = landmarks(sim);
    sim.dials.torch = 0.8;
    expect(sim.solidAt(secret, FLOOR_Y)).toBe(true);
    sim.dials.torch = 0.2;
    expect(sim.solidAt(secret, FLOOR_Y)).toBe(false);
  });

  test("dawn doors open only at dawn", () => {
    const sim = new Sim();
    const { door } = landmarks(sim);
    for (const [hour, open] of [
      [3, false],
      [6, true],
      [12, false],
      [22, false],
    ] as const) {
      sim.dials.hour = hour;
      expect(sim.solidAt(door, FLOOR_Y)).toBe(!open);
    }
  });

  test("the gate stays shut until the hero carries the crown", () => {
    const sim = new Sim();
    expect(sim.solidAt(sim.level.gateX, FLOOR_Y)).toBe(true);
    sim.hero.hasCrown = true;
    expect(sim.solidAt(sim.level.gateX, FLOOR_Y)).toBe(false);
  });

  test("skeletons only come out at night", () => {
    const sim = new Sim();
    sim.start();
    const skeletons = () => sim.enemies.filter((e) => e.kind === "skeleton");
    sim.dials.hour = 12;
    run(sim, 0.5);
    expect(skeletons().every((s) => !s.active)).toBe(true);
    sim.dials.hour = 23;
    run(sim, 0.5);
    expect(skeletons().every((s) => s.active)).toBe(true);
  });

  test("tempo speeds up the simulation", () => {
    const slow = new Sim();
    const fast = new Sim();
    slow.start();
    fast.start();
    fast.dials.tempo = 2;
    run(slow, 1);
    run(fast, 1);
    expect(fast.simTime).toBeCloseTo(slow.simTime * 2, 1);
  });

  test("a boss dropped at the gate lands on the hero's side", () => {
    const sim = new Sim();
    sim.start();
    sim.dials.hour = 12;
    sim.hero.x = sim.level.gateX - 1;
    sim.hero.lastProgressX = sim.hero.x;
    expect(sim.dropBoss()).toBe(true);
    const boss = sim.enemies.find((e) => e.kind === "boss")!;
    expect(boss.x).toBeLessThan(sim.level.gateX);
    run(sim, 60);
    expect(sim.status).toBe("won");
  });

  test("a boss stranded behind a closed wall can be replaced", () => {
    const sim = new Sim();
    const { secret } = landmarks(sim);
    sim.start();
    sim.dials.hour = 6;
    sim.hero.x = secret - 4;
    expect(sim.dropBoss()).toBe(true);
    // Strand it on the far side of the (closed) secret wall.
    const boss = sim.enemies.find((e) => e.kind === "boss")!;
    boss.x = secret + 4;
    sim.bossCooldown = 0;
    expect(sim.dropBoss()).toBe(true);
    const bosses = sim.enemies.filter((e) => e.kind === "boss" && e.alive);
    expect(bosses).toHaveLength(1);
    expect(bosses[0].x).toBeLessThan(secret);
  });

  test("the boss button has a cooldown", () => {
    const sim = new Sim();
    sim.start();
    expect(sim.dropBoss()).toBe(true);
    expect(sim.dropBoss()).toBe(false);
  });
});

describe("bats", () => {
  const liveBats = (sim: Sim) => sim.enemies.filter((e) => e.kind === "bat" && !e.fleeing);

  test("no bat shows up during the first seconds of darkness", () => {
    const sim = new Sim();
    sim.start();
    sim.dials.hour = 12;
    sim.dials.torch = 0.2;
    run(sim, 2);
    expect(liveBats(sim)).toHaveLength(0);
    run(sim, 1);
    expect(liveBats(sim).length).toBeGreaterThan(0);
  });

  test("raising the torch sends every bat away", () => {
    const sim = new Sim();
    sim.start();
    sim.dials.hour = 12;
    sim.dials.torch = 0.2;
    run(sim, 4);
    expect(liveBats(sim).length).toBeGreaterThan(0);
    sim.dials.torch = 0.8;
    run(sim, 0.1);
    expect(liveBats(sim)).toHaveLength(0);
  });

  test("the hero swats a bat, but one that arrives during the swat cooldown hurts", () => {
    const sim = new Sim();
    sim.start();
    sim.dials.hour = 12;
    sim.dials.torch = 0.2;
    const meetBat = (cooldown: number) => {
      run(sim, 6, undefined, (s) => liveBats(s).length >= 1);
      const bat = liveBats(sim)[0];
      sim.hero.swatCooldown = cooldown;
      sim.hero.invuln = 0;
      sim.hero.hp = 3;
      sim.drainEvents();
      bat.x = sim.hero.x;
      bat.y = sim.hero.y + 0.3;
      sim.update(1 / 60);
      return sim.drainEvents().map((e) => e.type);
    };
    expect(meetBat(0)).toContain("swat");
    expect(sim.hero.hp).toBe(3);
    expect(meetBat(1)).toContain("hurt");
    expect(sim.hero.hp).toBe(2);
  });

  test("a quick dim spell at the secret wall costs no hearts", () => {
    const sim = new Sim();
    const m = landmarks(sim);
    sim.start();
    sim.dials.hour = 6;
    // Teleport to just before the secret wall, past the earlier puzzles.
    sim.hero.x = m.secret - 3;
    sim.hero.checkpointX = m.secret - 3;
    sim.hero.lastProgressX = sim.hero.x;
    let lowestHp = sim.hero.hp;
    run(
      sim,
      10,
      (s) => {
        s.dials.torch = s.hero.x > m.secret - 1.5 && s.hero.x < m.secret + 2.5 ? 0.2 : 0.8;
        lowestHp = Math.min(lowestHp, s.hero.hp);
      },
      (s) => s.hero.x > m.secret + 8,
    );
    expect(sim.hero.x).toBeGreaterThan(m.secret + 8);
    expect(lowestHp).toBe(3);
  });
});

describe("the hero", () => {
  test("can't clear the tall wall at normal gravity", () => {
    const sim = new Sim();
    const { tallWall } = landmarks(sim);
    sim.start();
    sim.dials.hour = 12;
    run(sim, 30);
    expect(sim.hero.x).toBeLessThan(tallWall);
    expect(sim.hero.blockedBy).toBe("#");
  });

  test("clears the tall wall in low gravity", () => {
    const sim = new Sim();
    const { tallWall } = landmarks(sim);
    sim.start();
    sim.dials.hour = 12;
    sim.dials.gravity = 0.55;
    run(sim, 30, undefined, (s) => s.hero.x > tallWall + 2);
    expect(sim.hero.x).toBeGreaterThan(tallWall + 2);
  });

  test("gets delivered to the princess by a careful operator", () => {
    const sim = new Sim();
    const m = landmarks(sim);
    sim.start();
    const set = (key: "gravity" | "hour" | "torch", value: number) => {
      if (sim.dials[key] !== value) {
        sim.dials[key] = value;
        sim.recordTurn();
      }
    };
    let bossPressed = false;
    run(sim, 600, (s) => {
      const x = s.hero.x;
      if (x > m.tallWall - 4 && x < m.tallWall + 1.5) set("gravity", 0.55);
      if (x >= m.tallWall + 1.5) set("gravity", 1);
      if (x > m.firstSkeleton - 12) set("hour", 6);
      if (x > m.secret - 3 && x < m.secret + 2.5) set("torch", 0.2);
      if (x >= m.secret + 2.5) set("torch", 0.8);
      if (x > m.arena + 1 && !bossPressed && s.dropBoss()) {
        bossPressed = true;
        s.recordTurn();
      }
    });
    expect(sim.status).toBe("won");
    expect(sim.hero.hasCrown).toBe(true);
    // gravity x2, hour, torch x2, boss
    expect(sim.turns).toBe(6);
  });
});
