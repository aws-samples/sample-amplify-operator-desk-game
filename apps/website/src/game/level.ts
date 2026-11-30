// The dungeon is a grid of 1x1 tiles. x grows to the right, y grows up.
// Ground fills y = 0 and y = 1, so the floor surface sits at y = FLOOR_Y.

export const LEVEL_HEIGHT = 12;
export const FLOOR_Y = 2;

/**
 * '.' empty, '#' stone, 'S' secret wall (passable in low light),
 * 'D' dawn door (open only at dawn), 'G' castle gate (opens for the crown).
 */
export type Tile = "." | "#" | "S" | "D" | "G";

export type SpawnKind = "hero" | "slime" | "skeleton" | "checkpoint" | "princess";

export interface Spawn {
  kind: SpawnKind;
  x: number;
  y: number;
}

export interface Level {
  width: number;
  height: number;
  /** tiles[x][y] */
  tiles: Tile[][];
  spawns: Spawn[];
  /** Left edge of the boss arena and the gate, used by fax requests. */
  arenaStartX: number;
  gateX: number;
  doorXs: number[];
}

export class LevelBuilder {
  private readonly cols: Tile[][] = [];
  private readonly spawns: Spawn[] = [];
  private arenaStartX = 0;

  get x(): number {
    return this.cols.length;
  }

  private column(fill: (y: number) => Tile): void {
    const col: Tile[] = [];
    for (let y = 0; y < LEVEL_HEIGHT; y++) col.push(fill(y));
    this.cols.push(col);
  }

  private place(start: number, spawns: Record<number, SpawnKind>): void {
    for (const [offset, kind] of Object.entries(spawns)) {
      this.spawns.push({ kind, x: start + Number(offset) + 0.5, y: FLOOR_Y });
    }
  }

  /** n columns of plain floor, with optional spawns at column offsets. */
  flat(n: number, spawns: Record<number, SpawnKind> = {}): this {
    this.place(this.x, spawns);
    for (let i = 0; i < n; i++) this.column((y) => (y < FLOOR_Y ? "#" : "."));
    return this;
  }

  pit(n: number): this {
    for (let i = 0; i < n; i++) this.column(() => ".");
    return this;
  }

  /** A stone wall `h` tiles tall standing on the floor. */
  wall(h: number, w = 1): this {
    for (let i = 0; i < w; i++) this.column((y) => (y < FLOOR_Y + h ? "#" : "."));
    return this;
  }

  private fullHeight(tile: Tile, w: number): this {
    for (let i = 0; i < w; i++) this.column((y) => (y < FLOOR_Y ? "#" : tile));
    return this;
  }

  secret(w = 2): this {
    return this.fullHeight("S", w);
  }

  dawnDoor(): this {
    return this.fullHeight("D", 1);
  }

  gate(): this {
    return this.fullHeight("G", 1);
  }

  endWall(): this {
    return this.fullHeight("#", 2);
  }

  arena(): this {
    this.arenaStartX = this.x;
    return this;
  }

  build(): Level {
    const tiles = this.cols.map((c) => [...c]);
    const doorXs: number[] = [];
    let gateX = -1;
    tiles.forEach((col, x) => {
      if (col[FLOOR_Y] === "D") doorXs.push(x);
      if (col[FLOOR_Y] === "G") gateX = x;
    });
    return {
      width: tiles.length,
      height: LEVEL_HEIGHT,
      tiles,
      spawns: [...this.spawns],
      arenaStartX: this.arenaStartX,
      gateX,
      doorXs,
    };
  }
}

/**
 * One run through the dungeon. Each section needs one dial:
 * walls want low gravity, wide pits want high gravity, the secret wall wants
 * a dim torch, the door wants dawn, and the gate wants the boss's crown.
 */
export function buildLevel(): Level {
  return (
    new LevelBuilder()
      .flat(12, { 1: "checkpoint", 3: "hero" })
      // Warm-up: short pits and a grounded slime to stomp.
      .pit(2)
      .flat(6, { 3: "slime" })
      .pit(2)
      .flat(6)
      .wall(2)
      .flat(5, { 2: "checkpoint" })
      // Gravity: a wall too tall to clear at 1.0 g, then slimes that float
      // into the hero's face while gravity stays low.
      .wall(3)
      .flat(4)
      .flat(8, { 2: "slime", 5: "slime" })
      // A wide pit punishes leaving gravity heavy or the hero sad.
      .pit(3)
      .flat(6, { 3: "checkpoint" })
      // The graveyard: skeletons, but only at night.
      .flat(20, { 4: "skeleton", 10: "skeleton", 16: "skeleton" })
      // A secret passage through solid rock, visible only in low light.
      .flat(4, { 1: "checkpoint" })
      .secret(2)
      .flat(6)
      .pit(2)
      .flat(6, { 2: "checkpoint" })
      // The sun door.
      .dawnDoor()
      .flat(6)
      // Boss arena: the gate opens only for the boss's crown.
      .arena()
      .flat(16, { 2: "checkpoint" })
      .gate()
      .flat(6, { 3: "princess" })
      .endWall()
      .build()
  );
}
