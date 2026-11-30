import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  Group,
  type Intersection,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  type PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Raycaster,
  SRGBColorSpace,
  Vector2,
  Vector3,
} from "three";
import { DIAL_RANGES, type Dials } from "../game/dials.ts";

export type KnobId = "gravity" | "tempo";
export type SliderId = "hour" | "torch";
export type ToggleId = "music" | "fx";
export type ControlId = KnobId | SliderId | ToggleId | "boss";

export interface PanelHandlers {
  /** A dial moved (fires continuously while dragging). */
  onChange(id: KnobId | SliderId): void;
  /** One gesture finished that changed a dial: counts as a knob turn. */
  onTurn(id: KnobId | SliderId): void;
  onToggle(id: ToggleId, on: boolean): void;
  /** Returns true if the press did something (starts a run or drops a boss). */
  onBoss(): boolean;
  /** Any pointer down on the panel, for unlocking audio. */
  onInteract(): void;
}

const TOP_Y = 0.06;
const SLIDER_X0 = -0.08;
const SLIDER_X1 = 0.2;
const KNOB_SWEEP = (270 * Math.PI) / 180;

const LAYOUT = {
  gravity: { x: -0.38, z: -0.02 },
  tempo: { x: -0.22, z: -0.02 },
  hour: { z: -0.07 },
  torch: { z: 0.065 },
  music: { x: 0.29, z: -0.07 },
  fx: { x: 0.29, z: 0.065 },
  boss: { x: 0.41, z: 0 },
} as const;

