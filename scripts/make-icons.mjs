// Builds the app icons from one SVG. Run with: node scripts/make-icons.mjs
import { writeFileSync } from "node:fs";
import sharp from "sharp";

// A receipt with a zigzag bottom on a teal square. `inset` shrinks the
// artwork for the "maskable" Android icon, which gets cropped to a circle.
function svg(inset = 0) {
  const s = 1 - inset * 2;
  const t = (n) => (256 + (n - 256) * s).toFixed(1);
  const zig = [];
  const left = 150, right = 362, bottom = 398, step = (right - left) / 6;
  for (let i = 0; i <= 6; i++) zig.push(`${t(right - i * step)},${t(i % 2 ? bottom - 22 : bottom)}`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="#0f766e"/>
  <path d="M${t(left)},${t(132)} Q${t(left)},${t(108)} ${t(174)},${t(108)} L${t(338)},${t(108)} Q${t(right)},${t(108)} ${t(right)},${t(132)} L${t(right)},${t(bottom)} L${zig.join(" L")} Z" fill="#ffffff"/>
  <rect x="${t(186)}" y="${t(168)}" width="${(140 * s).toFixed(1)}" height="${(22 * s).toFixed(1)}" rx="${(11 * s).toFixed(1)}" fill="#0f766e" opacity="0.35"/>
  <rect x="${t(186)}" y="${t(216)}" width="${(100 * s).toFixed(1)}" height="${(22 * s).toFixed(1)}" rx="${(11 * s).toFixed(1)}" fill="#0f766e" opacity="0.35"/>
  <rect x="${t(186)}" y="${t(290)}" width="${(140 * s).toFixed(1)}" height="${(34 * s).toFixed(1)}" rx="${(10 * s).toFixed(1)}" fill="#0f766e"/>
</svg>`;
}

const full = Buffer.from(svg());
const maskable = Buffer.from(svg(0.12));

writeFileSync("src/app/icon.svg", svg());
await sharp(full).resize(180, 180).png().toFile("src/app/apple-icon.png");
await sharp(full).resize(192, 192).png().toFile("public/icon-192.png");
await sharp(full).resize(512, 512).png().toFile("public/icon-512.png");
await sharp(maskable).resize(512, 512).png().toFile("public/icon-maskable-512.png");
console.log("Icons written.");
