// "THE WORLD IN ONE DAY" — Friday 27 November 2026, drawn as a morning
// front page. One file, Node 22 standard library only, no network, no
// dependencies. Owns a small rasterizer (1024x1024 RGB framebuffer, rect /
// line / circle / polygon fills, a hand-defined 5x7 bitmap font rendered at
// 1x-6x scale, flat vector scene drawing, a stylised world map from
// hand-coded continent polygons) and a deterministic PNG encoder (zlib
// deflate + CRC32, no timestamps), so two runs write identical bytes.
// Output: /output/entry.png (MAKEFUN_OUTPUT_DIR locally), 1024x1024, < 1 MiB.
// Clears only the CONTENTS of the output directory, never the directory.

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

const W = 1024;
const H = 1024;

// ---------------------------------------------------------------- palette
const IVORY: RGB = [247, 242, 231];
const PAPER: RGB = [252, 248, 238];
const INK: RGB = [31, 27, 22];
const CRIMSON: RGB = [166, 30, 34];
const CRIMSON_DK: RGB = [128, 20, 25];
const MUTED: RGB = [107, 100, 90];
const RULE: RGB = [216, 208, 192];
const SKY: RGB = [168, 190, 205];
const SKY_DK: RGB = [120, 145, 165];
const STEEL: RGB = [70, 84, 96];
const GOLD: RGB = [198, 148, 52];
const GREEN: RGB = [46, 110, 72];
const ORANGE: RGB = [214, 110, 44];
const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [12, 12, 12];

type RGB = [number, number, number];

// ------------------------------------------------------------- framebuffer
const fb = new Uint8Array(W * H * 3);
function fillAll(c: RGB): void {
  for (let i = 0; i < W * H; i++) {
    fb[i * 3] = c[0];
    fb[i * 3 + 1] = c[1];
    fb[i * 3 + 2] = c[2];
  }
}
function px(x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  const i = (y * W + x) * 3;
  fb[i] = c[0];
  fb[i + 1] = c[1];
  fb[i + 2] = c[2];
}
function rect(x: number, y: number, w: number, h: number, c: RGB): void {
  const x0 = Math.max(0, Math.floor(x));
  const y0 = Math.max(0, Math.floor(y));
  const x1 = Math.min(W, Math.ceil(x + w));
  const y1 = Math.min(H, Math.ceil(y + h));
  for (let yy = y0; yy < y1; yy++) {
    for (let xx = x0; xx < x1; xx++) px(xx, yy, c);
  }
}
function hline(x: number, y: number, w: number, c: RGB): void {
  rect(x, y, w, 1, c);
}
function vline(x: number, y: number, h: number, c: RGB): void {
  rect(x, y, 1, h, c);
}
function line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  let x = x0;
  let y = y0;
  for (;;) {
    px(x, y, c);
    if (x === x1 && y === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) {
      err += dy;
      x += sx;
    }
    if (e2 <= dx) {
      err += dx;
      y += sy;
    }
  }
}
function disc(cx: number, cy: number, r: number, c: RGB): void {
  for (let y = -r; y <= r; y++) {
    for (let x = -r; x <= r; x++) {
      if (x * x + y * y <= r * r) px(cx + x, cy + y, c);
    }
  }
}
function ring(cx: number, cy: number, r: number, c: RGB): void {
  for (let a = 0; a < 360; a += 2) {
    const t = (a * Math.PI) / 180;
    px(Math.round(cx + r * Math.cos(t)), Math.round(cy + r * Math.sin(t)), c);
  }
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB): void {
  for (let y = -ry; y <= ry; y++) {
    for (let x = -rx; x <= rx; x++) {
      if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1) px(cx + x, cy + y, c);
    }
  }
}
// Scanline polygon fill for hand-coded map continents and scene shapes.
function poly(points: [number, number][], c: RGB): void {
  let minY = H;
  let maxY = 0;
  for (const [, y] of points) {
    minY = Math.min(minY, y);
    maxY = Math.max(maxY, y);
  }
  for (let y = minY; y <= maxY; y++) {
    const xs: number[] = [];
    for (let i = 0; i < points.length; i++) {
      const [x0, y0] = points[i];
      const [x1, y1] = points[(i + 1) % points.length];
      if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
        xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      for (let x = Math.ceil(xs[k]); x <= xs[k + 1]; x++) px(x, y, c);
    }
  }
}
function triangle(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
  poly([[x0, y0], [x1, y1], [x2, y2]], c);
}

