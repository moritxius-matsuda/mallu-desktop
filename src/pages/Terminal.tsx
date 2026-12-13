import { useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import '@xterm/xterm/css/xterm.css';
import { api, errorText } from '../api';
import { useApp } from '../App';
import { Empty, Page } from '../ui';

/* SSH-Terminal mit Tabs. Jede Sitzung startet das ssh-Programm des Systems, also gelten ~/.ssh/config und Schlüssel.
   Die Komponente bleibt eingehängt, damit Sitzungen beim Seitenwechsel weiterlaufen. */

type Tab = { key: number; node: string; title: string };

export function Terminal({ visible }: { visible: boolean }) {
  const { config, sshRequest, go } = useApp();
  const nodes = config.nodes.filter((n) => n.ssh_host);
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [active, setActive] = useState<number | null>(null);
  const [pick, setPick] = useState('');
  const counter = useRef(0);

  function open(nodeId: string) {
    const n = config.nodes.find((x) => x.id === nodeId);
    if (!n) return;
    const key = ++counter.current;
    setTabs((t) => [...t, { key, node: n.id, title: n.name }]);
    setActive(key);
  }

  useEffect(() => {
    if (sshRequest) open(sshRequest.node);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sshRequest]);

  function close(key: number) {
    setTabs((t) => {
      const rest = t.filter((x) => x.key !== key);
      if (active === key) setActive(rest.at(-1)?.key ?? null);
      return rest;
    });
  }

  return (
    <Page
      title="SSH-Terminal"
      lead="Verbindet über das ssh-Programm deines Systems. Schlüssel und ~/.ssh/config gelten wie im normalen Terminal."
      actions={
        <>
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            <option value="">Node wählen</option>
            {nodes.map((n) => <option key={n.id} value={n.id}>{n.name} ({n.ssh_user || 'root'}@{n.ssh_host})</option>)}
          </select>
          <button className="btn btn-primary" disabled={!pick} onClick={() => open(pick)}>Verbinden</button>
        </>
      }
    >
      {nodes.length === 0 && <Empty>Bei keinem Node ist ein SSH-Host eingetragen. <button className="link" onClick={() => go('settings')}>Zu den Einstellungen</button></Empty>}
      {tabs.length > 0 && (
        <div className="term-tabs" role="tablist">
          {tabs.map((t) => (
            <div key={t.key} className={`term-tab ${t.key === active ? 'on' : ''}`}>
              <button role="tab" aria-selected={t.key === active} onClick={() => setActive(t.key)}>{t.title}</button>
              <button className="x" aria-label={`${t.title} schließen`} onClick={() => close(t.key)}>×</button>
            </div>
          ))}
        </div>
      )}
      <div className="term-area">
        {tabs.map((t) => <Session key={t.key} node={t.node} shown={visible && t.key === active} />)}
      </div>
    </Page>
  );
}

function Session({ node, shown }: { node: string; shown: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const fitRef = useRef<FitAddon | null>(null);
  const sidRef = useRef<string | null>(null);

  useEffect(() => {
    const term = new XTerm({
      cursorBlink: true,
      fontFamily: '"Geist Mono", ui-monospace, Menlo, Consolas, monospace',
      fontSize: 13,
      theme: { background: '#050505', foreground: '#EDEDED', cursor: '#7AA2FF', selectionBackground: '#2563EB66' },
    });
    const fit = new FitAddon();
    fitRef.current = fit;
    term.loadAddon(fit);
    term.open(ref.current!);
    fit.fit();

    let disposed = false;
    const unlisten: (() => void)[] = [];
    const decode = (b64: string) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

    (async () => {
      try {
        const sid = await api.sshOpen(node, term.cols, term.rows);
        if (disposed) { api.sshClose(sid); return; }
        sidRef.current = sid;
        unlisten.push(await listen<string>(`ssh-data:${sid}`, (e) => term.write(decode(e.payload))));
        unlisten.push(await listen(`ssh-exit:${sid}`, () => term.write('\r\n\x1b[2m[Verbindung beendet]\x1b[0m\r\n')));
      } catch (e) {
        term.write(`\x1b[31m${errorText(e).replace(/\n/g, "\r\n")}\x1b[0m\r\n`);
      }
    })();

    const onData = term.onData((d) => { if (sidRef.current) api.sshWrite(sidRef.current, d).catch(() => {}); });
    const onResize = term.onResize(({ cols, rows }) => { if (sidRef.current) api.sshResize(sidRef.current, cols, rows).catch(() => {}); });
    const ro = new ResizeObserver(() => { try { fit.fit(); } catch { /* unsichtbar */ } });
    ro.observe(ref.current!);

    return () => {
      disposed = true;
      ro.disconnect();
      onData.dispose();
      onResize.dispose();
      unlisten.forEach((u) => u());
      if (sidRef.current) api.sshClose(sidRef.current);
      term.dispose();
    };
  }, [node]);

  useEffect(() => {
    if (shown) requestAnimationFrame(() => { try { fitRef.current?.fit(); } catch { /* */ } });
  }, [shown]);

  return <div className="term" ref={ref} hidden={!shown} />;
}
