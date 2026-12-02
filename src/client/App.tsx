import { useCallback, useEffect, useState } from 'react';
import { apiGet } from './api';
import type { Bootstrap } from './types';
import { KasirScreen } from './screens/KasirScreen';
import { StockScreen } from './screens/StockScreen';
import { TransferScreen } from './screens/TransferScreen';

export function App() {
  const [route, setRoute] = useState(window.location.hash || '#/kasir');
  const [bootstrap, setBootstrap] = useState<Bootstrap | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(() => { apiGet<Bootstrap>('/api/bootstrap').then(setBootstrap).catch((err) => setError(err.message)); }, []);
  useEffect(() => {
    const onHash = () => setRoute(window.location.hash || '#/kasir');
    window.addEventListener('hashchange', onHash); refresh();
    return () => window.removeEventListener('hashchange', onHash);
  }, [refresh]);
  return <main className="app-shell">
    <nav className="module-nav" aria-label="Modul utama"><h1>KasirSendiri</h1><a href="#/kasir" aria-current={route === '#/kasir' ? 'page' : undefined}>Kasir</a><a href="#/stok" aria-current={route === '#/stok' ? 'page' : undefined}>Stok</a><a href="#/transfer" aria-current={route === '#/transfer' ? 'page' : undefined}>Transfer</a></nav>
    {error && <p className="error-banner" role="alert">{error}</p>}
    {!bootstrap && !error && <p className="loading" role="status">Memuat data operasional…</p>}
    {bootstrap && route === '#/kasir' && <KasirScreen bootstrap={bootstrap} onPosted={refresh} />}
    {bootstrap && route === '#/stok' && <StockScreen bootstrap={bootstrap} />}
    {bootstrap && route === '#/transfer' && <TransferScreen bootstrap={bootstrap} onChanged={refresh} />}
  </main>;
}