// ------------------------------------------------------------------- font
// Hand-defined 5x7 bitmap glyphs, capitals + digits + punctuation only.
// All poster text is set in capitals, newspaper style.
const GLYPHS: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  "+": ["00000", "00100", "00100", "01110", "00100", "00100", "00000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  _: ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
  "*": ["00000", "00100", "10101", "01110", "10101", "00100", "00000"],
  "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
};

function textWidth(s: string, scale: number): number {
  return s.length * (6 * scale) - scale;
}
function drawText(s: string, x: number, y: number, scale: number, c: RGB): void {
  const up = s.toUpperCase();
  for (let i = 0; i < up.length; i++) {
    const g = GLYPHS[up[i]] ?? GLYPHS["?"];
    const gx = x + i * 6 * scale;
    for (let r = 0; r < 7; r++) {
      for (let col = 0; col < 5; col++) {
        if (g[r][col] === "1") rect(gx + col * scale, y + r * scale, scale, scale, c);
      }
    }
  }
}
function textHeight(scale: number): number {
  return 7 * scale;
}
// Greedy word wrap to a pixel width; returns lines (never splits a word
// unless a single word is wider than the box, then it is hard-clipped).
function wrap(s: string, maxW: number, scale: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const trial = cur === "" ? w : cur + " " + w;
    if (textWidth(trial, scale) <= maxW) {
      cur = trial;
    } else {
      if (cur !== "") lines.push(cur);
      cur = w;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}
function block(lines: string[], x: number, y: number, scale: number, c: RGB, gap: number): number {
  let yy = y;
  for (const ln of lines) {
    drawText(ln, x, yy, scale, c);
    yy += textHeight(scale) + gap;
  }
  return yy;
}
function centered(s: string, cx: number, y: number, scale: number, c: RGB): void {
  drawText(s, Math.round(cx - textWidth(s, scale) / 2), y, scale, c);
}

// ------------------------------------------------------------- PNG encoder
// Deterministic: filter 0 on every scanline, fixed zlib level, CRC32 table.
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePng(): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const raw = Buffer.alloc(H * (1 + W * 3));
  for (let y = 0; y < H; y++) {
    raw[y * (1 + W * 3)] = 0;
    raw.set(fb.subarray(y * W * 3, (y + 1) * W * 3), y * (1 + W * 3) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------ scene helpers
// Rain: short diagonal strokes inside a box.
function rain(x: number, y: number, w: number, h: number, c: RGB, step: number): void {
  for (let rx = x; rx < x + w; rx += step) {
    for (let ry = y + ((rx * 7) % 23); ry < y + h; ry += 29) {
      line(rx, ry, rx - 3, ry + 8, c);
    }
  }
}
// Small flame: stacked triangles, orange over gold.
function flame(x: number, y: number, s: number): void {
  triangle(x, y, x - 5 * s, y + 12 * s, x + 5 * s, y + 12 * s, ORANGE);
  triangle(x, y - 4 * s, x - 3 * s, y + 8 * s, x + 3 * s, y + 8 * s, GOLD);
}
// Smoke: three soft grey discs rising.
function smoke(x: number, y: number, s: number): void {
  disc(x, y, 5 * s, MUTED);
  disc(x + 6 * s, y - 7 * s, 4 * s, MUTED);
  disc(x - 4 * s, y - 13 * s, 3 * s, MUTED);
}
// Chip: small filled label with centred text.
function chip(x: number, y: number, label: string, bg: RGB, fg: RGB): number {
  const w = textWidth(label, 1) + 10;
  rect(x, y, w, 12, bg);
  drawText(label, x + 5, y + 2, 1, fg);
  return w;
}
// Status tag: thin outline box, crimson text.
function tag(x: number, y: number, label: string): number {
  const w = textWidth(label, 1) + 10;
  rect(x, y, w, 12, PAPER);
  hline(x, y, w, CRIMSON);
  hline(x, y + 11, w, CRIMSON);
  vline(x, y, 12, CRIMSON);
  vline(x + w - 1, y, 12, CRIMSON);
  drawText(label, x + 5, y + 2, 1, CRIMSON);
  return w;
}

// ------------------------------------------------------- lead scene: storm
// Rainy New York skyline, a grounded parade balloon with a "100" badge,
// "POSTPONED TO SATURDAY" chip. Box (x,y,w,h).
function leadScene(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, SKY);
  rect(x, y + h - 46, w, 46, [196, 205, 210]); // street haze
  // Distant skyline, mid-grey silhouettes.
  const towers: [number, number, number][] = [
    [0, 96, 34], [34, 74, 30], [64, 108, 26], [96, 66, 30], [126, 92, 26],
    [156, 58, 34], [190, 88, 28], [224, 70, 30], [254, 100, 28], [288, 64, 30],
    [318, 90, 26], [348, 76, 30], [382, 104, 28], [412, 70, 30], [446, 96, 28],
    [476, 80, 30],
  ];
  for (const [tx, th, tw] of towers) {
    rect(x + tx, y + h - 46 - th, tw, th + 46, STEEL);
    rect(x + tx + 4, y + h - 46 - th + 8, 3, 3, GOLD);
    rect(x + tx + tw - 9, y + h - 46 - th + 20, 3, 3, GOLD);
  }
  // Spire on the tallest tower.
  line(x + 170, y + h - 46 - 58, x + 170, y + h - 46 - 78, STEEL);
  // Grounded balloon, lying low over the street, tether slack.
  ellipse(x + 330, y + h - 78, 92, 34, CRIMSON);
  ellipse(x + 330, y + h - 78, 92, 34, CRIMSON);
  ellipse(x + 300, y + h - 84, 46, 20, [196, 60, 64]);
  ellipse(x + 368, y + h - 70, 40, 16, [196, 60, 64]);
  // Basket tipped on its side below the balloon.
  rect(x + 306, y + h - 52, 34, 14, [122, 84, 44]);
  line(x + 306, y + h - 52, x + 340, y + h - 52, [90, 60, 30]);
  line(x + 306, y + h - 38, x + 340, y + h - 38, [90, 60, 30]);
  // "100" badge on the balloon.
  disc(x + 330, y + h - 78, 22, WHITE);
  ring(x + 330, y + h - 78, 22, CRIMSON);
  drawText("100", x + 330 - 9, y + h - 85, 1, CRIMSON);
  // Rain over everything.
  rain(x, y, w, h - 40, [90, 110, 128], 17);
  // Street.
  rect(x, y + h - 14, w, 14, [52, 58, 64]);
  hline(x, y + h - 14, w, GOLD);
}

// ------------------------------------------- secondary scene 1: tariff bars
function tariffScene(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [232, 226, 210]);
  // Globe top right.
  disc(x + w - 34, y + 30, 22, SKY_DK);
  ring(x + w - 34, y + 30, 22, STEEL);
  ellipse(x + w - 34, y + 30, 22, 9, SKY);
  vline(x + w - 34, y + 8, 44, STEEL);
  // Bar chart: China 40, Vietnam 35, EU 20-25.
  const bars: [string, number, RGB][] = [
    ["CHN", 40, CRIMSON],
    ["VNM", 35, ORANGE],
    ["EU", 24, GOLD],
  ];
  const base = y + h - 26;
  bars.forEach(([lab, v, c], i) => {
    const bx = x + 12 + i * 34;
    const bh = Math.round((v / 40) * (h - 52));
    rect(bx, base - bh, 22, bh, c);
    drawText(lab, bx - 1, base + 5, 1, INK);
    drawText(String(v) + "%", bx - 2, base - bh - 10, 1, INK);
  });
  drawText("SECTION 301", x + 12, y + 6, 1, MUTED);
}

// ------------------------------------------- secondary scene 2: tanker fire
function tankerScene(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [238, 222, 196]); // desert dusk
  disc(x + w - 26, y + 22, 16, GOLD); // low sun
  rect(x, y + h - 34, w, 34, [58, 56, 52]); // road
  hline(x, y + h - 18, w, [220, 200, 120]);
  // Overturned tanker: cab + tank on its side.
  rect(x + 18, y + h - 62, 34, 22, [96, 110, 122]);
  rect(x + 52, y + h - 56, 74, 30, [150, 152, 148]);
  ellipse(x + 89, y + h - 56, 37, 15, [168, 170, 166]);
  disc(x + 34, y + h - 38, 7, BLACK);
  disc(x + 66, y + h - 38, 7, BLACK);
  disc(x + 112, y + h - 38, 7, BLACK);
  // Flames and smoke from the tank.
  flame(x + 78, y + h - 66, 2);
  flame(x + 104, y + h - 70, 1);
  smoke(x + 92, y + h - 86, 1);
  // Burnt cars behind.
  rect(x + w - 52, y + h - 52, 26, 14, [40, 40, 40]);
  flame(x + w - 40, y + h - 58, 1);
}

