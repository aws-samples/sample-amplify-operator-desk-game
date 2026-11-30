import {
  DEFAULT_DIALS,
  type Dials,
  isDawn,
  isNight,
  secretsVisible,
  slimesFloat,
  SECRET_TORCH,
} from "./dials.ts";
import { buildLevel, FLOOR_Y, type Level, type Tile } from "./level.ts";

export const STEP = 1 / 120;
const BASE_GRAVITY = 38;
const JUMP_SPEED = 13;
const HERO_SPEED = 4.5;
const MAX_HP = 3;
const BOSS_COOLDOWN = 20;
const FAX_DEADLINE = 12;
const EPS = 1e-4;
/** Seconds of darkness before the first bat shows up. */
const BAT_GRACE = 2.5;
const BAT_SPEED = 1.8;
/** The hero can swat one bat this often; a second one inside the window hurts. */
const SWAT_COOLDOWN = 1.5;

export interface Body {
  x: number; // bottom center
  y: number; // bottom
  w: number;
  h: number;
  vx: number;
  vy: number;
  grounded: boolean;
}

export interface Hero extends Body {
  hp: number;
  morale: number;
  invuln: number;
  knockback: number;
  hasCrown: boolean;
  /** Seconds until the hero can swat another bat. */
  swatCooldown: number;
  facing: 1 | -1;
  checkpointX: number;
  stuckFor: number;
  lastProgressX: number;
  blockedBy: Tile | null;
}

export type EnemyKind = "slime" | "skeleton" | "bat" | "boss";

export interface Enemy extends Body {
  kind: EnemyKind;
  id: number;
  alive: boolean;
  homeX: number;
  dir: 1 | -1;
  phase: number;
  /** skeleton: rising from the grave or collapsed; boss: stunned. */
  timer: number;
  hp: number;
  active: boolean;
  fleeing: boolean;
}

export interface Crown extends Body {
  taken: boolean;
}

export type GameStatus = "title" | "playing" | "won" | "quit";

export type SimEvent =
  | { type: "jump" }
  | { type: "stomp"; kind: EnemyKind }
  | { type: "swat" }
  | { type: "hurt" }
  | { type: "death"; reason: "pit" | "hp" }
  | { type: "fax"; text: string }
  | { type: "fax-resolved"; ok: boolean }
  | { type: "boss-drop" }
  | { type: "boss-defeated" }
  | { type: "crown" }
  | { type: "won" }
  | { type: "quit" };

export interface FaxRequest {
  id: string;
  text: string;
  remaining: number;
}

interface FaxRule {
  id: string;
  text: string;
  when(sim: Sim): boolean;
  done(sim: Sim): boolean;
}

const FAX_RULES: FaxRule[] = [
  {
    id: "gate",
    text: "LOCKED GATE.\nIT WANTS\nA CROWN.\nANY BOSSES\nAROUND?",
    when: (s) => s.hero.blockedBy === "G",
    done: (s) => s.hero.hasCrown,
  },
  {
    id: "door",
    text: "THE SUN DOOR\nWON'T OPEN.\nIS IT DAWN\nYET?",
    when: (s) => s.hero.blockedBy === "D",
    done: (s) => isDawn(s.dials.hour),
  },
  {
    id: "secret",
    text: "SOLID ROCK.\nBUT I HEAR\nWIND BEHIND\nIT. TOO\nBRIGHT HERE.",
    when: (s) => s.hero.blockedBy === "S",
    done: (s) => secretsVisible(s.dials),
  },
  {
    id: "wall",
    text: "THIS WALL\nIS TOO TALL.\nI FEEL\nSO HEAVY.",
    when: (s) => s.hero.blockedBy === "#",
    done: (s) => s.hero.blockedBy === null,
  },
  {
    id: "bats",
    text: "PLEASE\nNO MORE\nBATS",
    when: (s) => s.enemies.some((e) => e.kind === "bat" && e.alive && !e.fleeing),
    done: (s) => !secretsVisible(s.dials),
  },
  {
    id: "skeletons",
    text: "SKELETONS!!\nCAN SOMEONE\nTURN ON\nTHE SUN?",
    when: (s) =>
      s.enemies.some(
        (e) => e.kind === "skeleton" && e.alive && e.active && Math.abs(e.x - s.hero.x) < 10,
      ),
    done: (s) => !isNight(s.dials.hour),
  },
  {
    id: "floaty",
    text: "WHY ARE THE\nSLIMES\nFLOATING??",
    when: (s) =>
      slimesFloat(s.dials) &&
      s.enemies.some((e) => e.kind === "slime" && e.alive && e.x > s.hero.x && e.x - s.hero.x < 7),
    done: (s) => !slimesFloat(s.dials),
  },
  {
    id: "fast",
    text: "TOO FAST.\nMY LEGS.",
    when: (s) => s.dials.tempo > 1.6,
    done: (s) => s.dials.tempo <= 1.3,
  },
  {
    id: "quiet",
    text: "IT'S TOO\nQUIET.\nMUSIC PLS",
    when: (s) => !s.dials.music && s.silentFor > 4,
    done: (s) => s.dials.music,
  },
];

