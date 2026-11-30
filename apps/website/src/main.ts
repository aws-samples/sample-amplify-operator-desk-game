import "./style.css";
import {
  ACESFilmicToneMapping,
  Color,
  PCFShadowMap,
  PerspectiveCamera,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { ChipAudio } from "./audio.ts";
import { isNight } from "./game/dials.ts";
import { Sim } from "./game/sim.ts";
import { GameView, SCREEN_H, SCREEN_W } from "./game/view.ts";
import { FaxMachine } from "./office/fax.ts";
import { buildOffice } from "./office/office.ts";
import { Panel } from "./office/panel.ts";
import {
  applyWeather,
  DEFAULT_WEATHER,
  fetchLocalWeather,
  isStorm,
  type Weather,
} from "./office/weather.ts";
import { Hud } from "./ui.ts";

const root = document.querySelector<HTMLDivElement>("#app")!;

const renderer = new WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = SRGBColorSpace;
renderer.toneMapping = ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = PCFShadowMap;
renderer.domElement.setAttribute(
  "aria-label",
  "A 1980s office desk with a CRT monitor and a control panel",
);
root.append(renderer.domElement);

const camera = new PerspectiveCamera(38, 1, 0.01, 20);
const lookAt = new Vector3(0, 0.9, -0.12);
const baseCam = new Vector3(0, 1.4, 1.38);

const sim = new Sim();
const view = new GameView(sim);
const office = buildOffice(view.target.texture, new Vector2(SCREEN_W, SCREEN_H));
const fax = new FaxMachine(office.faxAnchor);
const audio = new ChipAudio();
const hud = new Hud(root);

let weather: Weather = DEFAULT_WEATHER;
let weatherRequested = false;
let power = 0;
let fx = 1;

function requestWeather(): void {
  if (weatherRequested) return;
  weatherRequested = true;
  hud.setWeather("Window: looking outside…");
  fetchLocalWeather()
    .then((w) => {
      weather = w;
      applyWeather(office.windowMat, w);
      hud.setWeather(`Window: ${w.summary}, ${Math.round(w.temperatureC)}°C where you are`);
    })
    .catch(() => {
      hud.setWeather("Window: location off, so it's a clear night");
    });
}
applyWeather(office.windowMat, weather);

let lastKnobSound = 0;
const panel = new Panel(office.panelAnchor, camera, renderer.domElement, sim.dials, {
  onInteract() {
    audio.unlock();
    requestWeather();
  },
  onChange(id) {
    view.showDial(id);
    if (id === "tempo") audio.tempo = sim.dials.tempo;
    const now = performance.now();
    if (now - lastKnobSound > 45) {
      audio.sfx("knob");
      lastKnobSound = now;
    }
  },
  onTurn() {
    sim.recordTurn();
  },
  onToggle(id, on) {
    audio.sfx("click");
    if (id === "music") {
      sim.dials.music = on;
      audio.setMusic(on);
    }
    if (id === "fx") fx = on ? 1 : 0;
  },
  onBoss() {
    return pressBigRedButton();
  },
});

function pressBigRedButton(): boolean {
  audio.unlock();
  requestWeather();
  if (sim.status !== "playing") {
    sim.start();
    panel.sync();
    audio.tempo = sim.dials.tempo;
    fax.clear();
    audio.sfx("faxOk");
    return true;
  }
  if (sim.dropBoss()) {
    sim.recordTurn();
    view.banner("BOSS INCOMING!", 1.6);
    view.kick(1);
    audio.sfx("boss");
    return true;
  }
  audio.sfx("click");
  return false;
}

const STEERING_KEYS = new Set([
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "ArrowUp",
  "ArrowDown",
  "ArrowLeft",
  "ArrowRight",
]);

window.addEventListener("keydown", (e) => {
  if (hud.isTyping) return;
  if (STEERING_KEYS.has(e.code)) {
    e.preventDefault();
    hud.flash("You can't steer the hero. Use the knobs and sliders on the panel.");
    return;
  }
  if (e.code === "Space" || e.code === "Enter") {
    e.preventDefault();
    pressBigRedButton();
  }
});

hud.setOnStart(() => {
  if (sim.status !== "playing") pressBigRedButton();
});
hud.showIntroIfNew();

// Dev server only (stripped from production builds): lets browser tests reach the game.
if (import.meta.env.DEV) Object.assign(window, { __dungeon: { sim, hud } });

function handleEvents(): void {
  for (const e of sim.drainEvents()) {
    switch (e.type) {
      case "jump":
        audio.sfx("jump");
        break;
      case "stomp":
        audio.sfx("stomp");
        if (e.kind === "boss") view.kick(0.6);
        break;
      case "swat":
        audio.sfx("stomp");
        view.kick(0.15);
        break;
      case "hurt":
        audio.sfx("hurt");
        view.kick(0.3, 0.4);
        break;
      case "death":
        audio.sfx("death");
        view.banner(e.reason === "pit" ? "OOPS." : "OUCH.", 1.2);
        break;
      case "fax":
        fax.print(e.text);
        hud.announceFax(e.text);
        audio.sfx("fax");
        break;
      case "fax-resolved":
        fax.resolve(e.ok);
        audio.sfx(e.ok ? "faxOk" : "faxBad");
        break;
      case "boss-defeated":
        view.banner("BOSS DOWN!", 1.4);
        break;
      case "crown":
        audio.sfx("crown");
        view.banner("GOT THE CROWN", 1.4);
        break;
      case "won":
        audio.sfx("win");
        fax.clear();
        hud.showWin(sim.turns, sim.elapsed);
        break;
      case "quit":
        audio.sfx("quit");
        fax.clear();
        break;
      case "boss-drop":
        break;
    }
  }
}

function resize(): void {
  const w = root.clientWidth;
  const h = root.clientHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // Narrow screens: step back so the whole desk fits.
  const back = Math.max(0, 1.5 - camera.aspect) * 0.75;
  baseCam.set(0, 1.4 + back * 0.35, 1.38 + back);
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
resize();

const mouse = new Vector2();
window.addEventListener("pointermove", (e) => {
  mouse.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
});

const crtTint = new Color();
let flashTimer = 0;
let last = performance.now();
let elapsed = 0;

function frame(now: number): void {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  elapsed += dt;

  sim.update(dt);
  handleEvents();
  view.render(renderer, dt);

  // CRT power-on, FX toggle and glow on the desk.
  power = Math.min(1, power + dt * 0.8);
  const crt = office.screen.material.uniforms;
  crt.uTime.value = elapsed;
  crt.uPower.value = power;
  crt.uFx.value += (fx - crt.uFx.value) * Math.min(1, dt * 8);
  crtTint.set(isNight(sim.dials.hour) ? "#6f8cff" : "#a9e3ff");
  office.crtLight.color.copy(crtTint);
  office.crtLight.intensity =
    power * (0.7 + 0.05 * Math.sin(elapsed * 50)) * (0.6 + sim.dials.torch * 0.5);
  office.ledMat.emissiveIntensity = power * 2;

  // Window weather, with lightning in a storm.
  const win = office.windowMat.uniforms;
  win.uTime.value = elapsed;
  if (isStorm(weather) && Math.random() < dt * 0.15) flashTimer = 0.25;
  flashTimer = Math.max(0, flashTimer - dt);
  win.uFlash.value = flashTimer > 0 ? (Math.floor(flashTimer * 40) % 2 ? 1 : 0.3) : 0;
  office.windowLight.intensity = (weather.isDay ? 0.6 : 0.15) + win.uFlash.value * 2;

  fax.update(dt, sim.fax?.remaining ?? null);
  panel.update(
    dt,
    sim.status !== "playing" ||
      (sim.bossCooldown <= 0 && !sim.enemies.some((e) => e.kind === "boss")),
  );

  // A little head movement, paused while the operator holds a control.
  if (!panel.dragging) {
    camera.position.x += (baseCam.x + mouse.x * 0.04 - camera.position.x) * Math.min(1, dt * 3);
    camera.position.y += (baseCam.y - mouse.y * 0.025 - camera.position.y) * Math.min(1, dt * 3);
  }
  camera.position.z = baseCam.z;
  camera.lookAt(lookAt);

  renderer.render(office.scene, camera);
  requestAnimationFrame(frame);
}
camera.position.copy(baseCam);
requestAnimationFrame(frame);