// ------------------------------------------------- grid scene strips (9)
// Each draws a small flat scene in a (x,y,w,h) strip, one per grid story.
function sceneRefinery(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [226, 214, 196]);
  rect(x + 10, y + 8, 10, h - 14, STEEL);
  rect(x + 26, y + 14, 10, h - 20, STEEL);
  rect(x + 42, y + 4, 14, h - 10, STEEL);
  rect(x + 62, y + 16, 22, h - 22, [90, 96, 104]);
  flame(x + 48, y + 12, 1);
  smoke(x + 48, y - 2, 1);
  rect(x, y + h - 6, w, 6, [58, 56, 52]);
}
function sceneKim(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [44, 52, 66]);
  // Flag on a pole.
  vline(x + 14, y + 6, h - 12, WHITE);
  poly([[x + 14, y + 6], [x + 52, y + 12], [x + 14, y + 20]], CRIMSON);
  disc(x + 30, y + 13, 3, WHITE);
  // Rocket rising.
  triangle(x + w - 34, y + 8, x + w - 28, y + 26, x + w - 40, y + 26, WHITE);
  rect(x + w - 37, y + 26, 6, 8, ORANGE);
  flame(x + w - 34, y + 36, 1);
  drawText("***", x + w - 66, y + h - 12, 1, GOLD);
}
function sceneKyiv(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [38, 44, 58]);
  // City blocks at night.
  rect(x + 8, y + h - 22, 18, 16, [70, 78, 90]);
  rect(x + 32, y + h - 28, 16, 22, [70, 78, 90]);
  rect(x + 54, y + h - 18, 20, 12, [70, 78, 90]);
  rect(x + 80, y + h - 26, 16, 20, [70, 78, 90]);
  // Missile streaks.
  line(x + 30, y + 4, x + 52, y + 22, GOLD);
  line(x + 60, y + 2, x + 78, y + 18, GOLD);
  disc(x + 52, y + 22, 3, ORANGE);
  disc(x + 78, y + 18, 3, ORANGE);
  // Blast glow on a block.
  disc(x + 40, y + h - 26, 6, ORANGE);
}
function sceneRiyadh(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [214, 206, 188]);
  // Dome + minarets.
  disc(x + w / 2, y + h - 14, 16, [240, 236, 224]);
  triangle(x + w / 2 - 16, y + h - 14, x + w / 2 + 16, y + h - 14, x + w / 2, y + h - 34, [240, 236, 224]);
  rect(x + w / 2 - 4, y + h - 44, 8, 12, GOLD);
  rect(x + 12, y + h - 30, 6, 24, [240, 236, 224]);
  rect(x + w - 18, y + h - 30, 6, 24, [240, 236, 224]);
  // Interceptor streak crossing the sky.
  line(x + 8, y + 6, x + w - 30, y + 20, CRIMSON);
  disc(x + w - 30, y + 20, 3, CRIMSON);
  disc(x + 22, y + 10, 2, GOLD);
}
function sceneEU(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [36, 52, 92]);
  // Circle of stars.
  for (let i = 0; i < 10; i++) {
    const a = (i * 36 * Math.PI) / 180;
    const sx = x + w / 2 + Math.round(26 * Math.cos(a));
    const sy = y + h / 2 + Math.round(11 * Math.sin(a));
    drawText("*", sx - 3, sy - 3, 1, GOLD);
  }
  disc(x + w / 2, y + h / 2, 4, GOLD);
  drawText("1.6T", x + w / 2 - 12, y + h / 2 - 3, 1, WHITE);
}
function sceneBlackFriday(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [238, 228, 208]);
  // Three price tags, one slashed.
  const tags: [number, RGB, string][] = [
    [12, CRIMSON, "-50%"],
    [46, GOLD, "-30%"],
    [80, STEEL, "SAME"],
  ];
  for (const [tx, c, lab] of tags) {
    poly([[x + tx, y + 8], [x + tx + 22, y + 8], [x + tx + 30, y + 18], [x + tx + 22, y + 28], [x + tx, y + 28]], c);
    disc(x + tx + 5, y + 18, 2, WHITE);
    drawText(lab, x + tx + 2, y + 14, 1, WHITE);
  }
  line(x + 46, y + 8, x + 76, y + 28, CRIMSON);
  line(x + 46, y + 28, x + 76, y + 8, CRIMSON);
}
function sceneSinner(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [52, 110, 78]); // court green
  rect(x, y + h - 12, w, 12, [38, 84, 60]);
  hline(x, y + 12, w, WHITE);
  // Net + ball + bandaged knee mark.
  vline(x + w / 2, y + 8, h - 16, WHITE);
  disc(x + w - 24, y + 14, 7, [214, 226, 84]);
  line(x + w - 30, y + 10, x + w - 18, y + 18, WHITE);
  line(x + w - 18, y + 10, x + w - 30, y + 18, WHITE);
  // Crossed-out knee: simple criss-cross bandage.
  line(x + 14, y + 20, x + 30, y + 30, CRIMSON);
  line(x + 30, y + 20, x + 14, y + 30, CRIMSON);
}
function sceneCricket(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [226, 236, 214]);
  // Pitch strip.
  rect(x, y + h - 10, w, 10, [196, 178, 132]);
  // Bat mid-swing.
  line(x + 22, y + 10, x + 44, y + 30, [150, 110, 60]);
  rect(x + 40, y + 26, 16, 6, [180, 140, 80]);
  // Ball flying.
  disc(x + w - 26, y + 12, 5, CRIMSON);
  line(x + w - 40, y + 18, x + w - 60, y + 26, CRIMSON);
  // Score "204".
  drawText("204", x + w - 52, y + h - 12, 1, INK);
  disc(x + 16, y + h - 16, 3, GOLD);
}
function sceneFCC(x: number, y: number, w: number, h: number): void {
  rect(x, y, w, h, [232, 226, 210]);
  // Scales of justice.
  vline(x + w / 2, y + 8, h - 18, INK);
  hline(x + w / 2 - 22, y + 10, 44, INK);
  triangle(x + w / 2 - 22, y + 10, x + w / 2 - 30, y + 24, x + w / 2 - 14, y + 24, GOLD);
  triangle(x + w / 2 + 22, y + 10, x + w / 2 + 14, y + 24, x + w / 2 + 30, y + 24, GOLD);
  rect(x + w / 2 - 10, y + h - 10, 20, 4, INK);
  // Gavel.
  rect(x + 12, y + h - 14, 18, 5, [122, 84, 44]);
  line(x + 30, y + h - 12, x + 44, y + h - 20, [122, 84, 44]);
}