export class Sim {
  readonly level: Level;
  dials: Dials = { ...DEFAULT_DIALS };
  status: GameStatus = "title";
  hero!: Hero;
  enemies: Enemy[] = [];
  crown: Crown | null = null;
  princessX = 0;
  turns = 0;
  /** Real seconds since the run started (not scaled by tempo). */
  elapsed = 0;
  /** Simulated seconds since the run started. */
  simTime = 0;
  bossCooldown = 0;
  silentFor = 0;
  fax: FaxRequest | null = null;
  private faxCooldown = 4;
  private faxLastShown = new Map<string, number>();
  private batTimer = BAT_GRACE;
  private nextId = 1;
  private accumulator = 0;
  private events: SimEvent[] = [];

  constructor(level: Level = buildLevel()) {
    this.level = level;
    this.reset();
  }

  reset(): void {
    // Every run starts from the same panel, so turn counts compare fairly.
    // The music switch is the operator's own preference and stays put.
    Object.assign(this.dials, DEFAULT_DIALS, { music: this.dials.music });
    const heroSpawn = this.level.spawns.find((s) => s.kind === "hero");
    const princess = this.level.spawns.find((s) => s.kind === "princess");
    const startX = heroSpawn?.x ?? 2;
    this.princessX = princess?.x ?? this.level.width - 3;
    this.hero = {
      x: startX,
      y: FLOOR_Y,
      w: 0.7,
      h: 0.9,
      vx: 0,
      vy: 0,
      grounded: true,
      hp: MAX_HP,
      morale: 100,
      invuln: 0,
      knockback: 0,
      hasCrown: false,
      swatCooldown: 0,
      facing: 1,
      checkpointX: startX,
      stuckFor: 0,
      lastProgressX: startX,
      blockedBy: null,
    };
    this.enemies = [];
    for (const s of this.level.spawns) {
      if (s.kind === "slime") this.enemies.push(this.makeEnemy("slime", s.x, s.y, 0.8, 0.6));
      if (s.kind === "skeleton") this.enemies.push(this.makeEnemy("skeleton", s.x, s.y, 0.7, 1.0));
    }
    this.crown = null;
    this.turns = 0;
    this.elapsed = 0;
    this.simTime = 0;
    this.bossCooldown = 0;
    this.silentFor = 0;
    this.fax = null;
    this.faxCooldown = 4;
    this.faxLastShown.clear();
    this.batTimer = BAT_GRACE;
    this.accumulator = 0;
  }

  start(): void {
    this.reset();
    this.status = "playing";
  }

  /** Called by the panel when one drag or press changed a dial. */
  recordTurn(): void {
    if (this.status === "playing") this.turns++;
  }

