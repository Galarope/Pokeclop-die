// Génère les données statiques servies par le site : npm run data
//  - public/data/pokemon.json : liste des espèces (format compact, voir packPokemonList)
//  - public/img/pokemon/<id>.webp : miniatures 240 px des illustrations officielles
// Les miniatures déjà présentes sont conservées (ajouter --force pour tout régénérer).
import { mkdir, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { artworkUrl, loadPokemonListFromCsv, packPokemonList } from '../src/api/pokeapi';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(ROOT, 'public/data/pokemon.json');
const THUMBS = join(ROOT, 'public/img/pokemon');
const SIZE = 240;
const CONCURRENCY = 12;
const force = process.argv.includes('--force');

const exists = (p: string) => stat(p).then(() => true, () => false);

async function thumbnail(id: number): Promise<number> {
  const out = join(THUMBS, `${id}.webp`);
  if (!force && (await exists(out))) return 0;
  const res = await fetch(artworkUrl(id));
  if (!res.ok) throw new Error(`HTTP ${res.status} pour l'illustration ${id}`);
  const webp = await sharp(Buffer.from(await res.arrayBuffer()))
    .resize(SIZE, SIZE, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .webp({ quality: 78, alphaQuality: 90, effort: 6 })
    .toBuffer();
  await writeFile(out, webp);
  return webp.length;
}

const list = await loadPokemonListFromCsv();

await mkdir(THUMBS, { recursive: true });
const queue = list.flatMap((p) => [p.id, ...(p.varieties ?? []).map((f) => f.id)]);
let made = 0;
let bytes = 0;
const failed: number[] = [];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
      try {
        const n = await thumbnail(id);
        if (n) {
          made++;
          bytes += n;
        }
      } catch (e) {
        failed.push(id);
        console.warn(String(e));
      }
    }
  }),
);
console.log(`${made} miniatures créées (${Math.round(bytes / 1024)} Ko)${failed.length ? `, échecs : ${failed.join(', ')}` : ''}`);

// Une forme alternative sans illustration est retirée plutôt que d'afficher une image cassée ; une espèce manquante reste une erreur.
const missing = new Set(failed);
const species = list.map((p) => {
  const forms = p.varieties?.filter((f) => !missing.has(f.id));
  return forms?.length ? { ...p, varieties: forms } : { ...p, varieties: undefined };
});
const formCount = species.reduce((n, p) => n + (p.varieties?.length ?? 0), 0);
await mkdir(dirname(DATA), { recursive: true });
await writeFile(DATA, JSON.stringify(packPokemonList(species)));
console.log(`${species.length} espèces et ${formCount} formes alternatives → ${DATA}`);
if (list.some((p) => missing.has(p.id))) process.exitCode = 1;

// Icône du compteur de captures (affichée en 26 px dans l'en-tête, sur toutes les pages).
await sharp(join(THUMBS, '418.webp')).resize(52, 52).webp({ quality: 80, alphaQuality: 90, effort: 6 }).toFile(join(ROOT, 'public/img/icon-418.webp'));
