import {
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  NearestFilter,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Vector2,
  WebGLRenderTarget,
  Vector3,
  type WebGLRenderer,
} from "three";
import { dayPhase, formatHour, isDawn, isNight, secretsVisible, slimesFloat } from "./dials.ts";
import { FLOOR_Y, type Tile } from "./level.ts";
import type { Enemy, Sim } from "./sim.ts";
import { type SpriteName, spriteTexture } from "./sprites.ts";

export const SCREEN_W = 480;
export const SCREEN_H = 270;
const VIEW_W = 20;
const VIEW_H = VIEW_W * (SCREEN_H / SCREEN_W);

const quad = new PlaneGeometry(1, 1);
// Anchor sprites at bottom center, like the sim's bodies.
const spriteQuad = new PlaneGeometry(1, 1).translate(0, 0.5, 0);

function lerpColor(a: string, b: string, t: number): Color {
  return new Color(a).lerp(new Color(b), Math.min(1, Math.max(0, t)));
}

/** Sky colors for the in-game hour (top, bottom). */
function skyColors(hour: number): [Color, Color] {
  const h = ((hour % 24) + 24) % 24;
  if (isDawn(h)) {
    const t = (h - 5) / 2.5;
    return [lerpColor("#1b1d4a", "#4f86c6", t), lerpColor("#d9566b", "#f6b26b", t)];
  }
  if (isNight(h)) return [new Color("#05060f"), new Color("#141a3a")];
  if (h >= 17) {
    const t = (h - 17) / 2;
    return [lerpColor("#3a7bd5", "#2a1b4a", t), lerpColor("#a7d3f5", "#e0703c", t)];
  }
  return [new Color("#3a7bd5"), new Color("#a7d3f5")];
}