  /** The big red button. Returns false while on cooldown or a boss is alive. */
  dropBoss(): boolean {
    if (this.status !== "playing") return false;
    if (this.bossCooldown > 0) return false;
    const h = this.hero;
    const existing = this.enemies.find((e) => e.kind === "boss" && e.alive);
    // One boss at a time, unless the current one is stuck where the hero can't reach it.
    if (existing && !this.barrierBetween(existing.x, h.x)) return false;
    if (existing) existing.alive = false;

    const x = this.bossDropColumn();
    const boss = this.makeEnemy("boss", x + 0.5, this.level.height, 1.8, 1.5);
    boss.hp = 3;
    boss.dir = x + 0.5 > h.x ? -1 : 1;
    this.enemies.push(boss);
    this.bossCooldown = BOSS_COOLDOWN;
    this.emit({ type: "boss-drop" });
    return true;
  }

  /**
   * A floor column the hero can walk to: up to 7 tiles ahead, but never past
   * a closed gate, door or secret wall. With no room ahead, drop it behind him.
   */
  private bossDropColumn(): number {
    const hx = this.hero.x;
    let limit = Math.floor(hx + 7);
    for (let tx = Math.floor(hx) + 1; tx <= Math.floor(hx + 7); tx++) {
      if (this.isClosedBarrier(tx)) {
        limit = tx - 2;
        break;
      }
    }
    for (let tx = limit; tx >= Math.floor(hx + 3); tx--) {
      if (this.isFloorColumn(tx)) return tx;
    }
    for (let tx = Math.floor(hx - 5); tx <= Math.floor(hx - 2); tx++) {
      if (tx > 0 && this.isFloorColumn(tx) && !this.barrierBetween(tx + 0.5, hx)) return tx;
    }
    return Math.floor(hx);
  }

  /** A column the hero can't jump: solid from the floor to the top of the level. */
  private isClosedBarrier(tx: number): boolean {
    return this.solidAt(tx, FLOOR_Y) && this.solidAt(tx, this.level.height - 1);
  }

  /** True if a closed gate, door, secret wall or end wall stands between two x positions. */
  barrierBetween(a: number, b: number): boolean {
    const lo = Math.floor(Math.min(a, b));
    const hi = Math.floor(Math.max(a, b));
    for (let tx = lo; tx <= hi; tx++) if (this.isClosedBarrier(tx)) return true;
    return false;
  }

  drainEvents(): SimEvent[] {
    const out = this.events;
    this.events = [];
    return out;
  }

  /** Advance by real seconds `dt`. Tempo scales simulated time. */
  update(dt: number): void {
    if (this.status !== "playing") return;
    const clamped = Math.min(dt, 0.1);
    this.elapsed += clamped;
    this.accumulator += clamped * this.dials.tempo;
    while (this.accumulator >= STEP && this.status === "playing") {
      this.step(STEP);
      this.accumulator -= STEP;
    }
  }

  // --- world queries -------------------------------------------------------

  tileAt(tx: number, ty: number): Tile {
    if (tx < 0 || tx >= this.level.width) return "#";
    if (ty < 0 || ty >= this.level.height) return ".";
    return this.level.tiles[tx][ty];
  }

  isTileSolid(tile: Tile): boolean {
    switch (tile) {
      case "#":
        return true;
      case "S":
        return !secretsVisible(this.dials);
      case "D":
        return !isDawn(this.dials.hour);
      case "G":
        return !this.hero.hasCrown;
      default:
        return false;
    }
  }

  solidAt(tx: number, ty: number): boolean {
    if (tx < 0 || tx >= this.level.width) return true;
    return this.isTileSolid(this.tileAt(tx, ty));
  }

  private isFloorColumn(tx: number): boolean {
    return this.tileAt(tx, FLOOR_Y - 1) === "#" && !this.solidAt(tx, FLOOR_Y);
  }

  private overlapsSolid(b: Body): boolean {
    const x0 = Math.floor(b.x - b.w / 2);
    const x1 = Math.floor(b.x + b.w / 2 - EPS);
    const y0 = Math.floor(b.y);
    const y1 = Math.floor(b.y + b.h - EPS);
    for (let tx = x0; tx <= x1; tx++) {
      for (let ty = y0; ty <= y1; ty++) {
        if (this.solidAt(tx, ty)) return true;
      }
    }
    return false;
  }

