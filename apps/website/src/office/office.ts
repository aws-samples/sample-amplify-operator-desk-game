import {
  AmbientLight,
  BackSide,
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  PointLight,
  RepeatWrapping,
  Scene,
  SpotLight,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  ConeGeometry,
  type Texture,
} from "three";
import { createCrtMaterial, type CrtScreen, crtScreenGeometry } from "./crt.ts";
import { createWindowMaterial } from "./weather.ts";

export const DESK_Y = 0.74;

function std(color: string, roughness = 0.8, metalness = 0): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness, metalness });
}

function box(w: number, h: number, d: number, mat: MeshStandardMaterial): Mesh {
  const m = new Mesh(new BoxGeometry(w, h, d), mat);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}

function canvasTexture(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void,
): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function woodTexture(): CanvasTexture {
  const t = canvasTexture(512, 256, (ctx) => {
    ctx.fillStyle = "#5a3a22";
    ctx.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 90; i++) {
      ctx.strokeStyle = `rgba(${30 + Math.random() * 30},${15 + Math.random() * 15},5,${0.15 + Math.random() * 0.25})`;
      ctx.lineWidth = 1 + Math.random() * 2;
      const y = Math.random() * 256;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= 512; x += 32) ctx.lineTo(x, y + Math.sin(x * 0.02 + i) * 4);
      ctx.stroke();
    }
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

function wallpaperTexture(): CanvasTexture {
  const t = canvasTexture(256, 256, (ctx) => {
    ctx.fillStyle = "#3d3a2c";
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = "#47432f";
    for (let x = 0; x < 256; x += 32) ctx.fillRect(x, 0, 12, 256);
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(6, 3);
  return t;
}

function carpetTexture(): CanvasTexture {
  const t = canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = "#2a2f3a";
    ctx.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1600; i++) {
      ctx.fillStyle = `rgba(${Math.random() * 80},${Math.random() * 80},${90 + Math.random() * 60},0.25)`;
      ctx.fillRect(Math.random() * 128, Math.random() * 128, 1, 1);
    }
  });
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(8, 8);
  return t;
}

function posterTexture(): CanvasTexture {
  return canvasTexture(256, 360, (ctx) => {
    ctx.fillStyle = "#1c2a4a";
    ctx.fillRect(0, 0, 256, 360);
    ctx.fillStyle = "#f2c641";
    ctx.font = "bold 30px Courier New, monospace";
    ctx.textAlign = "center";
    ctx.fillText("EMPLOYEE", 128, 52);
    ctx.fillText("OF THE", 128, 86);
    ctx.fillText("MONTH", 128, 120);
    ctx.fillStyle = "#7ed6a0";
    ctx.fillRect(68, 150, 120, 120);
    ctx.fillStyle = "#0b0b12";
    ctx.fillRect(98, 190, 16, 16);
    ctx.fillRect(142, 190, 16, 16);
    ctx.fillRect(98, 232, 60, 10);
    ctx.fillStyle = "#f4f1e8";
    ctx.font = "bold 22px Courier New, monospace";
    ctx.fillText("THE SLIME", 128, 310);
    ctx.font = "16px Courier New, monospace";
    ctx.fillText("OCTOBER 1986", 128, 340);
  });
}

export interface Office {
  scene: Scene;
  screen: CrtScreen;
  crtLight: PointLight;
  lamp: SpotLight;
  windowMat: ReturnType<typeof createWindowMaterial>;
  windowLight: DirectionalLight;
  panelAnchor: Group;
  faxAnchor: Group;
  ledMat: MeshStandardMaterial;
}

