import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { errorText } from './api';

/* Kleine Bausteine, die alle Seiten teilen. */

export function useLoad<T>(load: () => Promise<T>, deps: unknown[], intervalMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const run = useCallback(load, deps);
  const reload = useCallback(async () => {
    setLoading(true);
    try {
      setData(await run());
      setError(null);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setLoading(false);
    }
  }, [run]);
  useEffect(() => {
    reload();
    if (!intervalMs) return;
    const t = setInterval(reload, intervalMs);
    return () => clearInterval(t);
  }, [reload, intervalMs]);
  return { data, error, loading, reload };
}

export function Page({ title, lead, actions, children }: { title: string; lead?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1>{title}</h1>
          {lead && <p className="lead">{lead}</p>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

export function Card({ title, aside, children, className = '' }: { title?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={`card ${className}`}>
      {(title || aside) && (
        <div className="card-head">
          {title && <h2>{title}</h2>}
          {aside}
        </div>
      )}
      {children}
    </div>
  );
}

export type Tone = 'ok' | 'warn' | 'bad' | 'off' | 'info';
export const Badge = ({ tone, children }: { tone: Tone; children: ReactNode }) => <span className={`badge b-${tone}`}><i />{children}</span>;

export const ErrorBox = ({ error }: { error: string | null }) => (error ? <p className="error" role="alert">{error}</p> : null);

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}

/* Knopf für Aktionen mit Rückfrage und Ergebnisanzeige. */
export function ActionButton({ label, confirm, run, done, variant = 'line', disabled }: {
  label: string;
  confirm?: string;
  run: () => Promise<unknown>;
  done?: (result: unknown) => void;
  variant?: 'line' | 'primary' | 'danger';
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function click() {
    if (confirm && !window.confirm(confirm)) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await run();
      setMsg({ ok: true, text: 'Erledigt' });
      done?.(r);
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
      setTimeout(() => setMsg((m) => (m?.ok ? null : m)), 4000);
    }
  }
  return (
    <span className="action">
      <button className={`btn btn-${variant}`} onClick={click} disabled={busy || disabled}>{busy ? '…' : label}</button>
      {msg && <small className={msg.ok ? 'ok-text' : 'error-text'} role="status">{msg.text}</small>}
    </span>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="empty">{children}</p>;
}

/* Verlaufslinie wie ein kleines Diagramm. Werte von links (alt) nach rechts (neu). */
export function Sparkline({ values, tone = 'ok', label }: { values: number[]; tone?: Tone; label?: string }) {
  const w = 400, h = 56, pad = 6;
  if (values.length < 2) return <div className="spark spark-empty" aria-hidden="true" />;
  const max = Math.max(...values), min = Math.min(...values);
  const span = Math.max(max - min, max * 0.25, 1);
  const pts = values.map((v, i) => [pad + (i / (values.length - 1)) * (w - 2 * pad), h - pad - ((v - min) / span) * (h - 2 * pad)] as const);
  // Weiche Kurve durch alle Punkte (Catmull-Rom als kubische Bézier).
  let d = `M${pts[0][0]},${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [p0, p1, p2, p3] = [pts[i - 1] ?? pts[i], pts[i], pts[i + 1], pts[i + 2] ?? pts[i + 1]];
    d += ` C${p1[0] + (p2[0] - p0[0]) / 6},${p1[1] + (p2[1] - p0[1]) / 6} ${p2[0] - (p3[0] - p1[0]) / 6},${p2[1] - (p3[1] - p1[1]) / 6} ${p2[0]},${p2[1]}`;
  }
  const last = pts[pts.length - 1];
  return (
    <div className={`spark t-${tone}`} role="img" aria-label={label}>
      <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" aria-hidden="true">
        <path d={`${d} L${last[0]},${h} L${pts[0][0]},${h} Z`} fill="currentColor" fillOpacity=".07" />
        <path d={d} fill="none" stroke="currentColor" strokeWidth="2" vectorEffect="non-scaling-stroke" />
      </svg>
      {/* Punkt als HTML, damit er bei verzerrtem SVG rund bleibt. */}
      <i className="spark-dot" style={{ left: `${(last[0] / w) * 100}%`, top: `${(last[1] / h) * 100}%` }} />
    </div>
  );
}

/* Kleine Flaggen als SVG, weil Windows Flaggen-Emojis nicht darstellt. Unbekannte Länder zeigen den Code. */
const FLAGS: Record<string, string[]> = {
  DE: ['#000', '#DD0000', '#FFCE00'],
  NL: ['#AE1C28', '#FFF', '#21468B'],
  LU: ['#EF3340', '#FFF', '#00A3E0'],
  AT: ['#ED2939', '#FFF', '#ED2939'],
};
export function Flag({ code }: { code: string }) {
  const c = code.toUpperCase();
  if (FLAGS[c]) {
    return (
      <svg className="flag" viewBox="0 0 3 2" aria-label={c}>
        {FLAGS[c].map((col, i) => <rect key={i} y={(i * 2) / 3} width="3" height={2 / 3 + 0.01} fill={col} />)}
      </svg>
    );
  }
  if (c === 'GB' || c === 'UK') {
    return (
      <svg className="flag" viewBox="0 0 60 40" aria-label="GB">
        <rect width="60" height="40" fill="#012169" />
        <path d="M0,0 60,40M60,0 0,40" stroke="#FFF" strokeWidth="8" />
        <path d="M0,0 60,40M60,0 0,40" stroke="#C8102E" strokeWidth="3" />
        <path d="M30,0V40M0,20H60" stroke="#FFF" strokeWidth="12" />
        <path d="M30,0V40M0,20H60" stroke="#C8102E" strokeWidth="7" />
      </svg>
    );
  }
  return c ? <span className="flag-code">{c}</span> : null;
}

export function Pill({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <span className={`pill p-${tone}`}><i />{children}</span>;
}