// ------------------------------------------------------------- page layout
const MX = 24; // page margin
const RX = 1000; // right edge

function masthead(): void {
  rect(0, 0, W, 8, CRIMSON);
  drawText("THE WORLD IN ONE DAY", MX, 18, 6, INK);
  drawText("MORNING EDITION", 786, 22, 2, MUTED);
  drawText("30 STORIES", 786, 44, 2, MUTED);
  rect(MX, 72, RX - MX, 2, CRIMSON);
  drawText("FRIDAY", MX, 82, 2, CRIMSON);
  drawText("27 NOVEMBER 2026", MX + 108, 82, 2, INK);
  drawText("EVERY STORY HERE WAS IN THE NEWS ON FRIDAY 27 NOVEMBER 2026.", 420, 84, 1, MUTED);
  // Stats strip.
  rect(MX, 100, RX - MX, 1, RULE);
  drawText("30 STORIES", MX, 106, 1, INK);
  drawText("7 REGIONS", MX + 130, 106, 1, INK);
  drawText("20 SOURCES", MX + 260, 106, 1, INK);
  drawText("SCENES ARE DRAWN ILLUSTRATIONS, NOT PHOTOGRAPHS.", 620, 106, 1, MUTED);
  rect(MX, 122, RX - MX, 1, RULE);
}