function labelTexture(): CanvasTexture {
  const W = 1024;
  const H = 308;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d")!;
  // Brushed aluminium face.
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#7b8086");
  grad.addColorStop(1, "#63686e");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 300; i++) {
    ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.06})`;
    ctx.fillRect(0, Math.random() * H, W, 1);
  }
  // Panel x in [-0.5, 0.5] maps to [0, W]; z in [-0.15, 0.15] maps to [0, H].
  const px = (x: number) => (x + 0.5) * W;
  const pz = (z: number) => ((z + 0.15) / 0.3) * H;
  ctx.fillStyle = "#1d1f22";
  ctx.strokeStyle = "#1d1f22";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const label = (s: string, x: number, z: number, size = 20) => {
    ctx.font = `bold ${size}px "Helvetica Neue", Arial, sans-serif`;
    ctx.fillText(s, px(x), pz(z));
  };

  for (const id of ["gravity", "tempo"] as const) {
    const { x, z } = LAYOUT[id];
    // Tick arc.
    for (let i = 0; i <= 10; i++) {
      const a = -Math.PI / 2 - KNOB_SWEEP / 2 + (KNOB_SWEEP * i) / 10;
      const r0 = 46;
      const r1 = i % 5 === 0 ? 58 : 52;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(px(x) + Math.cos(a) * r0, pz(z) + Math.sin(a) * r0);
      ctx.lineTo(px(x) + Math.cos(a) * r1, pz(z) + Math.sin(a) * r1);
      ctx.stroke();
    }
    label(id === "gravity" ? "GRAVITY" : "TEMPO", x, z + 0.1, 22);
    label(id === "gravity" ? "MOON" : "LARGO", x - 0.055, z + 0.055, 13);
    label(id === "gravity" ? "HEAVY" : "PRESTO", x + 0.055, z + 0.055, 13);
  }

  for (const id of ["hour", "torch"] as const) {
    const { z } = LAYOUT[id];
    ctx.fillStyle = "#1d1f22";
    label(id === "hour" ? "TIME OF DAY" : "TORCH", (SLIDER_X0 + SLIDER_X1) / 2, z - 0.04, 18);
    const marks = id === "hour" ? ["00", "06", "12", "18", "24"] : ["DIM", "", "", "", "BRIGHT"];
    marks.forEach((m, i) => {
      const x = SLIDER_X0 + ((SLIDER_X1 - SLIDER_X0) * i) / 4;
      ctx.fillRect(px(x) - 1.5, pz(z) + 14, 3, 10);
      if (m) label(m, x, z + 0.04, 13);
    });
    if (id === "hour") {
      // Dawn band.
      const a = SLIDER_X0 + ((SLIDER_X1 - SLIDER_X0) * 5) / 24;
      const b = SLIDER_X0 + ((SLIDER_X1 - SLIDER_X0) * 7.5) / 24;
      ctx.fillStyle = "#e5862d";
      ctx.fillRect(px(a), pz(z) - 20, px(b) - px(a), 5);
      ctx.fillStyle = "#1d1f22";
    }
  }

  label("MUSIC", LAYOUT.music.x, LAYOUT.music.z + 0.042, 14);
  label("CRT FX", LAYOUT.fx.x, LAYOUT.fx.z + 0.042, 14);

  // Hazard stripes around the boss button.
  const bx = px(LAYOUT.boss.x);
  const bz = pz(LAYOUT.boss.z);
  ctx.save();
  ctx.beginPath();
  ctx.arc(bx, bz, 72, 0, Math.PI * 2);
  ctx.clip();
  for (let i = -10; i < 10; i++) {
    ctx.fillStyle = i % 2 ? "#f2c641" : "#111";
    ctx.beginPath();
    ctx.moveTo(bx + i * 20, bz - 80);
    ctx.lineTo(bx + i * 20 + 20, bz - 80);
    ctx.lineTo(bx + i * 20 - 60, bz + 80);
    ctx.lineTo(bx + i * 20 - 80, bz + 80);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = "#1d1f22";
  label("BOSS", LAYOUT.boss.x, LAYOUT.boss.z + 0.12, 16);

  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

interface Drag {
  id: ControlId;
  startValue: number;
  startX: number;
  startY: number;
}

export class Panel {
  readonly console = new Group();
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();
  private readonly pickables: Object3D[] = [];
  private readonly knobs = new Map<KnobId, Group>();
  private readonly caps = new Map<SliderId, Mesh>();
  private readonly levers = new Map<ToggleId, Mesh>();
  private readonly button: Mesh;
  private readonly buttonMat: MeshStandardMaterial;
  private buttonPress = 0;
  private drag: Drag | null = null;
  private time = 0;
  readonly toggles: Record<ToggleId, boolean> = { music: true, fx: true };

  private readonly camera: PerspectiveCamera;
  private readonly dom: HTMLElement;
  private dials: Dials;
  private readonly handlers: PanelHandlers;

  constructor(
    anchor: Group,
    camera: PerspectiveCamera,
    dom: HTMLElement,
    dials: Dials,
    handlers: PanelHandlers,
  ) {
    this.camera = camera;
    this.dom = dom;
    this.dials = dials;
    this.handlers = handlers;
    this.console.rotation.x = 0.22;
    this.console.position.set(0, 0.035, 0);
    anchor.add(this.console);

    const body = new Mesh(
      new BoxGeometry(1.0, 0.06, 0.3),
      new MeshStandardMaterial({ color: "#2a2b30", roughness: 0.6 }),
    );
    body.position.y = TOP_Y / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    this.console.add(body);
    const face = new Mesh(
      new PlaneGeometry(1.0, 0.3),
      new MeshStandardMaterial({ map: labelTexture(), roughness: 0.6, metalness: 0.1 }),
    );
    face.rotation.x = -Math.PI / 2;
    face.position.y = TOP_Y + 0.0005;
    face.receiveShadow = true;
    this.console.add(face);

    const knobMat = new MeshStandardMaterial({ color: "#151517", roughness: 0.35 });
    const capMat = new MeshStandardMaterial({ color: "#c9ced3", roughness: 0.25, metalness: 0.8 });
    for (const id of ["gravity", "tempo"] as const) {
      const g = new Group();
      const skirt = new Mesh(new CylinderGeometry(0.04, 0.042, 0.008, 32), knobMat);
      skirt.position.y = 0.004;
      const knob = new Mesh(new CylinderGeometry(0.03, 0.033, 0.032, 32), knobMat);
      knob.position.y = 0.02;
      const cap = new Mesh(new CylinderGeometry(0.022, 0.022, 0.004, 32), capMat);
      cap.position.y = 0.037;
      const pointer = new Mesh(
        new BoxGeometry(0.004, 0.002, 0.02),
        new MeshStandardMaterial({ color: "#f4f1e8", emissive: "#f4f1e8", emissiveIntensity: 0.4 }),
      );
      pointer.position.set(0, 0.04, -0.014);
      g.add(skirt, knob, cap, pointer);
      g.position.set(LAYOUT[id].x, TOP_Y, LAYOUT[id].z);
      g.traverse((o) => {
        o.userData.control = id;
        o.castShadow = true;
      });
      this.console.add(g);
      this.knobs.set(id, g);
      this.pickables.push(knob, skirt, cap);
    }

    const slotMat = new MeshStandardMaterial({ color: "#0c0c0e", roughness: 0.9 });
    const sliderCapMat = new MeshStandardMaterial({ color: "#d8d2c2", roughness: 0.5 });
    for (const id of ["hour", "torch"] as const) {
      const slot = new Mesh(new BoxGeometry(SLIDER_X1 - SLIDER_X0 + 0.02, 0.002, 0.008), slotMat);
      slot.position.set((SLIDER_X0 + SLIDER_X1) / 2, TOP_Y + 0.001, LAYOUT[id].z);
      const cap = new Mesh(new BoxGeometry(0.026, 0.022, 0.034), sliderCapMat);
      cap.position.set(0, TOP_Y + 0.011, LAYOUT[id].z);
      cap.castShadow = true;
      const line = new Mesh(
        new BoxGeometry(0.003, 0.001, 0.03),
        new MeshStandardMaterial({ color: "#d23b3b" }),
      );
      line.position.y = 0.0115;
      cap.add(line);
      slot.userData.control = id;
      cap.userData.control = id;
      this.console.add(slot, cap);
      this.caps.set(id, cap);
      this.pickables.push(cap, slot);
    }

    const plateMat = new MeshStandardMaterial({ color: "#c9ced3", roughness: 0.3, metalness: 0.8 });
    const leverMat = new MeshStandardMaterial({ color: "#e8e8e8", roughness: 0.2, metalness: 0.9 });
    for (const id of ["music", "fx"] as const) {
      const plate = new Mesh(new BoxGeometry(0.03, 0.003, 0.045), plateMat);
      plate.position.set(LAYOUT[id].x, TOP_Y + 0.0015, LAYOUT[id].z);
      const lever = new Mesh(
        new CylinderGeometry(0.004, 0.006, 0.04, 12).translate(0, 0.02, 0),
        leverMat,
      );
      lever.position.set(LAYOUT[id].x, TOP_Y + 0.003, LAYOUT[id].z);
      lever.castShadow = true;
      plate.userData.control = id;
      lever.userData.control = id;
      this.console.add(plate, lever);
      this.levers.set(id, lever);
      this.pickables.push(lever, plate);
    }

    const housing = new Mesh(
      new CylinderGeometry(0.06, 0.065, 0.016, 40),
      new MeshStandardMaterial({ color: "#222", roughness: 0.5 }),
    );
    housing.position.set(LAYOUT.boss.x, TOP_Y + 0.008, LAYOUT.boss.z);
    this.buttonMat = new MeshStandardMaterial({
      color: "#c81e1e",
      emissive: "#ff2020",
      emissiveIntensity: 0.4,
      roughness: 0.3,
    });
    this.button = new Mesh(new CylinderGeometry(0.045, 0.047, 0.03, 40), this.buttonMat);
    this.button.position.set(LAYOUT.boss.x, TOP_Y + 0.025, LAYOUT.boss.z);
    this.button.castShadow = true;
    housing.userData.control = "boss";
    this.button.userData.control = "boss";
    this.console.add(housing, this.button);
    this.pickables.push(this.button, housing);

    this.sync();
    this.bindEvents();
  }

  setDials(d: Dials): void {
    this.dials = d;
    this.sync();
  }

  /** Normalized 0..1 position of a dial. */
  private norm(id: KnobId | SliderId): number {
    const r = DIAL_RANGES[id];
    return (this.dials[id] - r.min) / (r.max - r.min);
  }

  private setNorm(id: KnobId | SliderId, n: number): void {
    const r = DIAL_RANGES[id];
    this.dials[id] = r.min + Math.min(1, Math.max(0, n)) * (r.max - r.min);
  }

  sync(): void {
    for (const [id, g] of this.knobs) g.rotation.y = KNOB_SWEEP / 2 - KNOB_SWEEP * this.norm(id);
    for (const [id, cap] of this.caps)
      cap.position.x = SLIDER_X0 + (SLIDER_X1 - SLIDER_X0) * this.norm(id);
    for (const [id, lever] of this.levers) lever.rotation.x = this.toggles[id] ? -0.5 : 0.5;
  }

  update(dt: number, bossReady: boolean): void {
    this.time += dt;
    this.buttonPress = Math.max(0, this.buttonPress - dt * 4);
    this.button.position.y = TOP_Y + 0.025 - Math.min(1, this.buttonPress * 2) * 0.012;
    this.buttonMat.emissiveIntensity = bossReady ? 0.5 + 0.35 * Math.sin(this.time * 5) : 0.05;
  }

  private setPointer(e: PointerEvent): void {
    const rect = this.dom.getBoundingClientRect();
    this.pointer.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    this.raycaster.setFromCamera(this.pointer, this.camera);
  }

  private pick(e: PointerEvent): Intersection | undefined {
    this.setPointer(e);
    return this.raycaster.intersectObjects(this.pickables, false)[0];
  }

  /** Where the pointer ray crosses the console's top plane, in console space. */
  private consolePoint(e: PointerEvent): Vector3 | null {
    this.setPointer(e);
    this.console.updateMatrixWorld();
    const normal = new Vector3(0, 1, 0).transformDirection(this.console.matrixWorld);
    const point = new Vector3(0, TOP_Y, 0).applyMatrix4(this.console.matrixWorld);
    const plane = new Plane().setFromNormalAndCoplanarPoint(normal, point);
    const hit = new Vector3();
    if (!this.raycaster.ray.intersectPlane(plane, hit)) return null;
    return this.console.worldToLocal(hit);
  }

  private bindEvents(): void {
    const el = this.dom;
    el.style.touchAction = "none";

    el.addEventListener("pointerdown", (e) => {
      const hit = this.pick(e);
      if (!hit) return;
      this.handlers.onInteract();
      const id = hit.object.userData.control as ControlId | undefined;
      if (!id) return;
      e.preventDefault();

      if (id === "boss") {
        this.buttonPress = 0.5;
        this.handlers.onBoss();
        return;
      }
      if (id === "music" || id === "fx") {
        this.toggles[id] = !this.toggles[id];
        this.sync();
        this.handlers.onToggle(id, this.toggles[id]);
        return;
      }
      el.setPointerCapture(e.pointerId);
      this.drag = { id, startValue: this.dials[id], startX: e.clientX, startY: e.clientY };
      el.style.cursor = "grabbing";
      if (id === "hour" || id === "torch") this.dragSlider(e, id);
    });

    el.addEventListener("pointermove", (e) => {
      const d = this.drag;
      if (!d) {
        const hit = this.pick(e);
        const id = hit?.object.userData.control as ControlId | undefined;
        el.style.cursor = !id
          ? "default"
          : id === "boss" || id === "music" || id === "fx"
            ? "pointer"
            : "grab";
        return;
      }
      if (d.id === "gravity" || d.id === "tempo") {
        // Drag up or right to turn clockwise. Full sweep is ~260px.
        const delta = (e.clientX - d.startX - (e.clientY - d.startY)) / 260;
        const r = DIAL_RANGES[d.id];
        this.setNorm(d.id, (d.startValue - r.min) / (r.max - r.min) + delta);
        this.sync();
        this.handlers.onChange(d.id);
      } else if (d.id === "hour" || d.id === "torch") {
        this.dragSlider(e, d.id);
      }
    });

    const end = (e: PointerEvent) => {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      el.style.cursor = "default";
      if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      if (d.id === "boss" || d.id === "music" || d.id === "fx") return;
      const r = DIAL_RANGES[d.id];
      if (Math.abs(this.dials[d.id] - d.startValue) > (r.max - r.min) * 0.01)
        this.handlers.onTurn(d.id);
    };
    el.addEventListener("pointerup", end);
    el.addEventListener("pointercancel", end);
  }

  private dragSlider(e: PointerEvent, id: SliderId): void {
    const p = this.consolePoint(e);
    if (!p) return;
    this.setNorm(id, (p.x - SLIDER_X0) / (SLIDER_X1 - SLIDER_X0));
    this.sync();
    this.handlers.onChange(id);
  }

  /** True while the operator is holding a control (camera parallax pauses). */
  get dragging(): boolean {
    return this.drag !== null;
  }
}
