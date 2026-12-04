import { StrictMode, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes, Link, useParams } from 'react-router-dom';
import { Layout } from './components/Layout';
import { PokemonProvider } from './hooks/usePokemonList';
import { PokedexPage } from './pages/PokedexPage';
import { whenIdle } from './lib/idle';
import './styles/global.css';

// Le Pokédex (page d'accueil) reste dans le bundle principal ; les autres pages sont des chunks séparés,
// téléchargés dès que le navigateur est inactif pour que la navigation reste instantanée.
const pageLoaders = {
  cards: () => import('./pages/CardsPage').then((m) => ({ default: m.CardsPage })),
  set: () => import('./pages/SetPage').then((m) => ({ default: m.SetPage })),
  compare: () => import('./pages/ComparePage').then((m) => ({ default: m.ComparePage })),
  regions: () => import('./pages/RegionsPage').then((m) => ({ default: m.RegionsPage })),
  team: () => import('./pages/TeamPage').then((m) => ({ default: m.TeamPage })),
};
const CardsPage = lazy(pageLoaders.cards);
const SetPage = lazy(pageLoaders.set);
const ComparePage = lazy(pageLoaders.compare);
const RegionsPage = lazy(pageLoaders.regions);
const TeamPage = lazy(pageLoaders.team);

whenIdle(() => Object.values(pageLoaders).forEach((load) => load().catch(() => undefined)));

function LegacyPokemonRedirect() {
  return <Navigate to={`/?p=${useParams().id}`} replace />;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <PokemonProvider>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<PokedexPage />} />
            <Route path="pokedex" element={<Navigate to="/" replace />} />
            <Route path="pokedex/:id" element={<LegacyPokemonRedirect />} />
            <Route path="sets" element={<Navigate to="/" replace />} />
            <Route path="sets/:lang/:id" element={<SetPage />} />
            <Route path="cards" element={<CardsPage />} />
            <Route path="comparer" element={<ComparePage />} />
            <Route path="regions" element={<RegionsPage />} />
            <Route path="equipe" element={<TeamPage />} />
            <Route
              path="*"
              element={
                <p className="status">
                  Page introuvable. <Link to="/">Retour à l'accueil</Link>
                </p>
              }
            />
          </Route>
        </Routes>
      </PokemonProvider>
    </BrowserRouter>
  </StrictMode>,
);