function leadZone(): void {
  const y0 = 132;
  // ---- Left: lead story, tall column.
  const lx = MX;
  const lw = 520;
  leadScene(lx, y0, lw, 150);
  chip(lx, y0 + 8, "LEAD STORY", CRIMSON, WHITE);
  chip(lx + 92, y0 + 8, "POSTPONED TO SATURDAY", GOLD, INK);
  let yy = y0 + 160;
  yy = block(
    wrap("STORM STOPS THE 100TH MACY'S PARADE", lw, 3),
    lx, yy, 3, INK, 3,
  );
  yy += 2;
  yy = block(
    wrap(
      "A powerful Thanksgiving storm sweeps the US: 60 mph gusts force the first postponement in 100 years, 500,000+ homes lose power, hundreds of flights cancelled.",
      lw, 2,
    ),
    lx, yy, 2, INK, 2,
  );
  yy += 4;
  drawText("SOURCE: NPR", lx, yy, 1, MUTED);
  tag(lx + 110, yy - 2, "CONFIRMED");
  drawText("N. AMERICA", lx + 230, yy, 1, CRIMSON);
  // ---- Right: two stacked secondary leads.
  const rx = 568;
  const rw = RX - rx;
  const sh = 138;
  // Secondary 1: tariffs.
  tariffScene(rx, y0, 150, sh);
  let tx = rx + 162;
  drawText("TARIFFS", tx, y0 + 4, 1, CRIMSON);
  let ty = block(
    wrap("TRUMP PROPOSES TARIFFS ON 14 PARTNERS", rw - 162, 2),
    tx, y0 + 18, 2, INK, 2,
  );
  ty = block(
    wrap("China up to 40%, Vietnam 35%, EU 20-25% under Section 301, after the Supreme Court struck down the earlier tariffs.", rw - 162, 1),
    tx, ty + 2, 1, INK, 1,
  );
  drawText("SOURCE: NPR", tx, ty + 4, 1, MUTED);
  tag(tx + 110, ty + 2, "REPORTED");
  // Secondary 2: Cairo tanker fire.
  const y1 = y0 + sh + 14;
  tankerScene(rx, y1, 150, sh);
  tx = rx + 162;
  drawText("EGYPT", tx, y1 + 4, 1, CRIMSON);
  ty = block(
    wrap("CAIRO TANKER FIRE KILLS 31", rw - 162, 2),
    tx, y1 + 18, 2, INK, 2,
  );
  ty = block(
    wrap("A fuel tanker overturns and burns on the Ring Road: 31 killed, 21 injured, 27 vehicles burned; the driver is detained.", rw - 162, 1),
    tx, ty + 2, 1, INK, 1,
  );
  drawText("SOURCE: HEALTH MINISTRY / BBC", tx, ty + 4, 1, MUTED);
  tag(tx + 180, ty + 2, "CONFIRMED");
}

