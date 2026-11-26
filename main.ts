// Kestrel Ridge — make.fun hand-in program (Node 22, standard library only).
//
// The game itself is game/: plain static files a desktop browser opens without a build step and
// without a network request. This program does the hand-in: it copies game/ and screenshots/ into
// the output directory and writes dossier.json with the vendored make.fun library, which is the
// document the judge reads.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's own caps, from the competition's scorer: the game is 993 files and 48 MiB, a path under
// game/ is 1,000 bytes, index.html is 1 MiB, and the dossier text is 160 KiB.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
} as const;

function countTree(dir: string): { files: number; bytes: number } {
  let files = 0;
  let bytes = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const sub = countTree(path);
      files += sub.files;
      bytes += sub.bytes;
    } else if (entry.isFile()) {
      files += 1;
      bytes += statSync(path).size;
    }
  }
  return { files, bytes };
}

const gameDir = join(here, 'game');
const shotDir = join(here, 'screenshots');
if (!existsSync(join(gameDir, 'index.html'))) throw new Error('game/index.html is missing');
if (!existsSync(shotDir)) throw new Error('screenshots/ is missing');

const shots = readdirSync(shotDir).filter((n) => /\.(png|jpe?g)$/i.test(n) && !n.startsWith('.'));
if (shots.length < 3 || shots.length > CAPS.screenshots.max) {
  throw new Error(`screenshots/ holds ${shots.length} images; the rules ask for 3 or 4`);
}

mkdirSync(out, { recursive: true });
cpSync(gameDir, join(out, 'game'), { recursive: true });
cpSync(shotDir, join(out, 'screenshots'), { recursive: true });
writeFileSync(join(out, 'dossier.json'), buildDossier(out, CAPS));

const game = countTree(join(out, 'game'));
const dossierBytes = statSync(join(out, 'dossier.json')).size;

// Refuse to hand in something the gate would refuse: this runs on the copy, so the numbers are the
// ones the scorer will see rather than the ones the repository intended.
if (game.files > CAPS.game_max_files) throw new Error(`game/ holds ${game.files} files; the cap is ${CAPS.game_max_files}`);
if (game.bytes > CAPS.game_max_bytes) throw new Error(`game/ is ${game.bytes} bytes; the cap is ${CAPS.game_max_bytes}`);
if (dossierBytes > 1572864) throw new Error(`dossier.json is ${dossierBytes} bytes; the cap is 1.5 MiB`);
for (const shot of shots) {
  const bytes = statSync(join(out, 'screenshots', shot)).size;
  if (bytes > CAPS.screenshots.max_bytes) throw new Error(`screenshots/${shot} is ${bytes} bytes; the cap is 256 KiB`);
}

const largest = readdirSync(join(out, 'game'), { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => ({ path: join(e.parentPath ?? '', e.name), bytes: statSync(join(e.parentPath ?? '', e.name)).size }))
  .sort((a, b) => b.bytes - a.bytes)
  .slice(0, 3);

console.log(`Kestrel Ridge: ${game.files} game files, ${(game.bytes / 1024).toFixed(1)} KiB, ` +
  `${shots.length} screenshots, dossier ${(dossierBytes / 1024).toFixed(1)} KiB -> ${out}`);
console.log(`largest: ${largest.map((f) => `${f.path.replace(join(out, 'game'), 'game')} ${(f.bytes / 1024).toFixed(1)} KiB`).join(', ')}`);
