import { useState } from 'react';
import { ago, api, bytes, duration, providerName, type Json } from '../api';
import { useApp } from '../App';
import { ActionButton, Badge, Card, Empty, ErrorBox, Page, Stat, useLoad } from '../ui';

/* Mail-Cluster: Nodes laut Raft-Sicht, Kennzahlen und Aktionen je Node über die Admin-API von mallu-mail. */
export function Cluster() {
  const { config, go } = useApp();
  const nodes = config.nodes.filter((n) => n.api_url);
  const [via, setVia] = useState(nodes[0]?.id ?? '');

  const view = useLoad(async () => {
    if (!via) throw 'Kein Node mit API-Adresse eingerichtet';
    const [cluster, stats, queue] = await Promise.all([
      api.node(via, 'GET', '/cluster/nodes'),
      api.node(via, 'GET', '/stats'),
      api.node(via, 'GET', '/queue?limit=50'),
    ]);
    return { cluster, stats, queue: (queue.messages ?? []) as Json[] };
  }, [via], 20_000);

  if (nodes.length === 0) {
    return (
      <Page title="Mail-Cluster">
        <Empty>Noch kein Node mit API-Adresse. <button className="link" onClick={() => go('settings')}>Zu den Einstellungen</button></Empty>
      </Page>
    );
  }

  const s = view.data?.stats;
  return (
    <Page
      title="Mail-Cluster"
      lead="Alle Nodes von mallu Mail. Aktionen wirken auf den jeweiligen Node."
      actions={
        <>
          <label className="inline">
            Abfragen über
            <select value={via} onChange={(e) => setVia(e.target.value)}>
              {nodes.map((n) => <option key={n.id} value={n.id}>{n.name}</option>)}
            </select>
          </label>
          <button className="btn btn-line" onClick={view.reload}>Aktualisieren</button>
        </>
      }
    >
      <ErrorBox error={view.error} />

      {s && (
        <Card title="Kennzahlen">
          <div className="stats">
            <Stat label="Domains" value={s.domains} />
            <Stat label="Postfächer" value={s.accounts} />
            <Stat label="Aliase" value={s.aliases} />
            <Stat label="Nachrichten" value={s.messages?.toLocaleString('de-DE')} />
            <Stat label="Speicher" value={bytes(s.storage_bytes ?? 0)} />
            <Stat label="Warteschlange" value={s.queue_pending} />
            <Stat label="Zugestellt 24 h" value={s.delivered_24h} />
            <Stat label="Abgelehnt 24 h" value={s.rejected_24h} />
            <Stat label="Datenbank" value={`${s.database}${s.replicated ? ', repliziert' : ''}`} />
            <Stat label="Verschlüsselung" value={typeof s.disk_encryption === 'object' ? (s.disk_encryption?.encrypted ? 'an' : 'aus') : String(s.disk_encryption ?? '–')} />
          </div>
        </Card>
      )}

      <Card title="Nodes im Cluster">
        {view.data ? (
          <table>
            <thead><tr><th>Node</th><th>Status</th><th>Version</th><th>Letztes Lebenszeichen</th><th>Gestartet</th></tr></thead>
            <tbody>
              {(view.data.cluster.nodes as Json[]).map((n) => (
                <tr key={n.node_id}>
                  <td><b>{n.hostname || n.node_id}</b><small>{n.node_id}{n.this_node ? ' · abgefragt' : ''}</small></td>
                  <td>
                    <Badge tone={n.online ? 'ok' : 'bad'}>{n.online ? 'online' : 'offline'}</Badge>
                    {n.leader && <Badge tone="info">Leader</Badge>}
                  </td>
                  <td>{n.version}</td>
                  <td>{n.last_heartbeat ? ago(n.last_heartbeat) : '–'}</td>
                  <td>{n.started_at ? duration(Date.now() / 1000 - n.started_at) : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : !view.error && <Empty>Lädt …</Empty>}
      </Card>

      <Card title="Aktionen je Node">
        <table>
          <thead><tr><th>Node</th><th>Anbieter</th><th>Aktionen</th></tr></thead>
          <tbody>
            {nodes.map((n) => (
              <tr key={n.id}>
                <td><b>{n.name}</b><small>{n.api_url}</small></td>
                <td>{providerName(n.provider)}</td>
                <td className="row-actions wrap">
                  <button className="btn btn-line btn-sm" onClick={() => api.openSite(`ui-${n.id}`, `${n.name} – mallu Mail`, `${n.api_url.replace(/\/$/, '')}/ui/`)}>Weboberfläche</button>
                  {n.ssh_host && <button className="btn btn-line btn-sm" onClick={() => go('terminal', n.id)}>SSH</button>}
                  <ActionButton label="Queue jetzt zustellen" run={() => api.node(n.id, 'POST', '/queue/retry')} done={view.reload} />
                  <ActionButton label="Wartung an" confirm={`Wartungsmodus auf ${n.name} einschalten?`} run={() => api.node(n.id, 'POST', '/node/maintenance', { enabled: true })} />
                  <ActionButton label="Wartung aus" run={() => api.node(n.id, 'POST', '/node/maintenance', { enabled: false })} />
                  <ActionButton label="Neu starten" variant="danger" confirm={`${n.name} wirklich neu starten? Der Node ist dabei kurz nicht erreichbar.`} run={() => api.node(n.id, 'POST', '/node/restart')} done={view.reload} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>

      {view.data && (
        <Card title={`Warteschlange (${view.data.queue.length})`}>
          {view.data.queue.length === 0 ? <Empty>Leer.</Empty> : (
            <table>
              <thead><tr><th>Von</th><th>An</th><th>Versuche</th><th>Letzter Fehler</th><th /></tr></thead>
              <tbody>
                {view.data.queue.map((m) => {
                  const rcpts = (m.recipients ?? []) as Json[];
                  return (
                    <tr key={m.id}>
                      <td>{m.mail_from || '<>'}<small>{m.created_at ? ago(m.created_at) : ''}</small></td>
                      <td>{rcpts.map((r) => <span key={r.id} className="rcpt">{r.rcpt} <Badge tone={r.status === 'pending' ? 'warn' : r.status === 'failed' ? 'bad' : 'ok'}>{r.status}</Badge></span>)}</td>
                      <td>{Math.max(0, ...rcpts.map((r) => r.attempts ?? 0))}</td>
                      <td><small>{rcpts.map((r) => r.last_error).filter(Boolean).join('; ')}</small></td>
                      <td className="row-actions">
                        <ActionButton label="Erneut" run={() => api.node(via, 'POST', `/queue/${m.id}/retry`)} done={view.reload} />
                        <ActionButton label="Entfernen" variant="danger" confirm="Nachricht aus der Warteschlange entfernen? Der Absender erhält eine Fehlermeldung (Bounce)." run={() => api.node(via, 'DELETE', `/queue/${m.id}`)} done={view.reload} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </Page>
  );
}