// ------------------------------------------------------------ grid of nine
type GridStory = {
  n: number;
  region: string;
  headline: string;
  source: string;
  status: string;
  scene: (x: number, y: number, w: number, h: number) => void;
};
const GRID: GridStory[] = [
  { n: 1, region: "ASIA", headline: "BANGKOK REFINERY BLAST HURTS 9", source: "BANGKOK POST", status: "CONFIRMED", scene: sceneRefinery },
  { n: 2, region: "ASIA", headline: "KIM VOWS MORE NUCLEAR WEAPONS", source: "KCNA / AP", status: "REPORTED", scene: sceneKim },
  { n: 3, region: "EUROPE", headline: "RUSSIAN MISSILES HIT KYIV", source: "KYIV MAYOR", status: "ONGOING", scene: sceneKyiv },
  { n: 4, region: "MIDDLE EAST", headline: "SAUDI STOPS 2 HOUTHI MISSILES", source: "SAUDI DEFENCE", status: "CONFIRMED", scene: sceneRiyadh },
  { n: 5, region: "EUROPE", headline: "EU: 1.6T BUDGET, UKRAINE AID", source: "EU COUNCIL", status: "REPORTED", scene: sceneEU },
  { n: 6, region: "OCEANIA", headline: "BLACK FRIDAY: HALF THE DEALS", source: "CONSUMER NZ", status: "REPORTED", scene: sceneBlackFriday },
  { n: 7, region: "WORLD", headline: "SINNER OUT OF AUSTRALIAN OPEN", source: "ATP", status: "CONFIRMED", scene: sceneSinner },
  { n: 8, region: "ASIA", headline: "SOORYAVANSHI HITS 204 OFF 53", source: "ASIAN CRICKET", status: "CONFIRMED", scene: sceneCricket },
  { n: 9, region: "N. AMERICA", headline: "FCC BROKE ABC'S FREE SPEECH", source: "FEDERAL COURT", status: "CONFIRMED", scene: sceneFCC },
];

function grid(): void {
  const y0 = 436;
  const cw = 318;
  const ch = 86;
  const gapX = 11;
  const gapY = 6;
  for (let i = 0; i < 9; i++) {
    const s = GRID[i];
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = MX + col * (cw + gapX);
    const y = y0 + row * (ch + gapY);
    rect(x, y, cw, ch, PAPER);
    rect(x, y, cw, 1, RULE);
    s.scene(x + 6, y + 6, 108, 34);
    // Number badge over the scene corner.
    disc(x + 14, y + 14, 9, CRIMSON);
    drawText(String(s.n), x + 11, y + 11, 1, WHITE);
    // Headline right of the scene.
    const hx = x + 122;
    block(wrap(s.headline, cw - 128, 2), hx, y + 6, 2, INK, 2);
    // Region chip + source + status along the bottom.
    drawText(s.region, x + 6, y + 48, 1, CRIMSON);
    drawText(s.source, x + 6, y + 62, 1, MUTED);
    tag(x + 6, y + 72, s.status);
    // Thin frame.
    hline(x, y + ch - 1, cw, RULE);
    vline(x + cw - 1, y, ch, RULE);
  }
}

