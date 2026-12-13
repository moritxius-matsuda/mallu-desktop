import { useEffect, useState, type ReactNode } from 'react';
import { api, duration, errorText, providerName, type Json, type Node } from '../api';
import { useApp, type PageId } from '../App';
import { Empty, ErrorBox, Flag, Pill, Sparkline, useLoad, type Tone } from '../ui';
import { instanceList, instanceStatus } from './Quicksrv';

/* Übersicht im Stil eines Hosting-Dashboards: was Aufmerksamkeit braucht, Karten je Node mit Antwortzeit-Verlauf,
   rechts Cluster, Anbieter und Support. Aktualisiert sich alle 30 s. */

type Health = { ok: boolean; v: Json };

// Antwortzeiten bleiben über Seitenwechsel erhalten, damit die Linie nicht jedes Mal neu beginnt.
const latency: Record<string, number[]> = {};
const HISTORY = 40;

function useHealth(nodes: Node[]) {
  const [, tick] = useState(0);
  const load = useLoad(async () => {
    const entries = await Promise.all(
      nodes.map(async (n): Promise<[string, Health]> => {
        try {
          const v = await api.health(n.id);
          if (typeof v?.latency_ms === 'number') latency[n.id] = [...(latency[n.id] ?? []), v.latency_ms].slice(-HISTORY);
          return [n.id, { ok: true, v }];
        } catch (e) {
          return [n.id, { ok: false, v: errorText(e) }];
        }
      }),
    );
    return Object.fromEntries(entries) as Record<string, Health>;
  }, [nodes], 30_000);
  useEffect(() => tick((t) => t + 1), [load.data]);
  return load;
}

const nodeState = (h?: Health): { tone: Tone; label: string } =>
  !h ? { tone: 'off', label: 'Prüft' } : !h.ok ? { tone: 'bad', label: 'Offline' } : h.v?.status === 'ok' ? { tone: 'ok', label: 'Online' } : { tone: 'warn', label: 'Gestört' };

const hostOf = (n: Node) => n.ssh_host || n.api_url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');

