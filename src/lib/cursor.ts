/** Clés du stockage local (exportées pour la sauvegarde). */
export const CURSOR_KEY = 'pokeclopedie:cursor';
export const CURSOR_SIZE_KEY = 'pokeclopedie:cursor-size';

/** Tailles proposées (plus grand côté du curseur, en px). Les navigateurs plafonnent à 128 px. */
export const CURSOR_SIZES = [
  { size: 28, label: 'Petit' },
  { size: 40, label: 'Normal' },
  { size: 56, label: 'Grand' },
  { size: 72, label: 'Très grand' },
] as const;
export const DEFAULT_CURSOR_SIZE = 40;
export const isCursorSize = (n: number) => CURSOR_SIZES.some((s) => s.size === n);

/** Curseurs dessinés à la main (public/cursors/*.png, 40x30). */
export const CUSTOM_CURSORS = [
  { id: 'mustebouee', label: 'Mustébouée' },
  { id: 'axoloto', label: 'Axoloto' },
  { id: 'pikachu', label: 'Pikachu' },
] as const;

export const isCustomCursor = (v: string) => CUSTOM_CURSORS.some((c) => c.id === v);

/** Identifiant stocké d'un curseur Pokémon : « p:25 ». */
export const pokemonCursorId = (id: number) => `p:${id}`;
export const parsePokemonCursor = (v: string): number | undefined => {
  const m = /^p:(\d{1,5})$/.exec(v);
  return m ? Number(m[1]) : undefined;
};

/**
 * Fabrique la valeur CSS d'un curseur (`url("data:…") x y`, point actif au centre) à la taille demandée.
 * - Miniature Pokémon : marges transparentes rognées et léger contour sombre pour rester visible sur tous les fonds.
 * - Pixel art (curseurs dessinés à la main) : image entière, agrandie sans lissage pour garder des pixels nets.
 * Exécuté une seule fois par choix et par taille ; le résultat (quelques Ko) est mis en cache par l'appelant.
 */
export async function makeCursor(src: string, size: number, { pixelArt = false } = {}): Promise<string> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  const full = document.createElement('canvas');
  full.width = w;
  full.height = h;
  const ctx = full.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas indisponible');
  ctx.drawImage(img, 0, 0);

  let [x0, y0, x1, y1] = [0, 0, w - 1, h - 1];
  if (!pixelArt) {
    const { data } = ctx.getImageData(0, 0, w, h);
    [x0, y0, x1, y1] = [w, h, -1, -1];
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (data[(y * w + x) * 4 + 3] > 16) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          if (y > y1) y1 = y;
        }
      }
    }
    if (x1 < 0) [x0, y0, x1, y1] = [0, 0, w - 1, h - 1];
  }
  const bw = x1 - x0 + 1;
  const bh = y1 - y0 + 1;
  const margin = pixelArt ? 0 : 4;
  const k = Math.min((size - margin) / bw, (size - margin) / bh);
  const dw = Math.max(1, Math.round(bw * k));
  const dh = Math.max(1, Math.round(bh * k));

  const out = document.createElement('canvas');
  out.width = pixelArt ? dw : size;
  out.height = pixelArt ? dh : size;
  const o = out.getContext('2d');
  if (!o) throw new Error('Canvas indisponible');
  o.imageSmoothingEnabled = !(pixelArt && k >= 1);
  o.imageSmoothingQuality = 'high';
  if (!pixelArt) {
    o.shadowColor = 'rgba(0, 0, 0, 0.6)';
    o.shadowBlur = 2;
  }
  o.drawImage(full, x0, y0, bw, bh, Math.round((out.width - dw) / 2), Math.round((out.height - dh) / 2), dw, dh);
  return `url("${out.toDataURL('image/png')}") ${Math.floor(out.width / 2)} ${Math.floor(out.height / 2)}`;
}