  /** Axis-separated tile collision. Returns true if x movement was blocked. */
  private moveBody(b: Body, dt: number): boolean {
    let blockedX = false;
    b.x += b.vx * dt;
    if (this.overlapsSolid(b)) {
      if (b.vx > 0) b.x = Math.floor(b.x + b.w / 2) - b.w / 2 - EPS;
      else if (b.vx < 0) b.x = Math.ceil(b.x - b.w / 2) + b.w / 2 + EPS;
      blockedX = true;
    }
    b.grounded = false;
    b.y += b.vy * dt;
    if (this.overlapsSolid(b)) {
      if (b.vy <= 0) {
        b.y = Math.ceil(b.y) + EPS;
        b.grounded = true;
      } else {
        b.y = Math.floor(b.y + b.h) - b.h - EPS;
      }
      b.vy = 0;
    } else if (b.vy <= 0) {
      // Standing check: a hair below the feet.
      b.y -= 2 * EPS;
      if (this.overlapsSolid(b)) b.grounded = true;
      b.y += 2 * EPS;
    }
    return blockedX;
  }

  private gravity(): number {
    return BASE_GRAVITY * this.dials.gravity;
  }

  // --- simulation ----------------------------------------------------------

  private step(dt: number): void {
    this.simTime += dt;
    this.bossCooldown = Math.max(0, this.bossCooldown - dt);
    this.silentFor = this.dials.music ? 0 : this.silentFor + dt;
    this.stepHero(dt);
    this.stepEnemies(dt);
    this.stepCrown(dt);
    this.stepBats(dt);
    this.stepFax(dt);
    this.checkEnd();
  }

  private heroSpeed(): number {
    return HERO_SPEED * (0.6 + 0.4 * (this.hero.morale / 100));
  }

  private stepHero(dt: number): void {
    const h = this.hero;
    h.invuln = Math.max(0, h.invuln - dt);
    h.swatCooldown = Math.max(0, h.swatCooldown - dt);
    const boss = this.enemies.find(
      (e) =>
        e.kind === "boss" &&
        e.alive &&
        Math.abs(e.x - h.x) < 9 &&
        e.y < this.level.height &&
        !this.barrierBetween(e.x, h.x),
    );

    if (h.knockback > 0) {
      h.knockback -= dt;
      h.vx = -3.5 * h.facing;
    } else {
      let dir: 1 | -1 = 1;
      let speed = this.heroSpeed();
      if (boss) {
        // Fight it: face it, back off while it's stunned so the next stomp lands.
        const dx = boss.x - h.x;
        dir = dx < 0 ? -1 : 1;
        if (boss.timer > 0) {
          if (Math.abs(dx) < 2.6) dir = dir === 1 ? -1 : 1;
          else speed = 0;
        }
      }
      h.facing = dir;
      h.vx = speed * dir;
      if (h.grounded) this.heroThink(boss);
    }

    h.vy -= this.gravity() * dt;
    h.vy = Math.max(h.vy, -30);
    this.moveBody(h, dt);

    // Progress and blocking.
    if (h.x > h.lastProgressX + 0.25 || boss) {
      h.lastProgressX = Math.max(h.lastProgressX, h.x);
      h.stuckFor = 0;
      h.blockedBy = null;
    } else if (h.knockback <= 0) {
      h.stuckFor += dt;
      if (h.stuckFor > 1.2) {
        h.blockedBy = this.obstacleAhead(0.6, 1)?.tile ?? null;
        if (h.blockedBy) this.changeMorale(-3 * dt);
      }
    }

    for (const s of this.level.spawns) {
      if (s.kind === "checkpoint" && h.x > s.x && s.x > h.checkpointX) h.checkpointX = s.x;
    }

    if (h.y < -2) this.heroDies("pit");
  }