export function Overview() {
  const { config, go } = useApp();
  const health = useHealth(config.nodes);

  const tokens = useLoad(async () => Object.fromEntries(await Promise.all(config.nodes.map(async (n) => [n.id, await api.secretHas(`node:${n.id}`).catch(() => false)] as const))), [config]);

  const cluster = useLoad(async () => {
    let last = 'Kein Node mit Admin-Token eingerichtet';
    for (const n of config.nodes) {
      if (!(await api.secretHas(`node:${n.id}`).catch(() => false))) continue;
      try {
        const [nodes, stats] = await Promise.all([api.node(n.id, 'GET', '/cluster/nodes'), api.node(n.id, 'GET', '/stats')]);
        return { via: n.name, nodes: nodes.nodes as Json[], stats };
      } catch (e) {
        last = `${n.name}: ${errorText(e)}`;
      }
    }
    throw last;
  }, [config], 30_000);

  const qs = useLoad(async () => ((await api.secretHas('quicksrv').catch(() => false)) ? instanceList(await api.qs('GET', '/instances')) : null), [], 60_000);
  const ab = useLoad(async () => {
    if (!(await api.secretHas('affordablebytes').catch(() => false))) return null;
    const [services, credit, tickets] = await Promise.all([
      api.ab('GET', '/auth/services').catch(() => null),
      api.ab('GET', '/user/credit?limit=1&offset=0').catch(() => null),
      api.ab('GET', '/user/tickets').catch(() => null),
    ]);
    return { services: services ? instanceList(services.services ?? services) : null, credit, tickets: tickets ? instanceList(tickets.tickets ?? tickets) : null };
  }, [], 60_000);

  // Was Aufmerksamkeit braucht, aus allen Quellen zusammengetragen.
  const attention: { tone: Tone; text: ReactNode; action?: { label: string; page: PageId } }[] = [];
  for (const n of config.nodes) {
    const h = health.data?.[n.id];
    if (h && !h.ok) attention.push({ tone: 'bad', text: <><b>{n.name}</b> ist nicht erreichbar</>, action: { label: 'Cluster', page: 'cluster' } });
    else if (h && h.v?.status !== 'ok') attention.push({ tone: 'warn', text: <><b>{n.name}</b> meldet „{String(h.v?.status ?? h.v?.http_status)}“</>, action: { label: 'Cluster', page: 'cluster' } });
    if (tokens.data && !tokens.data[n.id]) attention.push({ tone: 'info', text: <>Für <b>{n.name}</b> ist kein Admin-Token hinterlegt</>, action: { label: 'Einstellungen', page: 'settings' } });
  }
  for (const n of cluster.data?.nodes ?? []) if (!n.online) attention.push({ tone: 'bad', text: <>Cluster: <b>{n.hostname || n.node_id}</b> meldet sich nicht mehr</>, action: { label: 'Cluster', page: 'cluster' } });
  if ((cluster.data?.stats.queue_pending ?? 0) > 20) attention.push({ tone: 'warn', text: <><b>{cluster.data!.stats.queue_pending}</b> Mails warten in der Warteschlange</>, action: { label: 'Ansehen', page: 'cluster' } });
  for (const i of qs.data ?? []) {
    const s = instanceStatus(i);
    if (s.tone !== 'ok') attention.push({ tone: s.tone === 'bad' ? 'bad' : 'warn', text: <>quicksrv.io: <b>{i.hostname ?? i.name ?? `#${i.id}`}</b> ist „{s.label}“</>, action: { label: 'quicksrv.io', page: 'quicksrv' } });
  }

  const problems = attention.filter((a) => a.tone === 'bad').length;
  const s = cluster.data?.stats;
  const online = cluster.data?.nodes.filter((n) => n.online).length ?? 0;
  const leader = cluster.data?.nodes.find((n) => n.leader);
  const credit = ab.data?.credit?.credit ?? ab.data?.credit?.balance;

  return (
    <section className="page">
      <header className="hero">
        <h1>Übersicht</h1>
        <p className="system-state">
          <Pill tone={problems ? 'bad' : attention.length ? 'warn' : 'ok'}>
            {problems ? `${problems} ${problems === 1 ? 'Problem' : 'Probleme'}` : attention.length ? 'Läuft, mit Hinweisen' : 'Alle Systeme laufen'}
          </Pill>
        </p>
      </header>

      {attention.length > 0 && (
        <section className="block">
          <h2 className="block-title">Braucht Aufmerksamkeit <span>{attention.length}</span></h2>
          <ul className="attention">
            {attention.map((a, i) => (
              <li key={i}>
                <i className={`dot d-${a.tone}`} />
                <span>{a.text}</span>
                {a.action && <button className="ghost-link" onClick={() => go(a.action!.page)}>{a.action.label} ›</button>}
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="dash">
        <section className="block">
          <div className="block-head">
            <h2 className="block-title">Mail-Nodes <span>{config.nodes.length}</span></h2>
            <button className="ghost-link" onClick={() => go('cluster')}>Alle ansehen</button>
          </div>
          {config.nodes.length === 0 ? (
            <div className="tile"><Empty>Noch keine Nodes. <button className="link" onClick={() => go('settings')}>Jetzt einrichten</button></Empty></div>
          ) : (
            <div className="server-grid">
              {config.nodes.map((n) => {
                const h = health.data?.[n.id];
                const st = nodeState(h);
                const lat = latency[n.id] ?? [];
                const raftNode = cluster.data?.nodes.find((c) => c.node_id === h?.v?.node);
                return (
                  <article key={n.id} className="tile server">
                    <div className="server-head">
                      <span className={`avatar a-${n.provider || 'other'}`} aria-hidden="true">{(providerName(n.provider)[0] ?? 'N').toUpperCase()}</span>
                      <div className="server-name">
                        <b>{n.name}</b>
                        <small>{providerName(n.provider)}{h?.ok && h.v?.version ? ` · v${h.v.version}` : ''}{raftNode?.leader ? ' · Leader' : ''}</small>
                      </div>
                      <Pill tone={st.tone}>{st.label}</Pill>
                    </div>
                    <div className="server-metric">
                      <small>{lat.length ? `Antwort ${lat[lat.length - 1]} ms` : h && !h.ok ? String(h.v).slice(0, 60) : ''}</small>
                      {h?.ok && h.v?.uptime_secs != null && <small>Läuft seit {duration(h.v.uptime_secs)}</small>}
                    </div>
                    <Sparkline values={lat} tone={st.tone === 'off' ? 'info' : st.tone} label={`Antwortzeiten von ${n.name}`} />
                    <div className="server-foot">
                      {n.country && <Flag code={n.country} />}
                      <span>{n.city || 'Standort nicht angegeben'}</span>
                      <span className="sep">·</span>
                      <code>{hostOf(n)}</code>
                      {n.ssh_host && <button className="ghost-link push" onClick={() => go('terminal', n.id)}>SSH ›</button>}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <aside className="side-col">
          <section className="block">
            <div className="block-head">
              <h2 className="block-title">Cluster</h2>
              <button className="ghost-link" onClick={() => go('cluster')}>Details</button>
            </div>
            <div className="tile list-tile">
              <ErrorBox error={cluster.error} />
              {s && (
                <>
                  <Row label="Nodes online" value={<span className={online === cluster.data!.nodes.length ? 'ok-text' : 'error-text'}>{online} von {cluster.data!.nodes.length}</span>} />
                  <Row label="Leader" value={leader?.hostname || leader?.node_id || '–'} />
                  <Row label="Postfächer" value={`${s.accounts} in ${s.domains} Domains`} />
                  <Row label="Warteschlange" value={s.queue_pending} />
                  <Row label="Zugestellt / abgelehnt 24 h" value={`${s.delivered_24h} / ${s.rejected_24h}`} />
                </>
              )}
            </div>
          </section>

          <section className="block">
            <h2 className="block-title">Anbieter</h2>
            <div className="tile list-tile">
              <Row
                label={<button className="row-link" onClick={() => go('quicksrv')}>quicksrv.io</button>}
                value={qs.data ? `${qs.data.length} Server` : qs.error ? <span className="error-text">Fehler</span> : 'kein Schlüssel'}
              />
              <Row
                label={<button className="row-link" onClick={() => go('affordablebytes')}>AffordableBytes</button>}
                value={ab.data?.services ? `${ab.data.services.length} ${ab.data.services.length === 1 ? 'Dienst' : 'Dienste'}` : ab.data ? <span className="error-text">API nicht erreichbar</span> : 'kein Schlüssel'}
              />
              {credit != null && <Row label="Guthaben AffordableBytes" value={`${credit} €`} />}
              <div className="row-actions-line">
                <button className="ghost-link" onClick={() => api.openSite('quicksrv-panel', 'quicksrv.io', config.quicksrv_panel)}>quicksrv-Panel ›</button>
                <button className="ghost-link" onClick={() => api.openSite('ab-panel', 'AffordableBytes', config.affordablebytes_panel)}>AB-Panel ›</button>
              </div>
            </div>
          </section>

          {!!ab.data?.tickets?.length && (
            <section className="block">
              <div className="block-head">
                <h2 className="block-title">Support <span>{ab.data.tickets.length}</span></h2>
                <button className="ghost-link" onClick={() => go('affordablebytes')}>Neue Anfrage</button>
              </div>
              <div className="tile list-tile">
                {ab.data.tickets.slice(0, 3).map((t, i) => (
                  <div key={t.id ?? i} className="ticket-row">
                    <b>{t.subject ?? `Ticket ${t.id}`}</b>
                    <small><i className={`dot d-${/close/i.test(String(t.status)) ? 'off' : 'info'}`} />{String(t.status ?? '')}</small>
                  </div>
                ))}
              </div>
            </section>
          )}
        </aside>
      </div>
    </section>
  );
}

function Row({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <div className="kv">
      <span>{label}</span>
      <b>{value}</b>
    </div>
  );
}
