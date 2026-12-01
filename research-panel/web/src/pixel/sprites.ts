/**
 * Pixel-art drawn from character maps — no image assets.
 * Each agent gets a 16×20 character tinted with its sprite colors plus an accessory.
 */
import type { Sprite } from "../api/types";

export type Palette = Record<string, string>;
export type PixelMap = string[];

export const OUTLINE = "#1a1530";

export function shade(hex: string, amount: number): string {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  const f = (c: number) => clamp(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount);
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
}

export function drawMap(ctx: CanvasRenderingContext2D, map: PixelMap, palette: Palette, ox = 0, oy = 0) {
  for (let y = 0; y < map.length; y++) {
    const row = map[y];
    for (let x = 0; x < row.length; x++) {
      const color = palette[row[x]];
      if (color) {
        ctx.fillStyle = color;
        ctx.fillRect(ox + x, oy + y, 1, 1);
      }
    }
  }
}

// ---------------------------------------------------------------- character
// 16 wide; rows 0-1 are headroom for hats and bulbs.
const HEAD: PixelMap = [
  "................",
  "................",
  "....KKKKKKKK....",
  "...KHHHHHHHHK...",
  "..KHHHHHHHHHHK..",
  "..KHHSSSSSSHHK..",
  "..KHSSSSSSSSHK..",
  "..KSSESSSSESSK..",
  "..KSSSSSSSSSSK..",
  "..KsSSSKKSSSsK..",
  "...KsSSSSSSsK...",
  "....KKSSSSKK....",
];
const BLINK_ROW = "..KSSKSSSSKSSK..";

const BODY_IDLE: PixelMap = [
  "..KKTTTTTTTTKK..",
  ".KTTTTTTTTTTTTK.",
  ".KTKTTTTTTTTKTK.",
  ".KSKttttttttKSK.",
  "..KKPPPPPPPPKK..",
  "...KPPPKKPPPK...",
  "...KPPPKKPPPK...",
  "...KBBBKKBBBK...",
];
const BODY_WORK_A: PixelMap = [
  "..KKTTTTTTTTKK..",
  ".KTTTTTTTTTTTTK.",
  ".KTTKTTTTTTKTTK.",
  "..KSSKttttKSSK..",
  "..KKPPPPPPPPKK..",
  "...KPPPKKPPPK...",
  "...KPPPKKPPPK...",
  "...KBBBKKBBBK...",
];
const BODY_WORK_B: PixelMap = [
  "..KKTTTTTTTTKK..",
  ".KTTTTTTTTTTTTK.",
  ".KTTKTTTTTTKTTK.",
  "...KSSKttKSSK...",
  "..KKPPPPPPPPKK..",
  "...KPPPKKPPPK...",
  "...KPPPKKPPPK...",
  "...KBBBKKBBBK...",
];
const BODY_CHEER: PixelMap = [
  "KSKKTTTTTTTTKKSK",
  "KTKTTTTTTTTTTKTK",
  ".KKTTTTTTTTTTKK.",
  "...KttttttttK...",
  "..KKPPPPPPPPKK..",
  "...KPPPKKPPPK...",
  "...KPPPKKPPPK...",
  "...KBBBKKBBBK...",
];

const ACCESSORIES: Record<string, PixelMap> = {
  glasses: ["", "", "", "", "", "", "", "...GGGGGGGGGG...", "...G..G..G..G..."],
  cap: ["", "", "....KKKKKKKK....", "...KCCCCCCCCK...", "..KCCCCCCCCCCKKK", "..KKKKKKKKKKKKKK"],
  headset: ["", "", "....DDDDDDDD....", "...D........D...", "..D..........D..", "", ".DD..........DD.", ".DD..........DD.", ".DD..........DD.", "..DDD..........."],
  monocle: ["", "", "", "", "", "", ".........YYY....", ".........Y.Y....", ".........YYY....", "............Y...", "............Y...", "............Y..."],
  labcoat: ["", "", "", "", "", "..OOOOOOOOOOOO..", "", "", "", "", "", "", "..KKWWWTTWWWKK..", ".KWWWWWTTWWWWWK.", ".KWKWWWTTWWWKWK.", ""],
  bulb: ["......LYYL......", ".......YY.......", "......KYYK......"],
  beret: ["", ".....RRRRRR.....", "...RRRRRRRRRR...", "..RRRRRRRRRRRR..", "..KKKKKKKKKKKK.."],
  crown: ["....Y.Y..Y.Y....", "....YYYYYYYY....", "....YYYYYYYY...."],
  bow: ["", "", "............RR.", "...........RRRR", "............RR."],
};
export const ACCESSORY_NAMES = Object.keys(ACCESSORIES);

export type SpriteState = "idle" | "working" | "done" | "error" | "off";

export function characterPalette(s: Sprite): Palette {
  const skin = s.skin || "#f2c9a0";
  const hair = s.hair || "#4a2f1b";
  const shirt = s.shirt || "#8b5cf6";
  const pants = s.pants || "#334155";
  return {
    K: OUTLINE, E: OUTLINE, S: skin, s: shade(skin, -0.18), H: hair, h: shade(hair, -0.25),
    T: shirt, t: shade(shirt, -0.22), P: pants, B: "#2a2438", C: shade(shirt, -0.1),
    G: "#111827", Y: "#fbbf24", L: "#fef3c7", D: "#374151", W: "#ffffff", O: "#60a5fa", R: "#be185d",
  };
}

