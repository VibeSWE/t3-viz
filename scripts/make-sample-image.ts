// Generates examples/data/sample.png: a synthetic 192x192 "avatar" (sky,
// sun, hills, a round face) so the image examples ship no real photo.
import { writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";

const W = 192;
const H = 192;
const px = Buffer.alloc((W * 3 + 1) * H);
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
for (let y = 0; y < H; y++) {
  px[y * (W * 3 + 1)] = 0; // filter: none
  for (let x = 0; x < W; x++) {
    let c = mix([40, 70, 160], [250, 170, 110], y / H); // sky
    if ((x - 140) ** 2 + (y - 50) ** 2 < 22 ** 2) c = [255, 220, 120]; // sun
    const hill = 140 + 14 * Math.sin(x / 18);
    if (y > hill) c = mix([60, 130, 80], [30, 80, 50], (y - hill) / (H - hill)); // hills
    const d = Math.hypot(x - 80, y - 104);
    if (d < 46) c = [240, 196, 160]; // face
    if (d < 46 && y < 82) c = [70, 45, 30]; // hair
    if (Math.hypot(x - 64, y - 100) < 5 || Math.hypot(x - 96, y - 100) < 5) c = [30, 30, 40]; // eyes
    if (d > 20 && d < 26 && y > 112 && y < 128) c = [150, 60, 60]; // smile
    const o = y * (W * 3 + 1) + 1 + x * 3;
    px[o] = c[0];
    px[o + 1] = c[1];
    px[o + 2] = c[2];
  }
}
const crcT = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (b: Buffer) => {
  let c = 0xffffffff;
  for (const v of b) c = crcT[(c ^ v) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const c = Buffer.alloc(4);
  c.writeUInt32BE(crc(td));
  return Buffer.concat([len, td, c]);
};
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8; // bit depth
ihdr[9] = 2; // RGB
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(px)),
  chunk("IEND", Buffer.alloc(0)),
]);
writeFileSync(new URL("../examples/data/sample.png", import.meta.url), png);
console.log(`wrote ${png.length} bytes`);
