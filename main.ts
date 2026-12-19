/**
 * Foglight Airmail — Competition Packaging Entrypoint
 *
 * Foglight Airmail is an original, zero-network HTML5 Canvas & WebAudio flight
 * game in which you pilot the Tern-7 vintage propeller mailplane across the
 * Foglight Archipelago at golden hour, threading glowing mail-rings across
 * three routes (Morning Post, Fog Run, Dusk Delivery) while managing fuel,
 * hull integrity, landing gear, flaps, and crosswinds before returning to land
 * on Ternholm Runway.
 *
 * This Node 22 entrypoint deterministically copies `game/` and `screenshots/`
 * into the configured output directory (process.env.MAKEFUN_OUTPUT_DIR or
 * "/output") using sorted directory traversal with no timestamps, then builds
 * and writes `dossier.json` via the organiser-provided `buildDossier` helper.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

function compareCodePoints(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function copyDirDeterministic(srcDir: string, destDir: string): void {
  fs.mkdirSync(destDir, { recursive: true });
  if (!fs.existsSync(srcDir)) {
    return;
  }

  const entries = fs.readdirSync(srcDir, { withFileTypes: true });
  entries.sort((a, b) => compareCodePoints(a.name, b.name));

  for (const entry of entries) {
    const srcPath = path.join(srcDir, entry.name);
    const destPath = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirDeterministic(srcPath, destPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

async function main(): Promise<void> {
  const repoRoot = path.dirname(fileURLToPath(import.meta.url));
  const outputDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";

  const srcGameDir = path.join(repoRoot, "game");
  const srcScreenshotsDir = path.join(repoRoot, "screenshots");
  const outGameDir = path.join(outputDir, "game");
  const outScreenshotsDir = path.join(outputDir, "screenshots");

  fs.mkdirSync(outputDir, { recursive: true });
  copyDirDeterministic(srcGameDir, outGameDir);
  copyDirDeterministic(srcScreenshotsDir, outScreenshotsDir);

  const dossier = await buildDossier({
    gameDir: outGameDir,
    screenshotsDir: outScreenshotsDir,
  });

  const dossierPath = path.join(outputDir, "dossier.json");
  if (typeof dossier === "string" || dossier instanceof Uint8Array) {
    fs.writeFileSync(dossierPath, dossier);
  } else {
    fs.writeFileSync(dossierPath, JSON.stringify(dossier, null, 2) + "\n", "utf8");
  }
}

await main();
