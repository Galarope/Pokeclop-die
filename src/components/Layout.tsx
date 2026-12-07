import { Suspense, useEffect, useRef } from 'react';
import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { Mustebouee } from './Mustebouee';
import { CaptureCounter } from './CaptureDex';
import { WildPokemon } from './WildPokemon';
import { QuickSearch } from './QuickSearch';
import { CursorPicker } from './CursorPicker';
import { SettingsButton } from './Settings';
import { Loading } from './Status';
import { useTiltEffect } from '../hooks/useTiltEffect';
import { useSettings } from '../lib/settings';
import { currentBall, useUnlockedIds } from '../lib/rewards';

/** Pokéball du logo et du compteur : attribut data-ball sur <html> (posé dès le chargement par index.html). */
function BallSync() {
  const { ball: choice } = useSettings();
  const ball = currentBall(choice, useUnlockedIds()).value;
  useEffect(() => {
    const root = document.documentElement;
    if (ball === 'poke') delete root.dataset.ball;
    else root.dataset.ball = ball;
  }, [ball]);
  return null;
}

export function Layout() {
  const { pathname } = useLocation();
  // Pas d'animation d'entrée pour la première page : partant d'une opacité nulle, elle retardait le LCP (le texte
  // pré-rendu n'est compté qu'une fois visible). Elle rejoue ensuite à chaque navigation.
  const firstPath = useRef(pathname);
  const navigated = useRef(false);
  if (pathname !== firstPath.current) navigated.current = true;
  useTiltEffect();
  const { wild } = useSettings();
  return (
    <>
      <div className="backdrop" aria-hidden="true">
        <span className="blob blob-1" />
        <span className="blob blob-2" />
        <span className="blob blob-3" />
      </div>
      <a href="#main" className="skip">
        Aller au contenu
      </a>
      <header className="site-header">
        <div className="container header-inner">
          <Link to="/" className="brand">
            <span className="ball" aria-hidden="true" /> <span className="brand-name">Pokéclopédie</span>
          </Link>
          <nav aria-label="Navigation principale">
            <NavLink to="/" end>Pokédex</NavLink>
            <NavLink to="/cards">Cartes</NavLink>
            <NavLink to="/regions">Régions</NavLink>
            <NavLink to="/equipe">Équipe & types</NavLink>
          </nav>
          <QuickSearch />
          <CaptureCounter />
          <CursorPicker />
          <SettingsButton />
          <a className="kofi-link" href="https://ko-fi.com/galarope" target="_blank" rel="noopener noreferrer" title="Me soutenir sur Ko-fi">
            <span aria-hidden="true">☕</span> <span className="kofi-label">Ko-fi</span>
            <span className="sr-only"> (nouvel onglet)</span>
          </a>
        </div>
      </header>
      <main id="main" className="container" tabIndex={-1}>
        {/* Clé = chemin : l'animation d'entrée rejoue à chaque changement de page (pas pour les paramètres d'URL). */}
        <div className={navigated.current ? 'page page-enter' : 'page'} key={pathname}>
          {/* Les pages secondaires sont chargées à la demande (voir main.tsx). */}
          <Suspense fallback={<Loading label="Chargement de la page…" />}>
            <Outlet />
          </Suspense>
        </div>
      </main>
      <footer className="site-footer container">
        <p>
          Données : <a href="https://pokeapi.co">PokéAPI</a> et <a href="https://tcgdex.dev">TCGdex</a>. Projet non officiel ; Pokémon et le JCC Pokémon sont des marques de
          leurs propriétaires. Les données absentes des sources sont signalées par « — », jamais inventées.
        </p>
      </footer>
      <Mustebouee />
      {wild && <WildPokemon />}
      <BallSync />
    </>
  );
}
