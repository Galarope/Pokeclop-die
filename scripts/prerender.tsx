// Pré-rendu du squelette de la page d'accueil dans dist/index.html (lancé par `npm run build`, après vite build).
// Sans attendre le JS, le navigateur affiche l'en-tête, le titre, les mascottes, les filtres et les tuiles fantômes :
// premier affichage et LCP ne dépendent plus que du HTML et du CSS. Au démarrage, Preact réutilise ces nœuds.
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToString } from 'react-dom/server';
import { StaticRouter } from 'react-router-dom/server';
import { App } from '../src/App';

const file = join(dirname(fileURLToPath(import.meta.url)), '../dist/index.html');
const ROOT = '<div id="root"></div>';

const html = await readFile(file, 'utf8');
if (!html.includes(ROOT)) throw new Error(`${ROOT} introuvable dans ${file}`);
const shell = renderToString(
  <StaticRouter location="/">
    <App />
  </StaticRouter>,
);
if (!shell.includes('page-hero')) throw new Error('Pré-rendu inattendu : en-tête du Pokédex absent');

// La feuille de style (~13 Ko gzip, unique) est intégrée à la page : un aller-retour réseau bloquant de moins avant le premier affichage.
const STYLESHEET = /<link rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"[^>]*>/;
const css = html.match(STYLESHEET);
if (!css) throw new Error('Feuille de style de Vite introuvable dans index.html');
const styles = await readFile(join(dirname(file), css[1]), 'utf8');

await writeFile(file, html.replace(ROOT, `<div id="root">${shell}</div>`).replace(STYLESHEET, () => `<style>${styles}</style>`));
console.log(`Squelette pré-rendu (${(shell.length / 1024).toFixed(1)} Ko) et CSS intégré (${(styles.length / 1024).toFixed(1)} Ko) → ${file}`);
