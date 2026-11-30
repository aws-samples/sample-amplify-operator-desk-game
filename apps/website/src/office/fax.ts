import {
  BoxGeometry,
  Group,
  CanvasTexture,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
} from "three";

const PAPER_W = 0.21;
const PAPER_L = 0.29;
/** Canvas pixels per logical sheet pixel, for crisp text. */
const DPR = 2;

type PaperState = "idle" | "printing" | "waiting" | "done" | "ignored";

/**
 * A desk fax. `print()` feeds a sheet out of the slot; `resolve()` stamps it
 * and lets it drop away.
 */
export class FaxMachine {
  private readonly canvas = document.createElement("canvas");
  private readonly ctx: CanvasRenderingContext2D;
  private readonly texture: CanvasTexture;
  private readonly paper: Mesh<PlaneGeometry, MeshStandardMaterial>;
  private readonly pivot = new Group();
  private readonly lightMat: MeshStandardMaterial;
  private state: PaperState = "idle";
  private progress = 0;
  private text = "";
  private time = 0;
  private fall = 0;
  private stamp: "" | "DONE" | "IGNORED" = "";

  constructor(anchor: Group) {
    const body = new Mesh(
      new BoxGeometry(0.3, 0.09, 0.26),
      new MeshStandardMaterial({ color: "#d9d4c6", roughness: 0.6 }),
    );
    body.position.y = 0.045;
    body.castShadow = body.receiveShadow = true;
    const slope = new Mesh(
      new BoxGeometry(0.3, 0.02, 0.12),
      new MeshStandardMaterial({ color: "#bdb6a4", roughness: 0.6 }),
    );
    slope.position.set(0, 0.095, -0.06);
    slope.rotation.x = -0.25;
    const keys = new Mesh(
      new BoxGeometry(0.1, 0.006, 0.06),
      new MeshStandardMaterial({ color: "#3a3a40", roughness: 0.5 }),
    );
    keys.position.set(0.08, 0.093, 0.07);
    const slot = new Mesh(
      new BoxGeometry(0.23, 0.012, 0.014),
      new MeshStandardMaterial({ color: "#111" }),
    );
    slot.position.set(0, 0.108, -0.105);
    this.lightMat = new MeshStandardMaterial({
      color: "#331100",
      emissive: "#ff8a1a",
      emissiveIntensity: 0,
    });
    const light = new Mesh(new BoxGeometry(0.012, 0.006, 0.012), this.lightMat);
    light.position.set(-0.11, 0.094, 0.09);
    anchor.add(body, slope, keys, slot, light);

    this.canvas.width = 256 * DPR;
    this.canvas.height = 352 * DPR;
    this.ctx = this.canvas.getContext("2d")!;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 8;

    // The sheet's bottom edge sits in the top slot; it grows upward, leaning
    // back so it faces the operator above the control panel.
    const geo = new PlaneGeometry(PAPER_W, PAPER_L).translate(0, PAPER_L / 2, 0);
    this.paper = new Mesh(
      geo,
      new MeshStandardMaterial({ map: this.texture, roughness: 0.9, side: 2 }),
    );
    this.paper.castShadow = true;
    this.pivot.position.set(0, 0.11, -0.105);
    this.pivot.visible = false;
    this.pivot.add(this.paper);
    anchor.add(this.pivot);
  }

  get busy(): boolean {
    return this.state === "printing" || this.state === "waiting";
  }

  print(text: string): void {
    this.text = text;
    this.state = "printing";
    this.progress = 0;
    this.fall = 0;
    this.stamp = "";
    this.pivot.visible = true;
    this.draw(FAX_DEADLINE_DISPLAY);
  }

  resolve(ok: boolean): void {
    if (this.state === "idle") return;
    this.stamp = ok ? "DONE" : "IGNORED";
    this.state = ok ? "done" : "ignored";
    this.progress = 1;
    this.draw(0);
  }

  clear(): void {
    this.state = "idle";
    this.pivot.visible = false;
  }

  /** `remaining` is the request's countdown, shown on the sheet. */
  update(dt: number, remaining: number | null): void {
    this.time += dt;
    this.lightMat.emissiveIntensity = this.busy ? (Math.floor(this.time * 4) % 2 ? 2 : 0.2) : 0;

    if (this.state === "printing") {
      this.progress = Math.min(1, this.progress + dt / 1.6);
      if (this.progress >= 1) this.state = "waiting";
    }
    if (this.state === "waiting" && remaining !== null && Math.floor(this.time * 4) % 2 === 0) {
      this.draw(remaining);
    }
    if (this.state === "done" || this.state === "ignored") {
      this.fall += dt;
      if (this.fall > 2.2) this.clear();
    }

    // The header comes out first and rises; once stamped, the sheet tips back off.
    const out = this.progress;
    const drop = Math.max(0, this.fall - 1.2);
    this.paper.scale.y = Math.max(0.001, out);
    this.texture.repeat.set(1, Math.max(0.001, out));
    this.texture.offset.set(0, 1 - out);
    this.pivot.rotation.set(-0.3 - drop * 1.3, 0, 0);
    this.pivot.position.set(0, 0.11 - drop * 0.05, -0.105 - drop * 0.08);
  }

  private draw(remaining: number): void {
    const ctx = this.ctx;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const W = this.canvas.width / DPR;
    const H = this.canvas.height / DPR;
    ctx.fillStyle = "#f3efe2";
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = "rgba(0,0,0,0.05)";
    for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);

    ctx.fillStyle = "#222";
    ctx.font = "bold 14px Courier New, monospace";
    ctx.textAlign = "left";
    ctx.fillText("FROM: HERO", 14, 24);
    ctx.fillText("TO: DUNGEON OPS", 14, 42);
    ctx.fillRect(14, 50, W - 28, 2);

    ctx.font = "bold 28px Courier New, monospace";
    ctx.textAlign = "center";
    const lines = this.text.split("\n");
    lines.forEach((line, i) => ctx.fillText(line, W / 2, 96 + i * 34));

    if (this.stamp) {
      ctx.save();
      ctx.translate(W / 2, H - 70);
      ctx.rotate(-0.25);
      ctx.strokeStyle = this.stamp === "DONE" ? "#2b8a3e" : "#c92a2a";
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = 5;
      ctx.strokeRect(-90, -28, 180, 56);
      ctx.font = "bold 34px Courier New, monospace";
      ctx.textBaseline = "middle";
      ctx.fillText(this.stamp, 0, 2);
      ctx.restore();
    } else {
      ctx.font = "bold 16px Courier New, monospace";
      ctx.fillText(`REPLY WITHIN ${Math.max(0, Math.ceil(remaining))}s`, W / 2, H - 30);
    }
    this.texture.needsUpdate = true;
  }
}

const FAX_DEADLINE_DISPLAY = 12;