// ------------------------------------------------------------ UTC timeline
function timeline(): void {
  const y0 = 712;
  drawText("THE DAY IN SIX BEATS", MX, y0, 2, INK);
  drawText("ALL TIMES UTC", 830, y0 + 2, 1, MUTED);
  rect(MX, y0 + 22, RX - MX, 2, INK);
  const beats: [string, string][] = [
    ["00:40", "STORM KNOCKS OUT POWER"],
    ["06:15", "CAIRO TANKER FIRE"],
    ["09:30", "EU BUDGET TALKS OPEN"],
    ["12:00", "TARIFF PLAN ANNOUNCED"],
    ["15:20", "MACY'S POSTPONES PARADE"],
    ["19:45", "SINNER OUT; 204 IN CRICKET"],
  ];
  const bw = (RX - MX) / 6;
  beats.forEach(([t, label], i) => {
    const x = MX + i * bw;
    disc(Math.round(x + 6), y0 + 23, 5, CRIMSON);
    drawText(t, x, y0 + 36, 2, CRIMSON);
    drawText(label, x, y0 + 52, 1, INK);
  });
}

// ------------------------------------------------- map band + "and also"
const ALSO: string[] = [
  "NZ COALITION HOLDS 67/131 AFTER SPECIALS",
  "CHINA: INDIA BORDER GENERALLY STABLE",
  "RAMAPHOSA WINS COURT BID ON IMPEACHMENT",
  "US ARMY DETONATES LEAD-EXPLOSIVES STOCKPILE",
  "UK-EU TREATY HAS 10-YEAR EXIT CLAUSE",
  "MORE MANDELSON PAPERS TO BE PUBLISHED",
  "SPACEX MILLION-SATELLITE PLAN APPROVED",
  "UK SIGNS 8BN SUBMARINE DEAL",
  "FLIPKART CEO KRISHNAMURTHY TO STEP DOWN",
  "INDONESIA MINE RESCUE GOES ON",
  "KARACHI BUILDING COLLAPSE: 3 DEAD, 14 HURT",
  "FRESH GAZA ATTACKS RAISE CEASEFIRE FEARS",
  "YEMEN HUMANITARIAN CRISIS REMAINS SERIOUS",
  "PAKISTAN ASTRONAUT TO JOIN CHINA STATION",
  "INDIA A V SRI LANKA A IN RISING STARS SEMI",
  "ADVANI WINS THE CRUCIBLE CUP",
  "HERA SPACECRAFT; CLAUDE OPUS 5.6 LAUNCHED",
  "BARRETT TO CAPTAIN ALL BLACKS V ENGLAND",
];
// Hand-coded continent polygons in a (mx,my) map box, 300 x 132.
function worldMap(mx: number, my: number): void {
  rect(mx, my, 300, 132, [222, 232, 238]);
  const land: RGB = [176, 188, 172];
  const sea: RGB = [222, 232, 238];
  void sea;
  // North America.
  poly([[mx + 8, my + 30], [mx + 30, my + 12], [mx + 62, my + 14], [mx + 74, my + 26], [mx + 66, my + 40], [mx + 48, my + 52], [mx + 30, my + 58], [mx + 14, my + 46]], land);
  // Greenland.
  poly([[mx + 78, my + 8], [mx + 92, my + 6], [mx + 94, my + 18], [mx + 82, my + 22]], land);
  // South America.
  poly([[mx + 66, my + 74], [mx + 82, my + 70], [mx + 92, my + 84], [mx + 84, my + 108], [mx + 74, my + 122], [mx + 68, my + 100]], land);
  // Europe.
  poly([[mx + 138, my + 26], [mx + 156, my + 18], [mx + 172, my + 24], [mx + 168, my + 38], [mx + 150, my + 44], [mx + 140, my + 36]], land);
  // Africa.
  poly([[mx + 140, my + 58], [mx + 162, my + 52], [mx + 180, my + 60], [mx + 184, my + 82], [mx + 170, my + 104], [mx + 156, my + 96], [mx + 146, my + 76]], land);
  // Asia.
  poly([[mx + 178, my + 20], [mx + 220, my + 10], [mx + 262, my + 16], [mx + 282, my + 30], [mx + 268, my + 52], [mx + 236, my + 58], [mx + 206, my + 48], [mx + 184, my + 34]], land);
  // SE Asia islands.
  poly([[mx + 236, my + 66], [mx + 252, my + 62], [mx + 258, my + 72], [mx + 242, my + 76]], land);
  // Australia.
  poly([[mx + 246, my + 96], [mx + 268, my + 90], [mx + 284, my + 98], [mx + 278, my + 112], [mx + 254, my + 112]], land);
  // Pins for the nine grid stories (numbered) + lead star for New York.
  const pins: [number, number, string][] = [
    [226, 48, "1"], // Bangkok — story 1
    [256, 26, "2"], // N. Korea — story 2
    [166, 28, "3"], // Kyiv — story 3
    [188, 46, "4"], // Riyadh — story 4
    [150, 28, "5"], // Brussels / EU budget — story 5
    [290, 106, "6"], // New Zealand — story 6
    [270, 104, "7"], // Melbourne / Sinner — story 7
    [208, 46, "8"], // India / UAE cricket — story 8
    [50, 44, "9"], // Washington / FCC — story 9
  ];
  for (const [pxx, pyy, lab] of pins) {
    disc(mx + pxx, my + pyy, 8, CRIMSON);
    ring(mx + pxx, my + pyy, 8, WHITE);
    drawText(lab, mx + pxx - 3, my + pyy - 3, 1, WHITE);
  }
  // Lead star: New York storm.
  drawText("*", mx + 30, my + 30, 2, GOLD);
  disc(mx + 34, my + 36, 3, GOLD);
}

