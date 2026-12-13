import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, errorText, type Config } from './api';
import { Overview } from './pages/Overview';
import { Cluster } from './pages/Cluster';
import { Quicksrv } from './pages/Quicksrv';
import { AffordableBytes } from './pages/AffordableBytes';
import { Terminal } from './pages/Terminal';
import { Settings } from './pages/Settings';

export type PageId = 'overview' | 'cluster' | 'quicksrv' | 'affordablebytes' | 'terminal' | 'settings';

type Ctx = {
  config: Config;
  reloadConfig: () => Promise<void>;
  go: (page: PageId, sshNode?: string) => void;
  sshRequest: { node: string; n: number } | null;
};

const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => useContext(AppCtx)!;

const NAV: { id: PageId; label: string; icon: string }[] = [
  { id: 'overview', label: 'Übersicht', icon: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z' },
  { id: 'cluster', label: 'Mail-Cluster', icon: 'M4 6h16v5H4zM4 13h16v5H4zM7 8.5h.01M7 15.5h.01' },
  { id: 'quicksrv', label: 'quicksrv.io', icon: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5' },
  { id: 'affordablebytes', label: 'AffordableBytes', icon: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5' },
  { id: 'terminal', label: 'Terminal', icon: 'M4 5h16v14H4zM7 9l3 3-3 3M12 15h5' },
  { id: 'settings', label: 'Einstellungen', icon: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 13a7.5 7.5 0 000-2l2-1.5-2-3.5-2.4 1a7.5 7.5 0 00-1.7-1L15 3.5h-4L10.7 6a7.5 7.5 0 00-1.7 1l-2.4-1-2 3.5 2 1.5a7.5 7.5 0 000 2l-2 1.5 2 3.5 2.4-1a7.5 7.5 0 001.7 1l.3 2.5h4l.3-2.5a7.5 7.5 0 001.7-1l2.4 1 2-3.5z' },
];

const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

export function App() {
  const [config, setConfig] = useState<Config | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState<PageId>('overview');
  const [sshRequest, setSshRequest] = useState<Ctx['sshRequest']>(null);

  const reloadConfig = useCallback(async () => {
    try {
      setConfig(await api.config());
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => { reloadConfig(); }, [reloadConfig]);

  const go = useCallback((p: PageId, sshNode?: string) => {
    if (sshNode) setSshRequest((r) => ({ node: sshNode, n: (r?.n ?? 0) + 1 }));
    setPage(p);
  }, []);

  async function openAdmin() {
    if (!config) return;
    try {
      await api.openSite('malu-admin', 'mal.lu Admin', config.admin_url);
    } catch (e) {
      setError(errorText(e));
    }
  }

  if (!config) return <div className="boot">{error ?? 'Lädt …'}</div>;

  return (
    <AppCtx.Provider value={{ config, reloadConfig, go, sshRequest }}>
      <div className="shell">
        <header className="top">
          <div className="top-in">
            <div className="brand">
              <img src="/mark-white.svg" alt="" width="22" height="22" />
              <span>mallu<small>desktop</small></span>
            </div>
            <nav className="pills" aria-label="Bereiche">
              {NAV.filter((n) => n.id !== 'settings').map((n) => (
                <button key={n.id} className={page === n.id ? 'on' : ''} aria-current={page === n.id ? 'page' : undefined} onClick={() => setPage(n.id)}>{n.label}</button>
              ))}
            </nav>
            <div className="top-actions">
              <button className="icon-btn" title="Einstellungen" aria-label="Einstellungen" aria-current={page === 'settings' ? 'page' : undefined} onClick={() => setPage('settings')}>
                <Icon d={NAV.find((n) => n.id === 'settings')!.icon} />
              </button>
              <button className="btn btn-primary btn-pill" onClick={openAdmin}>
                <Icon d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5" />mal.lu Admin
              </button>
            </div>
          </div>
        </header>
        <main className="main">
          {error && <p className="error banner" role="alert" onClick={() => setError(null)}>{error}</p>}
          {page === 'overview' && <Overview />}
          {page === 'cluster' && <Cluster />}
          {page === 'quicksrv' && <Quicksrv />}
          {page === 'affordablebytes' && <AffordableBytes />}
          {/* Terminal bleibt eingehängt, damit offene SSH-Sitzungen beim Seitenwechsel weiterlaufen. */}
          <div hidden={page !== 'terminal'} className="keep"><Terminal visible={page === 'terminal'} /></div>
          {page === 'settings' && <Settings />}
        </main>
      </div>
    </AppCtx.Provider>
  );
}
