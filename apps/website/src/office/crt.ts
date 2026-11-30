import { Mesh, PlaneGeometry, ShaderMaterial, type Texture, Vector2 } from "three";

/** A slightly bulged screen surface, so desk light glints across it. */
export function crtScreenGeometry(w: number, h: number, bulge: number): PlaneGeometry {
  const geo = new PlaneGeometry(w, h, 24, 18);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (w / 2);
    const y = pos.getY(i) / (h / 2);
    pos.setZ(i, bulge * (1 - (x * x + y * y) / 2));
  }
  geo.computeVertexNormals();
  return geo;
}

export function createCrtMaterial(screen: Texture, resolution: Vector2): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTex: { value: screen },
      uRes: { value: resolution },
      uTime: { value: 0 },
      uFx: { value: 1 },
      uPower: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uTex;
      uniform vec2 uRes;
      uniform float uTime;
      uniform float uFx;
      uniform float uPower;
      varying vec2 vUv;

      vec2 curve(vec2 uv) {
        uv = uv * 2.0 - 1.0;
        vec2 off = abs(uv.yx) / vec2(4.5, 3.6);
        uv = uv + uv * off * off;
        return uv * 0.5 + 0.5;
      }

      void main() {
        vec2 uv = mix(vUv, curve(vUv), uFx);
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
          gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);
          return;
        }

        // Chromatic fringe and a cheap 4-tap glow.
        float ca = 0.0012 * uFx;
        vec3 col;
        col.r = texture2D(uTex, uv + vec2(ca, 0.0)).r;
        col.g = texture2D(uTex, uv).g;
        col.b = texture2D(uTex, uv - vec2(ca, 0.0)).b;
        vec2 px = 1.5 / uRes;
        vec3 glow = texture2D(uTex, uv + vec2(px.x, 0.0)).rgb + texture2D(uTex, uv - vec2(px.x, 0.0)).rgb
                  + texture2D(uTex, uv + vec2(0.0, px.y)).rgb + texture2D(uTex, uv - vec2(0.0, px.y)).rgb;
        col += glow * 0.08 * uFx;

        // Scanlines, one per game pixel row, plus a slow rolling bar.
        float scan = 0.5 + 0.5 * sin(uv.y * uRes.y * 6.28318);
        col *= mix(1.0, 0.72 + 0.28 * scan, uFx);
        float roll = smoothstep(0.0, 0.04, abs(fract(uv.y * 0.5 - uTime * 0.07) - 0.5));
        col *= mix(1.0, 0.94 + 0.06 * roll, uFx);

        // Aperture grille.
        float m = mod(gl_FragCoord.x, 3.0);
        vec3 mask = vec3(m < 1.0 ? 1.0 : 0.82, (m >= 1.0 && m < 2.0) ? 1.0 : 0.82, m >= 2.0 ? 1.0 : 0.82);
        col *= mix(vec3(1.0), mask, uFx * 0.6);

        // Vignette and flicker.
        vec2 v = uv * (1.0 - uv.yx);
        col *= mix(1.0, pow(v.x * v.y * 18.0, 0.22), uFx);
        col *= 1.0 + 0.015 * sin(uTime * 120.0) * uFx;

        // Power-on: a bright line that opens into the picture.
        float open = smoothstep(0.0, 1.0, uPower);
        float band = step(abs(uv.y - 0.5), 0.5 * open + 0.003);
        col = col * band * open + vec3(0.6, 0.9, 1.0) * (1.0 - open) * step(abs(uv.y - 0.5), 0.004);

        gl_FragColor = vec4(col * 1.25, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

export type CrtScreen = Mesh<PlaneGeometry, ShaderMaterial>;