export function buildOffice(screenTexture: Texture, screenRes: Vector2): Office {
  const scene = new Scene();
  scene.background = new Color("#07080c");

  // Room shell.
  const room = new Mesh(
    new BoxGeometry(4, 2.8, 4),
    new MeshStandardMaterial({ map: wallpaperTexture(), roughness: 0.95, side: BackSide }),
  );
  room.position.set(0, 1.4, 0.6);
  room.receiveShadow = true;
  scene.add(room);
  const floor = new Mesh(
    new PlaneGeometry(4, 4),
    new MeshStandardMaterial({ map: carpetTexture(), roughness: 1 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0.001, 0.6);
  floor.receiveShadow = true;
  scene.add(floor);

  // Window on the back wall.
  const backZ = -1.4;
  const windowMat = createWindowMaterial();
  const windowPane = new Mesh(new PlaneGeometry(1.1, 0.8), windowMat);
  windowPane.position.set(-0.7, 1.55, backZ + 0.01);
  scene.add(windowPane);
  const frameMat = std("#d8d2c2", 0.6);
  const frame = new Group();
  for (const [w, h, x, y] of [
    [1.2, 0.05, 0, 0.425],
    [1.2, 0.05, 0, -0.425],
    [0.05, 0.9, -0.575, 0],
    [0.05, 0.9, 0.575, 0],
    [0.03, 0.8, 0, 0],
    [1.1, 0.03, 0, 0],
  ] as const) {
    const bar = box(w, h, 0.04, frameMat);
    bar.position.set(x, y, 0);
    frame.add(bar);
  }
  const sill = box(1.3, 0.03, 0.12, frameMat);
  sill.position.set(0, -0.46, 0.05);
  frame.add(sill);
  frame.position.copy(windowPane.position).setZ(backZ + 0.03);
  scene.add(frame);
  // Blinds, half drawn.
  const slatMat = std("#cfc6ae", 0.7);
  for (let i = 0; i < 6; i++) {
    const slat = box(1.1, 0.012, 0.035, slatMat);
    slat.rotation.x = 0.5;
    slat.position.set(-0.7, 1.93 - i * 0.035, backZ + 0.06);
    scene.add(slat);
  }

  const poster = new Mesh(
    new PlaneGeometry(0.36, 0.5),
    new MeshStandardMaterial({ map: posterTexture(), roughness: 0.6 }),
  );
  poster.position.set(0.75, 1.55, backZ + 0.01);
  scene.add(poster);

  // Desk.
  const wood = new MeshStandardMaterial({ map: woodTexture(), roughness: 0.55 });
  const top = box(1.8, 0.05, 0.9, wood);
  top.position.set(0, DESK_Y - 0.025, -0.05);
  scene.add(top);
  const legMat = std("#2b2118", 0.7);
  for (const [x, z] of [
    [-0.85, -0.45],
    [0.85, -0.45],
    [-0.85, 0.35],
    [0.85, 0.35],
  ] as const) {
    const leg = box(0.06, DESK_Y - 0.05, 0.06, legMat);
    leg.position.set(x, (DESK_Y - 0.05) / 2, z);
    scene.add(leg);
  }
  const modesty = box(1.7, 0.4, 0.02, legMat);
  modesty.position.set(0, 0.5, -0.46);
  scene.add(modesty);

  // CRT monitor: beige 1980s plastic.
  const beige = std("#cdbf9f", 0.55);
  const darkBeige = std("#a8997a", 0.6);
  const crt = new Group();
  const shell = box(0.62, 0.5, 0.3, beige);
  shell.position.set(0, 0.25, 0);
  crt.add(shell);
  const tube = box(0.48, 0.38, 0.26, darkBeige);
  tube.position.set(0, 0.25, -0.26);
  crt.add(tube);
  const stand = box(0.34, 0.03, 0.28, darkBeige);
  stand.position.set(0, -0.015, -0.05);
  crt.add(stand);
  const bezel = box(0.52, 0.4, 0.02, std("#1b1b1f", 0.4));
  bezel.position.set(0, 0.27, 0.15);
  crt.add(bezel);
  const screen = new Mesh(
    crtScreenGeometry(0.48, 0.36, 0.012),
    createCrtMaterial(screenTexture, screenRes),
  );
  screen.position.set(0, 0.27, 0.161);
  crt.add(screen);
  const badge = box(0.08, 0.015, 0.005, std("#6b5f45", 0.4, 0.4));
  badge.position.set(-0.2, 0.035, 0.152);
  crt.add(badge);
  const ledMat = new MeshStandardMaterial({
    color: "#1a3a1a",
    emissive: "#2bff5a",
    emissiveIntensity: 0,
  });
  const led = new Mesh(new CylinderGeometry(0.006, 0.006, 0.006, 12), ledMat);
  led.rotation.x = Math.PI / 2;
  led.position.set(0.22, 0.035, 0.152);
  crt.add(led);
  crt.position.set(0, DESK_Y + 0.03, -0.25);
  scene.add(crt);

  // Control panel and fax anchors (filled in by panel.ts / fax.ts).
  const panelAnchor = new Group();
  panelAnchor.position.set(0, DESK_Y, 0.2);
  scene.add(panelAnchor);
  const faxAnchor = new Group();
  faxAnchor.position.set(0.68, DESK_Y, -0.3);
  faxAnchor.rotation.y = -0.55;
  scene.add(faxAnchor);

  // Desk lamp, left: a banker's-style arm with a shade pointing at the panel.
  const lampGroup = new Group();
  const metal = std("#2f5d50", 0.35, 0.5);
  const base = new Mesh(new CylinderGeometry(0.07, 0.08, 0.02, 24), metal);
  base.position.y = 0.01;
  const post = new Mesh(new CylinderGeometry(0.008, 0.008, 0.36, 8), metal);
  post.position.y = 0.19;
  const arm = new Mesh(new CylinderGeometry(0.007, 0.007, 0.2, 8), metal);
  arm.rotation.z = Math.PI / 2;
  arm.position.set(0.1, 0.37, 0);
  const shade = new Mesh(new ConeGeometry(0.075, 0.11, 24, 1, true), metal);
  shade.material.side = 2;
  shade.position.set(0.2, 0.33, 0);
  shade.rotation.z = -0.35;
  const bulb = new Mesh(
    new CylinderGeometry(0.03, 0.03, 0.006, 16),
    new MeshStandardMaterial({ emissive: "#ffd9a0", emissiveIntensity: 2.5, color: "#000" }),
  );
  bulb.position.set(0.215, 0.285, 0);
  bulb.rotation.z = -0.35;
  lampGroup.add(base, post, arm, shade, bulb);
  lampGroup.position.set(-0.75, DESK_Y, -0.25);
  setShadows(lampGroup);
  shade.castShadow = false;
  bulb.castShadow = false;
  scene.add(lampGroup);

  const lamp = new SpotLight("#ffcf8a", 1.6, 2.2, 0.9, 0.7, 1.6);
  lamp.position.set(-0.53, DESK_Y + 0.27, -0.25);
  lamp.target.position.set(-0.1, DESK_Y, 0.2);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(1024, 1024);
  lamp.shadow.bias = -0.0005;
  scene.add(lamp, lamp.target);

  // Desk clutter.
  const mug = new Group();
  const mugBody = new Mesh(new CylinderGeometry(0.035, 0.032, 0.09, 20), std("#a83a32", 0.4));
  mugBody.position.y = 0.045;
  const handle = new Mesh(new TorusGeometry(0.022, 0.006, 8, 16), std("#a83a32", 0.4));
  handle.position.set(0.04, 0.05, 0);
  mug.add(mugBody, handle);
  mug.position.set(-0.55, DESK_Y, 0.22);
  scene.add(mug);
  const paperMat = std("#ece6d6", 0.9);
  for (let i = 0; i < 4; i++) {
    const p = box(0.21, 0.002, 0.29, paperMat);
    p.position.set(-0.42 + Math.random() * 0.02, DESK_Y + 0.001 + i * 0.002, -0.05);
    p.rotation.y = 0.2 + (Math.random() - 0.5) * 0.2;
    scene.add(p);
  }
  const noteMat = std("#f5e66b", 0.9);
  const note = box(0.06, 0.001, 0.06, noteMat);
  note.position.set(0.27, DESK_Y + 0.03 + 0.47, -0.25 + 0.151);
  note.rotation.set(Math.PI / 2, 0, 0.12);
  scene.add(note);

  // Lighting.
  scene.add(new AmbientLight("#5a6380", 0.35));
  const crtLight = new PointLight("#7fd6ff", 0.8, 1.8, 1.5);
  crtLight.position.set(0, DESK_Y + 0.3, 0.15);
  scene.add(crtLight);
  const windowLight = new DirectionalLight("#8aa0d0", 0.25);
  windowLight.position.set(-0.7, 1.6, backZ);
  windowLight.target.position.set(0, DESK_Y, 0.2);
  scene.add(windowLight, windowLight.target);

  return { scene, screen, crtLight, lamp, windowMat, windowLight, panelAnchor, faxAnchor, ledMat };
}

export function setShadows(obj: Object3D): void {
  obj.traverse((o) => {
    if (o instanceof Mesh) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
}