/** Draw a character into a 16×20 area. `frame` is a global animation counter. */
export function drawCharacter(ctx: CanvasRenderingContext2D, sprite: Sprite, state: SpriteState, frame: number, ox = 0, oy = 0) {
  const palette = characterPalette(sprite);
  const bob = state === "idle" ? (Math.floor(frame / 3) % 2) : state === "done" ? (frame % 2) : 0;
  const head = [...HEAD];
  if (frame % 17 === 0) head[7] = BLINK_ROW;
  let body = BODY_IDLE;
  if (state === "working") body = frame % 2 ? BODY_WORK_A : BODY_WORK_B;
  if (state === "done") body = BODY_CHEER;
  const y0 = oy + (state === "idle" ? bob : 0);
  drawMap(ctx, head, palette, ox, y0);
  drawMap(ctx, body, palette, ox, y0 + head.length);
  const acc = sprite.accessory && ACCESSORIES[sprite.accessory];
  if (acc) {
    const accMap = sprite.accessory === "bulb" && state !== "working" && state !== "done" ? [] : acc;
    drawMap(ctx, accMap, palette, ox, y0 + (sprite.accessory === "bulb" ? -1 : 0));
  }
  if (state === "error") {
    drawMap(ctx, ["..RR..", ".RRRR.", "..RR..", "......", "..RR.."], { R: "#ef4444" }, ox + 12, oy);
  }
}

// ------------------------------------------------------------------- props
const DESK_W = 34;
const DESK: PixelMap = [
  "K".repeat(DESK_W),
  "K" + "Q".repeat(DESK_W - 2) + "K",
  "K" + "q".repeat(DESK_W - 2) + "K",
  "K".repeat(DESK_W),
  ...Array.from({ length: 3 }, () => ".KqK" + ".".repeat(DESK_W - 8) + "KqK."),
  ".KKK" + ".".repeat(DESK_W - 8) + "KKK.",
];
const MONITOR: PixelMap = [
  "KKKKKKKKKKKK",
  "KMMMMMMMMMMK",
  "KMMMMMMMMMMK",
  "KMMMMMMMMMMK",
  "KMMMMMMMMMMK",
  "KMMMMMMMMMMK",
  "KKKKKKKKKKKK",
  ".....KK.....",
  "...KKKKKK...",
];
const MUG: PixelMap = ["KKKK.", "KWWKK", "KWWK.", "KKKK."];
const PAPERS: PixelMap = ["KKKKK", "KWWWK", "KWLWK", "KKKKK"];

export const STATION_W = DESK_W;
export const STATION_H = 30;

export function drawStation(ctx: CanvasRenderingContext2D, sprite: Sprite, accent: string, state: SpriteState, frame: number) {
  // canvas: 34 × 30. The agent sits behind the right half of the desk (legs hidden),
  // the monitor stands on the left half, turned towards the agent.
  drawCharacter(ctx, sprite, state, frame, 15, 4);
  const screen = state === "working" ? shade(accent, 0.15) : state === "done" ? "#22c55e" : state === "error" ? "#ef4444" : "#1f2937";
  drawMap(ctx, MONITOR, { K: OUTLINE, M: screen }, 1, 13);
  if (state === "working") {
    // scrolling "code" lines on the screen
    ctx.fillStyle = shade(accent, 0.7);
    for (let i = 0; i < 4; i++) {
      const w = 2 + ((frame + i * 3) % 6);
      ctx.fillRect(3, 14 + i, Math.min(w, 7), 1);
    }
  }
  drawMap(ctx, DESK, { K: OUTLINE, Q: "#a16207", q: "#713f12" }, 0, 22);
  drawMap(ctx, PAPERS, { K: OUTLINE, W: "#f8fafc", L: "#94a3b8" }, 28, 18);
  drawMap(ctx, MUG, { K: OUTLINE, W: accent }, 13, 18);
  if (state === "working" && frame % 4 < 2) {
    ctx.fillStyle = "#e5e7eb"; // steam
    ctx.fillRect(14, 16 - (frame % 2), 1, 1);
  }
}

const PLANT: PixelMap = [
  "...GG.G..",
  "..GgGGgG.",
  ".GGgGGGgG",
  "..GGgGGG.",
  "...KKKK..",
  "...KPPK..",
  "...KPPK..",
  "....KK...",
];
const SHELF: PixelMap = [
  "KKKKKKKKKKKKKK",
  "KabcdKaeKbcdaK",
  "KabcdKaeKbcdaK",
  "KKKKKKKKKKKKKK",
  "KcdKabbeKacdbK",
  "KcdKabbeKacdbK",
  "KKKKKKKKKKKKKK",
  "KKK........KKK",
];

export function drawPlant(ctx: CanvasRenderingContext2D, frame: number) {
  drawMap(ctx, PLANT, { G: "#22c55e", g: frame % 6 < 3 ? "#15803d" : "#16a34a", K: OUTLINE, P: "#b45309" }, 0, 0);
}

export function drawShelf(ctx: CanvasRenderingContext2D) {
  drawMap(ctx, SHELF, { K: "#3b2a1a", a: "#ef4444", b: "#3b82f6", c: "#f59e0b", d: "#22c55e", e: "#a855f7" }, 0, 0);
}
