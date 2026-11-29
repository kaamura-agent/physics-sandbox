// Tumbleworks hand-in program (Node 22, standard library only).
// Copies the static game and its screenshots beside this file into
// the output directory, then writes dossier.json with the vendored
// make.fun library so the judge reads exactly what was built here.
import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, type DossierCaps } from "./vendor/makefun-game.ts";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

mkdirSync(outputDir, { recursive: true });
cpSync(join(rootDir, "game"), join(outputDir, "game"), { recursive: true });
mkdirSync(join(outputDir, "screenshots"), { recursive: true });
const shotsHere = join(rootDir, "screenshots");
if (existsSync(shotsHere)) {
  cpSync(shotsHere, join(outputDir, "screenshots"), { recursive: true });
}

const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

const dossierBytes = buildDossier(outputDir, caps);
writeFileSync(join(outputDir, "dossier.json"), dossierBytes);
console.log(`Tumbleworks: dossier.json written (${dossierBytes.length} bytes)`);