  /** The nearest blocking column within reach, with its tile and height. */
  private obstacleAhead(
    reach: number,
    dir: 1 | -1,
  ): { dist: number; tile: Tile; height: number } | null {
    const h = this.hero;
    const front = h.x + (dir * h.w) / 2;
    const footRow = Math.floor(h.y + 0.01);
    const steps = Math.floor(reach) + 1;
    for (let i = 0; i <= steps; i++) {
      const tx = Math.floor(front) + i * dir;
      const dist = dir === 1 ? tx - front : front - (tx + 1);
      if (dist > reach) break;
      if (this.solidAt(tx, footRow)) {
        let top = footRow;
        while (top < this.level.height && this.solidAt(tx, top)) top++;
        return { dist, tile: this.tileAt(tx, footRow), height: top - footRow };
      }
    }
    return null;
  }

  /** The hero's whole brain: run, jump at things. No panel access. */
  private heroThink(boss: Enemy | undefined): void {
    const h = this.hero;
    const dir = h.facing;
    const g = this.gravity();
    const reach = Math.min(2.6, Math.max(0.4, this.heroSpeed() * (JUMP_SPEED / g) * 0.7));
    const front = h.x + (dir * h.w) / 2;
    const footRow = Math.floor(h.y + 0.01);

    let jump = false;
    const ob = this.obstacleAhead(reach, dir);
    // Full-height walls (doors, gates, secrets) can't be jumped: wait.
    if (ob && footRow + ob.height < this.level.height) jump = true;

    // Pit: the floor under the hero's leading half is gone.
    const probe = Math.floor(h.x + 0.2 * dir);
    if (!this.solidAt(probe, footRow - 1) && !this.solidAt(probe, footRow)) jump = true;

    // Enemies standing in the way.
    for (const e of this.enemies) {
      if (!e.alive || !this.isDangerous(e)) continue;
      if (e.kind === "slime" && slimesFloat(this.dials)) continue; // didn't see that coming
      if (e.kind === "bat") continue;
      const lead = e.kind === "boss" ? 2.4 : 1.6;
      const gap = (e.x - front) * dir - e.w / 2;
      if (gap > 0 && gap < lead && e.y <= h.y + 0.5) jump = true;
    }
    if (boss && boss.timer > 0) jump = false;

    if (jump) {
      h.vy = JUMP_SPEED;
      h.grounded = false;
      this.emit({ type: "jump" });
    }
  }

  private isDangerous(e: Enemy): boolean {
    if (e.kind === "skeleton") return e.active && e.timer <= 0;
    if (e.kind === "boss") return e.timer <= 0;
    if (e.kind === "bat") return !e.fleeing;
    return true;
  }

  private makeEnemy(kind: EnemyKind, x: number, y: number, w: number, h: number): Enemy {
    return {
      kind,
      id: this.nextId++,
      x,
      y,
      w,
      h,
      vx: 0,
      vy: 0,
      grounded: false,
      alive: true,
      homeX: x,
      dir: -1,
      phase: Math.random() * Math.PI * 2,
      timer: 0,
      hp: 1,
      active: kind !== "skeleton",
      fleeing: false,
    };
  }

