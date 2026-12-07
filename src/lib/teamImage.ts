import type { PokemonSummary } from '../domain/types';
import { pad } from '../components/Pokemon';
import { speciesIdOf } from './forms';

/**
 * Image d'une équipe (1200×630, format des aperçus de liens) dessinée sur un canvas : miniatures locales
 * (même domaine, donc canvas exportable), noms, numéros et types colorés. Rien n'est envoyé à un serveur.
 */
const W = 1200;
const H = 630;
const PAD = 40;
const GAP = 16;
const DISPLAY = "'Unbounded', 'Segoe UI', system-ui, sans-serif";
const BODY = "'Plus Jakarta Sans', system-ui, 'Segoe UI', sans-serif";

function typeColor(slug: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--t-${slug}`).trim();
  return v || '#9d9f97';
}

function loadImage(src: string): Promise<HTMLImageElement | undefined> {
  const img = new Image();
  img.src = src;
  return img.decode().then(
    () => img,
    () => undefined,
  );
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Réduit la police jusqu'à ce que le texte tienne dans la largeur donnée. */
function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, weight: number, size: number, family: string, min = 12) {
  let s = size;
  do {
    ctx.font = `${weight} ${s}px ${family}`;
    if (ctx.measureText(text).width <= maxWidth) return;
    s -= 1;
  } while (s > min);
}

export async function renderTeamImage(team: PokemonSummary[], name?: string): Promise<Blob> {
  await Promise.all([document.fonts.load(`800 40px ${DISPLAY}`), document.fonts.load(`700 20px ${BODY}`)]).catch(() => undefined);
  const images = await Promise.all(team.map((p) => loadImage(p.imageUrl)));

  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponible');

  // Fond : dégradé sombre et halo, lisible quel que soit le thème de l'appli où l'image sera partagée.
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#0f1429');
  bg.addColorStop(1, '#232c63');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const halo = ctx.createRadialGradient(W * 0.85, 0, 0, W * 0.85, 0, 520);
  halo.addColorStop(0, 'rgba(255, 90, 146, 0.35)');
  halo.addColorStop(1, 'rgba(255, 90, 146, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  // En-tête
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'alphabetic';
  const title = name?.trim() || 'Mon équipe';
  fitText(ctx, title, W - PAD * 2, 800, 44, DISPLAY, 22);
  ctx.fillText(title, PAD, PAD + 44);
  ctx.font = `600 20px ${BODY}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.fillText(`${team.length} Pokémon`, PAD, PAD + 80);

  // Cartes : une ligne de 6 (les places vides restent en pointillés).
  const slots = 6;
  const cardW = (W - PAD * 2 - GAP * (slots - 1)) / slots;
  const cardH = 340;
  const top = 170;
  for (let i = 0; i < slots; i++) {
    const x = PAD + i * (cardW + GAP);
    const p = team[i];
    roundRect(ctx, x, top, cardW, cardH, 20);
    if (!p) {
      ctx.setLineDash([8, 8]);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.setLineDash([]);
      continue;
    }
    const c1 = typeColor(p.types[0]?.slug ?? 'normal');
    const c2 = typeColor(p.types[1]?.slug ?? p.types[0]?.slug ?? 'normal');
    const card = ctx.createLinearGradient(x, top, x + cardW, top + cardH);
    card.addColorStop(0, `${c1}55`);
    card.addColorStop(1, `${c2}33`);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fill();
    ctx.fillStyle = card;
    ctx.fill();
    ctx.strokeStyle = `${c1}aa`;
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.font = `700 15px ${DISPLAY}`;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.fillText(pad(speciesIdOf(p)), x + 14, top + 28);

    const img = images[i];
    const size = cardW - 24;
    if (img) {
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;
      ctx.drawImage(img, x + 12, top + 40, size, size);
      ctx.restore();
    }

    const label = p.nameFr ?? p.nameEn ?? p.slug;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    fitText(ctx, label, cardW - 20, 800, 20, DISPLAY);
    ctx.fillText(label, x + cardW / 2, top + 40 + size + 34);

    // Types : pastilles empilées, centrées.
    let ty = top + 40 + size + 56;
    for (const t of p.types) {
      const text = t.labelFr ?? t.slug;
      ctx.font = `700 14px ${BODY}`;
      const tw = ctx.measureText(text).width + 22;
      roundRect(ctx, x + (cardW - tw) / 2, ty, tw, 26, 13);
      ctx.fillStyle = typeColor(t.slug);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.fillText(text, x + cardW / 2, ty + 18);
      ty += 32;
    }
    ctx.textAlign = 'left';
  }

  // Pied : nom du site.
  ctx.font = `800 20px ${DISPLAY}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.textAlign = 'right';
  ctx.fillText('Pokéclopédie', W - PAD, H - 30);
  ctx.textAlign = 'left';

  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Image impossible à créer'))), 'image/png'));
}

const fileName = (name?: string) =>
  `equipe-${
    (name ?? 'pokemon')
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/[^a-zA-Z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .toLowerCase() || 'pokemon'
  }.png`;

/** Télécharge l'image de l'équipe. */
export async function downloadTeamImage(team: PokemonSummary[], name?: string) {
  const blob = await renderTeamImage(team, name);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName(name);
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
