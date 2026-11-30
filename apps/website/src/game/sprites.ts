import { CanvasTexture, NearestFilter, SRGBColorSpace } from "three";

// Pixel maps: one character per pixel, '.' is transparent.
const PALETTE: Record<string, string> = {
  k: "#0b0b12",
  w: "#f4f1e8",
  s: "#c7ccd6",
  S: "#6b7387",
  r: "#d23b3b",
  R: "#8a1f2a",
  y: "#f2c641",
  o: "#e5862d",
  g: "#5fd068",
  G: "#2e7d43",
  b: "#7a4b2a",
  B: "#e8e0c8",
  p: "#f4a6c6",
  P: "#8e4fbf",
  c: "#f1c39a",
  e: "#ff3355",
  u: "#3f6fd8",
  n: "#4a4a5a",
  m: "#2b2b38",
};

export const SPRITES = {
  hero0: [
    "....rr......",
    "...ssss.....",
    "..ssSSss....",
    "..sSkkSs....",
    "..ssssss....",
    "...cccc.....",
    "..uuuuuu.s..",
    ".cuuyyuucs..",
    ".cuuuuuu.s..",
    "..uuuuuu.s..",
    "..SS..SS....",
    "..kk..kk....",
  ],
  hero1: [
    "....rr......",
    "...ssss.....",
    "..ssSSss....",
    "..sSkkSs....",
    "..ssssss....",
    "...cccc.....",
    "..uuuuuu.s..",
    ".cuuyyuucs..",
    ".cuuuuuu.s..",
    "..uuuuuu.s..",
    "...SSSS.....",
    "..kk...kk...",
  ],
  heroCrown: ["...y.y.y....", "...yyyyy...."],
  slime0: [
    "............",
    "............",
    "....gggg....",
    "...gggggg...",
    "..ggwkggwk..",
    "..ggkkggkk..",
    ".gggggggggg.",
    ".gGGGGGGGGg.",
  ],
  slime1: [
    "............",
    "....gggg....",
    "...gggggg...",
    "..ggwkggwk..",
    "..ggkkggkk..",
    "..gggggggg..",
    "..gGGGGGGg..",
    "............",
  ],
  skeleton: [
    "...BBBB.....",
    "..BBBBBB....",
    "..BkBBkB....",
    "..BBBBBB....",
    "...BkkB.....",
    "....BB......",
    "..BBBBBB....",
    ".B.BBBB.B...",
    ".B..BB..B...",
    "....BB......",
    "...B..B.....",
    "..BB..BB....",
  ],
  bones: [
    "............",
    "............",
    "............",
    "............",
    "............",
    "............",
    "............",
    "............",
    "............",
    "...BBBB.....",
    ".B.BkkB.BB..",
    "BBBBBBBBBBB.",
  ],
  grave: [
    "............",
    "............",
    "............",
    "....nnnn....",
    "...nnnnnn...",
    "...nnmmnn...",
    "...nmnnmn...",
    "...nnmmnn...",
    "...nnnnnn...",
    "...nnnnnn...",
    "..bbbbbbbb..",
    ".bbbbbbbbbb.",
  ],
  bat0: [
    "P..........P",
    "PP...PP...PP",
    ".PPPPPPPPPP.",
    "..PPekkeP...",
    "....PPPP....",
    "............",
  ],
  bat1: [
    "............",
    ".....PP.....",
    "..PPPPPPPP..",
    ".PPPekkePPP.",
    "PP..PPPP..PP",
    "P..........P",
  ],
  boss: [
    "....y.y.y.y.y...",
    "....yyyyyyyyy...",
    ".b..RRRRRRRRR.b.",
    ".bbRRRRRRRRRRbb.",
    "..RRwkRRRRwkRR..",
    "..RRkkRRRRkkRR..",
    "..RRRRRRRRRRRR..",
    "..RRRwwwwwwRRR..",
    "..RRRwkwkwkRRR..",
    ".RRRRRRRRRRRRRR.",
    "RRRRRRRRRRRRRRRR",
    "RR.RRRRRRRRRR.RR",
    "RR.RRRRRRRRRR.RR",
    "...RRRR..RRRR...",
    "...kkkk..kkkk...",
  ],
  princess: [
    "...y.y.y....",
    "...yyyyy....",
    "..yyyyyyy...",
    "..ycccccy...",
    "..ckckckc...",
    "..yccrccy...",
    "..ypppppy...",
    "..ppppppp...",
    ".cppppppppc.",
    "..ppppppp...",
    ".ppppppppp..",
    "ppppppppppp.",
  ],
  crown: ["y..y..y.", "yy.yy.yy", "yyyyyyyy", "yryyuyry", "yyyyyyyy"],
  stoneTop: [
    "gggggggg",
    "GgGGgGGg",
    "nnnmnnnn",
    "nnnmnnnn",
    "mmmmmmmm",
    "nmnnnnmn",
    "nmnnnnmn",
    "mmmmmmmm",
  ],
  stone: [
    "nnnmnnnn",
    "nnnmnnnn",
    "nnnmnnnn",
    "mmmmmmmm",
    "nmnnnnmn",
    "nmnnnnmn",
    "nmnnnnmn",
    "mmmmmmmm",
  ],
  secretShown: [
    "P.P.P.P.",
    "........",
    "P..PP..P",
    "...PP...",
    "P.PPPP.P",
    "...PP...",
    "P......P",
    ".P.P.P.P",
  ],
  door: [
    "bbbbbbbb",
    "boooooob",
    "boyyyyob",
    "boyyyyob",
    "boyyyyob",
    "boooooob",
    "boooooob",
    "bbbbbbbb",
  ],
  gate: [
    "SkSkSkSk",
    "SkSkSkSk",
    "SSSSSSSS",
    "SkSkSkSk",
    "SkSkSkSk",
    "SkSkSkSk",
    "SSSSSSSS",
    "SkSkSkSk",
  ],
} as const;

export type SpriteName = keyof typeof SPRITES;

const cache = new Map<SpriteName, CanvasTexture>();

export function spriteTexture(name: SpriteName): CanvasTexture {
  const hit = cache.get(name);
  if (hit) return hit;
  const rows = SPRITES[name];
  const w = Math.max(...rows.map((r) => r.length));
  const h = rows.length;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  rows.forEach((row, y) => {
    row.split("").forEach((ch, x) => {
      const color = PALETTE[ch];
      if (!color) return;
      ctx.fillStyle = color;
      ctx.fillRect(x, y, 1, 1);
    });
  });
  const tex = new CanvasTexture(canvas);
  tex.magFilter = NearestFilter;
  tex.minFilter = NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = SRGBColorSpace;
  cache.set(name, tex);
  return tex;
}