  private stepEnemies(dt: number): void {
    const g = this.gravity();
    const night = isNight(this.dials.hour);
    for (const e of this.enemies) {
      if (!e.alive) continue;
      e.timer = Math.max(0, e.timer - dt);

      switch (e.kind) {
        case "slime": {
          e.vx = 0.8 * e.dir;
          if (Math.abs(e.x - e.homeX) > 1.8) e.dir = e.x > e.homeX ? -1 : 1;
          if (slimesFloat(this.dials)) {
            const target = FLOOR_Y + 0.55 + 0.45 * Math.sin(this.simTime * 2.2 + e.phase);
            e.vy = (target - e.y) * 6;
          } else {
            e.vy -= g * dt;
          }
          if (this.moveBody(e, dt) || this.edgeAhead(e)) e.dir = e.dir === 1 ? -1 : 1;
          break;
        }
        case "skeleton": {
          if (night && !e.active) {
            e.active = true;
            e.timer = 0.6; // rising from the grave
            e.x = e.homeX;
            e.y = FLOOR_Y;
          } else if (!night && e.active) {
            e.active = false;
          }
          if (!e.active || e.timer > 0) break;
          const dx = this.hero.x - e.x;
          e.vx = Math.abs(dx) < 9 && Math.abs(dx) > 0.2 ? Math.sign(dx) * 1.6 : 0;
          e.dir = dx < 0 ? -1 : 1;
          if (this.edgeAhead(e)) e.vx = 0;
          e.vy -= g * dt;
          this.moveBody(e, dt);
          break;
        }
        case "bat": {
          if (e.fleeing) {
            e.vx = 3;
            e.vy = 4;
            e.x += e.vx * dt;
            e.y += e.vy * dt;
            if (e.y > this.level.height + 2) e.alive = false;
            break;
          }
          const dx = this.hero.x - e.x;
          e.vx = Math.sign(dx) * BAT_SPEED;
          const targetY = this.hero.y + 0.5 + Math.sin(this.simTime * 5 + e.phase) * 0.8;
          e.vy = (targetY - e.y) * 2.5;
          e.x += e.vx * dt;
          e.y += e.vy * dt;
          break;
        }
        case "boss": {
          if (e.timer <= 0) {
            const dx = this.hero.x - e.x;
            e.dir = dx < 0 ? -1 : 1;
            e.vx = Math.abs(dx) > 0.3 ? e.dir * 1.3 : 0;
            if (this.edgeAhead(e)) e.vx = 0;
            e.phase -= dt;
            if (e.grounded && e.phase <= 0) {
              e.vy = 8;
              e.phase = 2.4;
            }
          } else {
            e.vx = 0;
          }
          e.vy -= g * dt;
          this.moveBody(e, dt);
          if (e.y < -2) {
            // Fell somewhere silly: give the crown anyway.
            e.alive = false;
            this.spawnCrown(this.hero.x + 2);
          }
          break;
        }
      }
      if (e.alive) this.collideHero(e);
    }
    this.enemies = this.enemies.filter((e) => e.alive);
  }

  private edgeAhead(e: Body & { dir: 1 | -1 }): boolean {
    if (!e.grounded) return false;
    const probe = Math.floor(e.x + e.dir * (e.w / 2 + 0.1));
    return !this.solidAt(probe, Math.floor(e.y + 0.01) - 1);
  }

  private collideHero(e: Enemy): void {
    const h = this.hero;
    if (!this.isDangerous(e)) return;
    const overlap = Math.abs(h.x - e.x) < (h.w + e.w) / 2 && h.y < e.y + e.h && h.y + h.h > e.y;
    if (!overlap) return;

    // Bats get swatted, one at a time.
    if (e.kind === "bat" && h.swatCooldown <= 0) {
      e.alive = false;
      h.swatCooldown = SWAT_COOLDOWN;
      this.changeMorale(-1);
      this.emit({ type: "swat" });
      return;
    }

    const stomp = h.vy < 0 && h.y > e.y + e.h * 0.45;
    if (stomp) {
      h.vy = JUMP_SPEED * 0.75;
      this.emit({ type: "stomp", kind: e.kind });
      this.changeMorale(2);
      if (e.kind === "skeleton") {
        e.timer = 2; // collapses into a pile, then gets back up
      } else if (e.kind === "boss") {
        e.hp--;
        e.timer = 1.2;
        if (e.hp <= 0) {
          e.alive = false;
          this.spawnCrown(e.x);
          this.emit({ type: "boss-defeated" });
        }
      } else {
        e.alive = false;
      }
      return;
    }
    this.hurtHero(e.x);
  }

  private hurtHero(fromX: number): void {
    const h = this.hero;
    if (h.invuln > 0) return;
    h.hp--;
    h.invuln = 1.5;
    h.knockback = 0.3;
    h.facing = fromX > h.x ? 1 : -1;
    h.vy = 6;
    this.changeMorale(-5);
    this.emit({ type: "hurt" });
    if (h.hp <= 0) this.heroDies("hp");
  }

