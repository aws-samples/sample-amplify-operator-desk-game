import { ShaderMaterial } from "three";

export interface Weather {
  /** Open-Meteo / WMO weather code. */
  code: number;
  isDay: boolean;
  cloudCover: number; // 0..100
  temperatureC: number;
  summary: string;
  /** Where the reading came from, for the label. */
  source: "live" | "default";
}

export const DEFAULT_WEATHER: Weather = {
  code: 0,
  isDay: false,
  cloudCover: 20,
  temperatureC: 12,
  summary: "Clear",
  source: "default",
};

export function describeWeather(code: number): string {
  if (code === 0) return "Clear";
  if (code <= 2) return "Partly cloudy";
  if (code === 3) return "Overcast";
  if (code === 45 || code === 48) return "Fog";
  if (code >= 51 && code <= 57) return "Drizzle";
  if (code >= 61 && code <= 67) return "Rain";
  if (code >= 71 && code <= 77) return "Snow";
  if (code >= 80 && code <= 82) return "Rain showers";
  if (code === 85 || code === 86) return "Snow showers";
  if (code >= 95) return "Thunderstorm";
  return "Cloudy";
}

function position(timeoutMs: number): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) {
      reject(new Error("no geolocation"));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: false,
      timeout: timeoutMs,
      maximumAge: 30 * 60 * 1000,
    });
  });
}

/**
 * The real weather where the player is, from Open-Meteo (no API key).
 * Coordinates are rounded to ~10 km before they leave the browser.
 */
export async function fetchLocalWeather(): Promise<Weather> {
  const pos = await position(8000);
  const lat = pos.coords.latitude.toFixed(1);
  const lon = pos.coords.longitude.toFixed(1);
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}` +
    `&current=weather_code,is_day,cloud_cover,temperature_2m`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`weather ${res.status}`);
  const body = (await res.json()) as {
    current?: {
      weather_code?: number;
      is_day?: number;
      cloud_cover?: number;
      temperature_2m?: number;
    };
  };
  const c = body.current ?? {};
  const code = Number(c.weather_code ?? 0);
  return {
    code,
    isDay: c.is_day === 1,
    cloudCover: Number(c.cloud_cover ?? 0),
    temperatureC: Number(c.temperature_2m ?? 0),
    summary: describeWeather(code),
    source: "live",
  };
}

/** Procedural city view: sky, clouds, skyline, rain, snow, fog, lightning. */
export function createWindowMaterial(): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uDay: { value: 0 },
      uCloud: { value: 0.2 },
      uRain: { value: 0 },
      uSnow: { value: 0 },
      uFog: { value: 0 },
      uFlash: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uDay, uCloud, uRain, uSnow, uFog, uFlash;
      varying vec2 vUv;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
      }
      float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.0; a *= 0.5; } return v; }
      void main() {
        vec2 uv = vUv;
        vec3 dayTop = vec3(0.32, 0.55, 0.85), dayBot = vec3(0.7, 0.82, 0.92);
        vec3 nightTop = vec3(0.01, 0.015, 0.05), nightBot = vec3(0.08, 0.07, 0.14);
        vec3 col = mix(mix(nightBot, nightTop, uv.y), mix(dayBot, dayTop, uv.y), uDay);
        // Clouds drift right.
        float c = fbm(vec2(uv.x * 3.0 - uTime * 0.02, uv.y * 4.0));
        float cover = smoothstep(1.0 - uCloud, 1.0 - uCloud + 0.35, c);
        vec3 cloudCol = mix(vec3(0.12, 0.12, 0.16), vec3(0.85, 0.87, 0.9), uDay);
        cloudCol = mix(cloudCol, cloudCol * 0.55, max(uRain, uSnow));
        col = mix(col, cloudCol, cover * 0.9);
        // Stars on clear nights.
        col += step(0.995, hash(floor(uv * vec2(140.0, 100.0)))) * (1.0 - uDay) * (1.0 - cover) * smoothstep(0.4, 0.8, uv.y);
        // Skyline with lit windows at night.
        float bx = floor(uv.x * 14.0);
        float bh = 0.12 + hash(vec2(bx, 3.0)) * 0.3;
        if (uv.y < bh) {
          vec3 bcol = mix(vec3(0.03, 0.03, 0.05), vec3(0.32, 0.34, 0.4), uDay);
          vec2 w = fract(uv * vec2(14.0 * 4.0, 60.0));
          vec2 wid = floor(uv * vec2(14.0 * 4.0, 60.0));
          float lit = step(0.55, hash(wid)) * step(0.25, w.x) * step(w.x, 0.75) * step(0.3, w.y) * step(w.y, 0.8);
          bcol += lit * vec3(1.0, 0.8, 0.45) * (1.0 - uDay) * 0.9;
          col = bcol;
        }
        // Rain streaks.
        vec2 r = vec2(uv.x * 80.0 + uv.y * 8.0, uv.y * 6.0 + uTime * 4.0);
        float drop = step(0.93, hash(floor(r))) * smoothstep(0.0, 0.6, fract(r.y)) * (1.0 - fract(r.y));
        col = mix(col, vec3(0.7, 0.75, 0.85), drop * uRain * 0.7);
        // Snow.
        for (int i = 0; i < 2; i++) {
          float fi = float(i);
          vec2 s = uv * vec2(24.0, 16.0) * (1.0 + fi * 0.6) + vec2(sin(uTime * 0.6 + uv.y * 7.0 + fi) * 0.4, uTime * (0.6 + fi * 0.3));
          vec2 cell = fract(s) - 0.5;
          float flake = step(0.8, hash(floor(s) + fi * 7.0)) * smoothstep(0.12, 0.02, length(cell));
          col = mix(col, vec3(0.95), flake * uSnow);
        }
        // Fog and lightning.
        col = mix(col, mix(vec3(0.15, 0.15, 0.18), vec3(0.7, 0.72, 0.75), uDay), uFog * 0.7);
        col += uFlash * vec3(0.8, 0.85, 1.0);
        // Rain on the glass.
        float glass = step(0.985, hash(floor(uv * vec2(50.0, 40.0)))) * uRain;
        col += glass * 0.15;
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export function applyWeather(mat: ShaderMaterial, w: Weather): void {
  const u = mat.uniforms;
  const code = w.code;
  u.uDay.value = w.isDay ? 1 : 0;
  u.uCloud.value = Math.min(1, w.cloudCover / 100);
  u.uRain.value = (code >= 51 && code <= 67) || (code >= 80 && code <= 82) || code >= 95 ? 1 : 0;
  u.uSnow.value = (code >= 71 && code <= 77) || code === 85 || code === 86 ? 1 : 0;
  u.uFog.value = code === 45 || code === 48 ? 1 : 0;
}

export function isStorm(w: Weather): boolean {
  return w.code >= 95;
}