const skyShader = {
  uniforms: {
    uTop: { value: new Color() },
    uBottom: { value: new Color() },
    uCamX: { value: 0 },
    uNight: { value: 0 },
    uSun: { value: new Vector2() },
    uSunColor: { value: new Color() },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform vec3 uTop; uniform vec3 uBottom; uniform float uCamX; uniform float uNight;
    uniform vec2 uSun; uniform vec3 uSunColor;
    varying vec2 vUv;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float hills(float x, float f, float a, float base) {
      return base + a * (sin(x * f) * 0.6 + sin(x * f * 2.3 + 1.7) * 0.3 + sin(x * f * 5.1) * 0.1);
    }
    void main() {
      vec3 col = mix(uBottom, uTop, smoothstep(0.0, 1.0, vUv.y));
      // Stars, pinned to the sky with a little parallax.
      vec2 sp = floor((vUv + vec2(uCamX * 0.002, 0.0)) * vec2(160.0, 90.0));
      float star = step(0.992, hash(sp)) * uNight * smoothstep(0.3, 0.8, vUv.y);
      col += vec3(star);
      // Sun or moon.
      float d = distance(vUv * vec2(16.0, 9.0), uSun * vec2(16.0, 9.0));
      col = mix(col, uSunColor, step(d, 0.55));
      // Two hill layers with parallax.
      float far = hills(vUv.x * 6.0 + uCamX * 0.05, 1.3, 0.05, 0.42);
      float near = hills(vUv.x * 6.0 + uCamX * 0.15 + 9.0, 1.9, 0.06, 0.3);
      vec3 farCol = mix(uBottom, vec3(0.08, 0.1, 0.18), 0.6);
      vec3 nearCol = mix(uBottom, vec3(0.04, 0.06, 0.1), 0.8);
      col = mix(col, farCol, step(vUv.y, far));
      col = mix(col, nearCol, step(vUv.y, near));
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

const darkShader = {
  uniforms: {
    uHero: { value: new Vector2(0.5, 0.5) },
    uRadius: { value: 0.3 },
    uDark: { value: 0.5 },
    uTime: { value: 0 },
    // Up to four wall torches on screen: (u, v, radius).
    uLights: { value: [new Vector3(), new Vector3(), new Vector3(), new Vector3()] },
  },
  vertexShader: skyShader.vertexShader,
  fragmentShader: /* glsl */ `
    uniform vec2 uHero; uniform float uRadius; uniform float uDark; uniform float uTime;
    uniform vec3 uLights[4];
    varying vec2 vUv;
    float pool(vec2 c, float r) {
      vec2 p = (vUv - c) * vec2(16.0 / 9.0, 1.0);
      return smoothstep(r, r * 0.3, length(p));
    }
    void main() {
      float flicker = 1.0 + 0.04 * sin(uTime * 23.0) + 0.03 * sin(uTime * 7.0);
      float light = pool(uHero, uRadius * flicker);
      for (int i = 0; i < 4; i++) {
        if (uLights[i].z > 0.0) light = max(light, pool(uLights[i].xy, uLights[i].z * flicker));
      }
      float a = uDark * (1.0 - light);
      // Quantize for a chunky 8-bit falloff.
      a = floor(a * 6.0) / 6.0;
      gl_FragColor = vec4(0.0, 0.0, 0.02, a);
    }
  `,
};

function spriteMesh(
  name: SpriteName,
  w: number,
  h: number,
): Mesh<PlaneGeometry, MeshBasicMaterial> {
  const mat = new MeshBasicMaterial({
    map: spriteTexture(name),
    transparent: true,
    alphaTest: 0.5,
  });
  const mesh = new Mesh(spriteQuad, mat);
  mesh.scale.set(w, h, 1);
  return mesh;
}

interface WallTorch {
  x: number;
  y: number;
  flame: Mesh<PlaneGeometry, MeshBasicMaterial>;
  core: Mesh<PlaneGeometry, MeshBasicMaterial>;
}

export type DialId = "gravity" | "tempo" | "hour" | "torch";

interface EnemyView {
  mesh: Mesh<PlaneGeometry, MeshBasicMaterial>;
  enemy: Enemy;
}

/**
 * Draws the sim into a low-res render target. The office scene samples
 * `target.texture` on the CRT screen.
 */
export class GameView {
  readonly target = new WebGLRenderTarget(SCREEN_W, SCREEN_H, {
    magFilter: NearestFilter,
    minFilter: NearestFilter,
    depthBuffer: true,
  });
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(
    -VIEW_W / 2,
    VIEW_W / 2,
    VIEW_H / 2,
    -VIEW_H / 2,
    -10,
    10,
  );
  private readonly hudScene = new Scene();
  private readonly hudCamera = new OrthographicCamera(0, 1, 1, 0, -1, 1);
  private readonly sky: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly dark: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly hudCanvas = document.createElement("canvas");
  private readonly hudCtx: CanvasRenderingContext2D;
  private readonly hudTexture: CanvasTexture;
  private readonly tiles = new Map<string, InstancedMesh>();
  private readonly hero = spriteMesh("hero0", 1, 1);
  private readonly heroCrown = spriteMesh("heroCrown", 1, 1 / 6);
  private readonly princess = spriteMesh("princess", 1, 1);
  private readonly crownItem = spriteMesh("crown", 0.67, 0.42);
  private enemyViews = new Map<number, EnemyView>();
  private readonly wallTorches: WallTorch[] = [];
  private osdDial: DialId | null = null;
  private osdTimer = 0;
  private shake = 0;
  private flash = 0;
  private time = 0;
  bannerText = "";
  private bannerTimer = 0;

  private readonly sim: Sim;

  constructor(sim: Sim) {
    this.sim = sim;
    this.sky = new Mesh(quad, new ShaderMaterial({ ...skyShader, depthWrite: false }));
    this.sky.scale.set(VIEW_W, VIEW_H, 1);
    this.sky.position.z = -5;
    this.scene.add(this.sky);

    this.buildTiles();
    this.buildWallTorches();

    const p = sim.level.spawns.find((s) => s.kind === "princess");
    this.princess.position.set(p?.x ?? 0, FLOOR_Y, 0.5);
    this.scene.add(this.princess, this.hero, this.crownItem);
    this.hero.position.z = 1;
    this.heroCrown.position.y = 1;
    this.hero.add(this.heroCrown);

    this.dark = new Mesh(
      quad,
      new ShaderMaterial({ ...darkShader, transparent: true, depthTest: false, depthWrite: false }),
    );
    this.dark.position.set(0.5, 0.5, 0);
    this.hudScene.add(this.dark);

    this.hudCanvas.width = SCREEN_W;
    this.hudCanvas.height = SCREEN_H;
    this.hudCtx = this.hudCanvas.getContext("2d")!;
    this.hudTexture = new CanvasTexture(this.hudCanvas);
    this.hudTexture.colorSpace = SRGBColorSpace;
    this.hudTexture.magFilter = NearestFilter;
    this.hudTexture.minFilter = NearestFilter;
    const hud = new Mesh(
      quad,
      new MeshBasicMaterial({ map: this.hudTexture, transparent: true, depthTest: false }),
    );
    hud.position.set(0.5, 0.5, 0.5);
    this.hudScene.add(hud);
  }

  private buildTiles(): void {
    const { level } = this.sim;
    const groups = new Map<string, { sprite: SpriteName; cells: [number, number][] }>([
      ["top", { sprite: "stoneTop", cells: [] }],
      ["stone", { sprite: "stone", cells: [] }],
      ["S", { sprite: "stone", cells: [] }],
      ["D", { sprite: "door", cells: [] }],
      ["G", { sprite: "gate", cells: [] }],
    ]);
    for (let x = 0; x < level.width; x++) {
      for (let y = 0; y < level.height; y++) {
        const t: Tile = level.tiles[x][y];
        if (t === ".") continue;
        const key = t === "#" ? (level.tiles[x][y + 1] === "#" ? "stone" : "top") : t;
        groups.get(key)!.cells.push([x, y]);
      }
    }
    const m = new Matrix4();
    for (const [key, { sprite, cells }] of groups) {
      const mat = new MeshBasicMaterial({ map: spriteTexture(sprite), transparent: true });
      const mesh = new InstancedMesh(quad, mat, Math.max(1, cells.length));
      mesh.instanceMatrix.setUsage(DynamicDrawUsage);
      cells.forEach(([x, y], i) => mesh.setMatrixAt(i, m.makeTranslation(x + 0.5, y + 0.5, 0)));
      mesh.count = cells.length;
      mesh.frustumCulled = false;
      this.tiles.set(key, mesh);
      this.scene.add(mesh);
    }
  }

  /** Sconces on the back wall every few tiles, over walkable floor. */
  private buildWallTorches(): void {
    const { level } = this.sim;
    const sconceMat = new MeshBasicMaterial({ color: "#3a2a1a" });
    for (let x = 4; x < level.width - 2; x += 7) {
      const y = FLOOR_Y + 2;
      if (level.tiles[x][FLOOR_Y - 1] !== "#" || level.tiles[x][y] !== ".") continue;
      const sconce = new Mesh(quad, sconceMat);
      sconce.scale.set(0.22, 0.45, 1);
      sconce.position.set(x + 0.5, y + 0.2, -0.5);
      const flame = new Mesh(
        spriteQuad,
        new MeshBasicMaterial({ color: "#ff8a1a", transparent: true, opacity: 0.95 }),
      );
      flame.position.set(x + 0.5, y + 0.42, -0.4);
      const core = new Mesh(
        spriteQuad,
        new MeshBasicMaterial({ color: "#ffe27a", transparent: true }),
      );
      core.position.set(x + 0.5, y + 0.42, -0.35);
      this.scene.add(sconce, flame, core);
      this.wallTorches.push({ x: x + 0.5, y: y + 0.6, flame, core });
    }
  }

  /** Show a dial's value and what it's doing along the bottom of the CRT. */
  showDial(id: DialId): void {
    this.osdDial = id;
    this.osdTimer = 1.8;
  }

  /** Big CRT text, shown for a moment ("BOSS INCOMING"). */
  banner(text: string, seconds = 2): void {
    this.bannerText = text;
    this.bannerTimer = seconds;
  }

  kick(shake: number, flash = 0): void {
    this.shake = Math.max(this.shake, shake);
    this.flash = Math.max(this.flash, flash);
  }

  render(renderer: WebGLRenderer, dt: number): void {
    this.time += dt;
    this.bannerTimer = Math.max(0, this.bannerTimer - dt);
    this.osdTimer = Math.max(0, this.osdTimer - dt);
    this.shake = Math.max(0, this.shake - dt * 2);
    this.flash = Math.max(0, this.flash - dt * 3);
    const { sim } = this;
    const d = sim.dials;
    const h = sim.hero;

    // Camera follows the hero, a bit ahead.
    const camX = Math.min(sim.level.width - VIEW_W / 2, Math.max(VIEW_W / 2, h.x + VIEW_W * 0.15));
    const sx = (Math.random() - 0.5) * this.shake * 0.6;
    const sy = (Math.random() - 0.5) * this.shake * 0.6;
    this.camera.position.set(camX + sx, VIEW_H / 2 + 0.4 + sy, 5);
    this.camera.updateProjectionMatrix();

    // Sky.
    const sky = this.sky.material.uniforms;
    const [top, bottom] = skyColors(d.hour);
    sky.uTop.value.copy(top);
    sky.uBottom.value.copy(bottom);
    sky.uCamX.value = camX;
    sky.uNight.value = isNight(d.hour) ? 1 : 0;
    const hr = ((d.hour % 24) + 24) % 24;
    const dayT = (hr - 6) / 12; // 0 at 06:00, 1 at 18:00
    const nightT = ((hr + 24 - 18) % 24) / 12;
    const isDay = hr >= 6 && hr < 18;
    const arcT = isDay ? dayT : nightT;
    sky.uSun.value.set(0.1 + arcT * 0.8, 0.55 + Math.sin(arcT * Math.PI) * 0.35);
    sky.uSunColor.value.set(isDay ? "#ffe27a" : "#e9eef7");
    this.sky.position.set(camX, VIEW_H / 2 + 0.4, -5);

    // Dial-driven tiles.
    const secret = this.tiles.get("S")!.material as MeshBasicMaterial;
    secret.map = spriteTexture(secretsVisible(d) ? "secretShown" : "stone");
    secret.opacity = secretsVisible(d) ? 0.5 + 0.3 * Math.sin(this.time * 4) : 1;
    const door = this.tiles.get("D")!.material as MeshBasicMaterial;
    door.opacity = isDawn(d.hour) ? 0.15 : 1;
    this.tiles.get("G")!.visible = !h.hasCrown;

    // Hero.
    const running = Math.abs(h.vx) > 0.1 && h.grounded;
    const frame = running && Math.floor(this.time * 10) % 2 === 1 ? "hero1" : "hero0";
    this.hero.material.map = spriteTexture(frame);
    this.hero.position.x = h.x;
    this.hero.position.y = h.y;
    this.hero.scale.x = h.facing;
    this.hero.visible = h.invuln <= 0 || Math.floor(this.time * 16) % 2 === 0;
    this.heroCrown.visible = h.hasCrown;

    // Crown pickup.
    const c = sim.crown;
    this.crownItem.visible = !!c && !c.taken;
    if (c) this.crownItem.position.set(c.x, c.y, 0.8);

    this.syncEnemies();

    // Torch darkness, centered on the hero.
    const du = this.dark.material.uniforms;
    du.uHero.value.set(
      (h.x - camX) / VIEW_W + 0.5,
      (h.y + 0.5 - (VIEW_H / 2 + 0.4)) / VIEW_H + 0.5,
    );
    const nightDark = isNight(d.hour) ? 0.25 : 0;
    du.uDark.value = Math.min(0.97, (1 - d.torch) * 1.05 + nightDark);
    du.uRadius.value = 0.1 + d.torch * 0.5;
    du.uTime.value = this.time;

    // Wall torch flames follow the TORCH knob and light pools in the dark.
    const lights = du.uLights.value as Vector3[];
    lights.forEach((l) => l.set(0, 0, 0));
    let li = 0;
    for (const t of this.wallTorches) {
      const size = 0.08 + d.torch * 0.62;
      const flick =
        1 + 0.12 * Math.sin(this.time * 17 + t.x) + 0.08 * Math.sin(this.time * 31 + t.x * 3);
      t.flame.scale.set(size * 0.55 * flick, size * flick, 1);
      t.core.scale.set(size * 0.25 * flick, size * 0.55 * flick, 1);
      t.flame.material.color.set(d.torch < 0.15 ? "#a8321a" : "#ff8a1a");
      const u = (t.x - camX) / VIEW_W + 0.5;
      const v = (t.y - (VIEW_H / 2 + 0.4)) / VIEW_H + 0.5;
      if (li < 4 && u > -0.1 && u < 1.1) lights[li++].set(u, v, 0.02 + d.torch * 0.2);
    }

    this.drawHud();

    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 1);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.autoClear = false;
    renderer.render(this.hudScene, this.hudCamera);
    renderer.autoClear = true;
    renderer.setRenderTarget(null);
  }

  private syncEnemies(): void {
    const seen = new Set<number>();
    const floating = slimesFloat(this.sim.dials);
    const blink = Math.floor(this.time * 6) % 2;
    for (const e of this.sim.enemies) {
      if (!e.alive) continue;
      seen.add(e.id);
      let view = this.enemyViews.get(e.id);
      if (!view) {
        const size: Record<Enemy["kind"], [number, number]> = {
          slime: [1, 0.67],
          skeleton: [1, 1],
          bat: [0.9, 0.45],
          boss: [2.2, 2.06],
        };
        const [w, hh] = size[e.kind];
        view = { mesh: spriteMesh(e.kind === "boss" ? "boss" : "slime0", w, hh), enemy: e };
        view.mesh.position.z = 0.9;
        this.enemyViews.set(e.id, view);
        this.scene.add(view.mesh);
      }
      const m = view.mesh;
      m.position.set(e.x, e.y, 0.9);
      m.scale.x = Math.abs(m.scale.x) * (e.dir === 1 ? -1 : 1);
      let sprite: SpriteName;
      switch (e.kind) {
        case "slime":
          sprite = floating || blink ? "slime1" : "slime0";
          break;
        case "skeleton":
          sprite = !e.active ? "grave" : e.timer > 0 ? "bones" : "skeleton";
          if (!e.active) m.position.set(e.homeX, FLOOR_Y, 0.4);
          break;
        case "bat":
          sprite = blink ? "bat1" : "bat0";
          break;
        case "boss":
          sprite = "boss";
          m.visible = e.timer <= 0 || Math.floor(this.time * 12) % 2 === 0;
          break;
      }
      m.material.map = spriteTexture(sprite);
    }
    for (const [id, view] of this.enemyViews) {
      if (seen.has(id)) continue;
      this.scene.remove(view.mesh);
      view.mesh.material.dispose();
      this.enemyViews.delete(id);
    }
  }

  private meter(x: number, y: number, w: number, value: number, color: string): void {
    const ctx = this.hudCtx;
    ctx.fillStyle = "#333";
    ctx.fillRect(x, y, w, 9);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w * Math.min(1, Math.max(0, value)), 9);
  }

  /** TV-style on-screen display for the dial being moved. */
  private drawOsd(
    id: DialId,
    text: (
      s: string,
      x: number,
      y: number,
      size?: number,
      color?: string,
      align?: CanvasTextAlign,
    ) => void,
  ): void {
    const ctx = this.hudCtx;
    const d = this.sim.dials;
    let label: string;
    let value: string;
    let fill: number;
    let hint: string;
    let color = "#5fd068";
    switch (id) {
      case "torch":
        label = "TORCH";
        value = `${Math.round(d.torch * 100)}%`;
        fill = d.torch;
        if (secretsVisible(d)) {
          hint = "SECRETS SHOWING · BATS COMING";
          color = "#b07cff";
        } else {
          hint = d.torch > 0.7 ? "BRIGHT" : "DIM";
          color = "#ff9a2e";
        }
        break;
      case "hour": {
        const phase = dayPhase(d.hour);
        label = "TIME";
        value = formatHour(d.hour);
        fill = d.hour / 24;
        hint = {
          NIGHT: "NIGHT · SKELETONS OUT",
          DAWN: "DAWN · SUN DOOR OPEN",
          DAY: "DAY · GRAVEYARD QUIET",
          DUSK: "DUSK · GRAVEYARD QUIET",
        }[phase];
        color = { NIGHT: "#8fa3ff", DAWN: "#ffb26b", DAY: "#ffe27a", DUSK: "#ff8a6b" }[phase];
        break;
      }
      case "gravity":
        label = "GRAVITY";
        value = `${d.gravity.toFixed(2)} G`;
        fill = (d.gravity - 0.4) / 1.6;
        hint = slimesFloat(d)
          ? "LOW · BIG JUMPS · SLIMES FLOAT"
          : d.gravity > 1.15
            ? "HEAVY · SHORT JUMPS"
            : "NORMAL";
        break;
      case "tempo":
        label = "TEMPO";
        value = `${d.tempo.toFixed(2)}×`;
        fill = (d.tempo - 0.5) / 1.5;
        hint =
          d.tempo > 1.6
            ? "TOO FAST FOR HIM"
            : d.tempo > 1.05
              ? "FAST"
              : d.tempo < 0.95
                ? "SLOW"
                : "NORMAL";
        break;
    }
    // Top band, under the status bar: sky the hero never jumps into.
    const y = 27;
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    ctx.fillRect(36, y, SCREEN_W - 72, 34);
    text(label, 46, y + 3, 12, "#f4f1e8");
    // Chunky segmented bar, like an old TV volume display.
    const segs = 20;
    for (let i = 0; i < segs; i++) {
      ctx.fillStyle = i < Math.round(fill * segs) ? color : "#2a2a2a";
      ctx.fillRect(130 + i * 10, y + 5, 7, 8);
    }
    text(value, SCREEN_W - 46, y + 3, 12, "#f4f1e8", "right");
    text(hint, SCREEN_W / 2, y + 19, 11, color, "center");
  }

  private drawHud(): void {
    const ctx = this.hudCtx;
    const { sim } = this;
    const h = sim.hero;
    ctx.clearRect(0, 0, SCREEN_W, SCREEN_H);
    ctx.imageSmoothingEnabled = false;
    ctx.textBaseline = "top";

    if (this.flash > 0) {
      ctx.fillStyle = `rgba(255,255,255,${this.flash * 0.6})`;
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
    }

    const text = (
      s: string,
      x: number,
      y: number,
      size = 14,
      color = "#f4f1e8",
      align: CanvasTextAlign = "left",
    ) => {
      ctx.font = `bold ${size}px "Courier New", monospace`;
      ctx.textAlign = align;
      ctx.fillStyle = "#000";
      ctx.fillText(s, x + 2, y + 2);
      ctx.fillStyle = color;
      ctx.fillText(s, x, y);
    };

    if (sim.status === "title") {
      ctx.fillStyle = "rgba(0,0,10,0.55)";
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
      text("DUNGEON OPERATOR", SCREEN_W / 2, 52, 30, "#f2c641", "center");
      text("YOU RUN THE DUNGEON. NOT THE HERO.", SCREEN_W / 2, 96, 13, "#c7ccd6", "center");
      text("DELIVER HIM TO THE PRINCESS", SCREEN_W / 2, 126, 14, "#f4a6c6", "center");
      text("IN THE FEWEST KNOB TURNS.", SCREEN_W / 2, 144, 14, "#f4a6c6", "center");
      if (Math.floor(this.time * 2) % 2 === 0) {
        text("PRESS THE BIG RED BUTTON", SCREEN_W / 2, 196, 16, "#ff5a5a", "center");
      }
      this.hudTexture.needsUpdate = true;
      return;
    }

    // Status bar.
    ctx.fillStyle = "rgba(0,0,0,0.55)";
    ctx.fillRect(0, 0, SCREEN_W, 24);
    const d = sim.dials;
    for (let i = 0; i < 3; i++) text(i < h.hp ? "♥" : "♡", 6 + i * 15, 4, 15, "#ff4d6d");
    text("MORALE", 56, 6, 12, "#c7ccd6");
    this.meter(
      102,
      8,
      50,
      h.morale / 100,
      h.morale > 50 ? "#5fd068" : h.morale > 25 ? "#f2c641" : "#ff4d6d",
    );
    text(`TURNS ${sim.turns}`, 160, 6, 12, "#f2c641");
    const phase = dayPhase(d.hour);
    const phaseColor = { NIGHT: "#8fa3ff", DAWN: "#ffb26b", DAY: "#ffe27a", DUSK: "#ff8a6b" }[
      phase
    ];
    text(`${formatHour(d.hour)} ${phase}`, 228, 6, 12, phaseColor);
    text("TORCH", 326, 6, 12, "#c7ccd6");
    this.meter(368, 8, 40, d.torch, secretsVisible(d) ? "#b07cff" : "#ff9a2e");
    text(`${sim.elapsed.toFixed(1)}s`, SCREEN_W - 6, 6, 12, "#c7ccd6", "right");

    if (sim.bossCooldown > 0) {
      text(`BOSS ${Math.ceil(sim.bossCooldown)}`, SCREEN_W - 8, 66, 11, "#ff8a8a", "right");
    }
    if (h.blockedBy) {
      const msg: Record<Tile, string> = {
        "#": "TOO TALL...",
        S: "...IS THAT A DRAFT?",
        D: "*KNOCK KNOCK*",
        G: "LOCKED.",
        ".": "",
      };
      text(msg[h.blockedBy], SCREEN_W / 2, 100, 13, "#f4f1e8", "center");
    }
    if (sim.fax) {
      const blinkOn = Math.floor(this.time * 3) % 2 === 0;
      if (blinkOn) text(`☎ FAX! ${Math.ceil(sim.fax.remaining)}`, 8, 66, 12, "#f2c641");
      // The same request, on screen, in case the sheet is out of view.
      text(sim.fax.text.replace(/\n/g, " "), 8, 82, 11, "#f4f1e8");
    }
    if (this.osdTimer > 0 && this.osdDial) this.drawOsd(this.osdDial, text);
    if (this.bannerTimer > 0) {
      text(this.bannerText, SCREEN_W / 2, SCREEN_H / 2 - 20, 26, "#ff5a5a", "center");
    }

    if (sim.status === "won" || sim.status === "quit") {
      ctx.fillStyle = "rgba(0,0,10,0.6)";
      ctx.fillRect(0, 0, SCREEN_W, SCREEN_H);
      if (sim.status === "won") {
        text("HERO DELIVERED!", SCREEN_W / 2, 70, 28, "#f2c641", "center");
        text(`${sim.turns} KNOB TURNS`, SCREEN_W / 2, 118, 18, "#f4a6c6", "center");
        text(`${sim.elapsed.toFixed(1)} SECONDS`, SCREEN_W / 2, 142, 14, "#c7ccd6", "center");
      } else {
        text("THE HERO QUIT.", SCREEN_W / 2, 80, 28, "#ff5a5a", "center");
        text("MORALE HIT ZERO.", SCREEN_W / 2, 124, 14, "#c7ccd6", "center");
      }
      if (Math.floor(this.time * 2) % 2 === 0) {
        text("BIG RED BUTTON: AGAIN", SCREEN_W / 2, 200, 14, "#ff5a5a", "center");
      }
    }
    this.hudTexture.needsUpdate = true;
  }
}