  private heroDies(reason: "pit" | "hp"): void {
    const h = this.hero;
    this.emit({ type: "death", reason });
    this.changeMorale(-15);
    h.x = h.checkpointX;
    h.y = FLOOR_Y;
    h.vx = 0;
    h.vy = 0;
    h.hp = MAX_HP;
    h.invuln = 2;
    h.knockback = 0;
    h.lastProgressX = h.x;
    h.stuckFor = 0;
    h.blockedBy = null;
    for (const e of this.enemies) if (e.kind === "bat") e.alive = false;
    if (this.crown && !this.crown.taken) {
      this.crown.x = Math.max(this.crown.x, h.x + 3);
      this.crown.y = this.level.height;
    }
  }

  private spawnCrown(x: number): void {
    this.crown = { x, y: FLOOR_Y + 2, w: 0.6, h: 0.5, vx: 0, vy: 6, grounded: false, taken: false };
  }

  private stepCrown(dt: number): void {
    const c = this.crown;
    if (!c || c.taken) return;
    // The crown skitters toward the hero, so it can't be left behind him.
    c.vx = Math.max(-6, Math.min(6, (this.hero.x - c.x) * 4));
    c.vy -= this.gravity() * dt;
    this.moveBody(c, dt);
    if (c.y < -2) {
      c.x = this.hero.x + 2;
      c.y = this.level.height;
      c.vy = 0;
    }
    const h = this.hero;
    if (Math.abs(h.x - c.x) < (h.w + c.w) / 2 && h.y < c.y + c.h && h.y + h.h > c.y) {
      c.taken = true;
      h.hasCrown = true;
      this.changeMorale(15);
      this.emit({ type: "crown" });
    }
  }

  private stepBats(dt: number): void {
    const dark = this.dials.torch <= SECRET_TORCH;
    if (!dark) {
      for (const e of this.enemies) if (e.kind === "bat") e.fleeing = true;
      this.batTimer = BAT_GRACE;
      return;
    }
    this.batTimer -= dt;
    const bats = this.enemies.filter((e) => e.kind === "bat" && e.alive && !e.fleeing).length;
    if (this.batTimer <= 0 && bats < 4) {
      this.batTimer = 2.2;
      const bat = this.makeEnemy(
        "bat",
        this.hero.x + 12,
        FLOOR_Y + 3 + Math.random() * 2,
        0.6,
        0.4,
      );
      this.enemies.push(bat);
    }
  }

  private stepFax(dt: number): void {
    if (this.fax) {
      const rule = FAX_RULES.find((r) => r.id === this.fax!.id)!;
      if (rule.done(this)) {
        this.fax = null;
        this.changeMorale(10);
        this.faxCooldown = 5;
        this.emit({ type: "fax-resolved", ok: true });
        return;
      }
      this.fax.remaining -= dt;
      if (this.fax.remaining <= 0) {
        this.fax = null;
        this.changeMorale(-20);
        this.faxCooldown = 5;
        this.emit({ type: "fax-resolved", ok: false });
      }
      return;
    }
    this.faxCooldown -= dt;
    if (this.faxCooldown > 0) return;
    for (const rule of FAX_RULES) {
      const last = this.faxLastShown.get(rule.id) ?? -Infinity;
      if (this.simTime - last < 20) continue;
      if (rule.when(this) && !rule.done(this)) {
        this.fax = { id: rule.id, text: rule.text, remaining: FAX_DEADLINE };
        this.faxLastShown.set(rule.id, this.simTime);
        this.emit({ type: "fax", text: rule.text });
        return;
      }
    }
  }

  changeMorale(delta: number): void {
    this.hero.morale = Math.max(0, Math.min(100, this.hero.morale + delta));
  }

  private checkEnd(): void {
    if (this.hero.x >= this.princessX - 0.6) {
      this.status = "won";
      this.fax = null;
      this.emit({ type: "won" });
    } else if (this.hero.morale <= 0) {
      this.status = "quit";
      this.fax = null;
      this.emit({ type: "quit" });
    }
  }

  private emit(e: SimEvent): void {
    this.events.push(e);
  }
}