function bottomBand(): void {
  const y0 = 774;
  drawText("WHERE IT HAPPENED", MX, y0, 2, INK);
  drawText("AND ALSO - STORIES 13 TO 30", 352, y0, 2, INK);
  worldMap(MX, y0 + 22);
  // "And also" list in two columns of nine.
  for (let i = 0; i < 18; i++) {
    const col = Math.floor(i / 9);
    const row = i % 9;
    const x = 352 + col * 330;
    const y = y0 + 24 + row * 15;
    drawText(String(13 + i) + ".", x, y, 1, CRIMSON);
    drawText(ALSO[i], x + 24, y, 1, INK);
  }
  drawText("PINS 1-9 MARK THE GRID STORIES. STAR MARKS NEW YORK.", MX, y0 + 162, 1, MUTED);
}

// ------------------------------------------------------- date check + footer
function dateCheck(): void {
  const y0 = 942;
  rect(MX, y0, RX - MX, 2, CRIMSON);
  drawText("DATE CHECK - THESE ARE NOT 27 NOVEMBER", MX, y0 + 8, 2, CRIMSON);
  drawText("EXCLUDED FROM THIS PAGE:", MX + 560, y0 + 10, 1, MUTED);
  const excl = [
    "COP31 ENDS WITHOUT A PACT (22 NOV)",
    "DEMOCRATS CLINCH 258 HOUSE SEATS (23 NOV)",
    "US-INDIA TARIFF PROPOSAL (25 NOV)",
    "PAKISTAN ASTRONAUT BOARDS TIANGONG (25 NOV)",
    "SOLOMON ISLANDS-AUSTRALIA TREATY (25 NOV)",
  ];
  let yy = y0 + 28;
  yy = block(wrap(excl.join("  -  "), RX - MX, 1), MX, yy, 1, INK, 2);
  rect(MX, 1004, RX - MX, 1, RULE);
  drawText("THE WORLD IN ONE DAY - FRIDAY 27 NOVEMBER 2026 - MORNING EDITION", MX, 1010, 1, MUTED);
}

// --------------------------------------------------------------------- main
function main(): void {
  fillAll(IVORY);
  masthead();
  leadZone();
  grid();
  timeline();
  bottomBand();
  dateCheck();

  const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
  // Clear only the CONTENTS of the output directory, never the directory.
  fs.mkdirSync(outDir, { recursive: true });
  for (const name of fs.readdirSync(outDir)) {
    fs.rmSync(path.join(outDir, name), { recursive: true, force: true });
  }
  const png = encodePng();
  fs.writeFileSync(path.join(outDir, "entry.png"), png);
  console.log(`wrote ${path.join(outDir, "entry.png")} (${png.length} bytes, 1024x1024)`);
}

main();
