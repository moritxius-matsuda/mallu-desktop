import { Fragment, useState } from 'react';
import { api, duration, errorText, type Json } from '../api';
import { useApp } from '../App';
import { ActionButton, Badge, Card, Empty, ErrorBox, Page, useLoad, type Tone } from '../ui';
import { instanceList } from './Quicksrv';

/* AffordableBytes (Betreiber ByteHosting) über die Panel-API (https://backend.panel.affordablebytes.com).
   Die API-Referenz nennt Endpunkte und Parameter, aber keine Antwortfelder. Die Seite liest sie deshalb vorsichtig
   und zeigt bei Bedarf das ganze JSON. Schlüssel: Panel > Settings > API, Rechte services.read/manage, billing.read, tickets.*. */

const listOf = (v: Json, ...keys: string[]): Json[] => {
  if (Array.isArray(v)) return v;
  for (const k of [...keys, 'data', 'items', 'results']) if (Array.isArray(v?.[k])) return v[k];
  return instanceList(v);
};
const sid = (s: Json) => String(s.id ?? s.serviceid ?? s.service_id);
const sname = (s: Json) => s.name ?? s.hostname ?? s.product ?? s.offer_name ?? `#${sid(s)}`;

function powerTone(v: Json): { tone: Tone; label: string } {
  const raw = String(v?.status ?? v?.state ?? v?.power ?? v?.power_state ?? 'unbekannt');
  const s = raw.toLowerCase();
  return { tone: /run|online|on\b|started|active/.test(s) ? 'ok' : /stop|off/.test(s) ? 'off' : /install|provision|pend|start|restart/.test(s) ? 'warn' : /fail|error|suspend|lock/.test(s) ? 'bad' : 'info', label: raw };
}

export function AffordableBytes() {
  const { config, go } = useApp();
  const hasKey = useLoad(() => api.secretHas('affordablebytes'), []);
  const services = useLoad(async () => (hasKey.data ? listOf(await api.ab('GET', '/auth/services'), 'services') : []), [hasKey.data], 60_000);
  const credit = useLoad(async () => (hasKey.data ? api.ab('GET', '/user/credit?limit=5&offset=0') : null), [hasKey.data]);
  const [open, setOpen] = useState<string | null>(null);
  const nodes = config.nodes.filter((n) => n.provider === 'affordablebytes');
  const health = useLoad(async () => {
    const out: Record<string, { ok: boolean; v: Json }> = {};
    for (const n of nodes) {
      try { out[n.id] = { ok: true, v: await api.health(n.id) }; } catch (e) { out[n.id] = { ok: false, v: errorText(e) }; }
    }
    return out;
  }, [config], 30_000);

  const balance = credit.data?.credit ?? credit.data?.balance ?? credit.data?.amount;

  return (
    <Page
      title="AffordableBytes"
      lead={<>Betreiber ByteHosting (Dänemark){balance != null && <> · Guthaben {String(balance)} €</>}</>}
      actions={
        <>
          <button className="btn btn-line" onClick={() => api.openSite('ab-panel', 'AffordableBytes', config.affordablebytes_panel)}>Panel öffnen</button>
          <button className="btn btn-line" onClick={services.reload}>Aktualisieren</button>
        </>
      }
    >
      {hasKey.data === false && (
        <Empty>
          Kein API-Schlüssel hinterlegt. Erstelle im Panel unter Settings &gt; API einen Schlüssel (<code>hk_…</code>) mit den Rechten{' '}
          <code>services.read</code>, <code>services.manage</code>, <code>billing.read</code>, <code>tickets.read</code> und <code>tickets.write</code> und trage ihn in den{' '}
          <button className="link" onClick={() => go('settings')}>Einstellungen</button> ein.
        </Empty>
      )}
      <ErrorBox error={services.error && `${services.error}${/403/.test(services.error) ? ' – Ist die API für dein Konto freigeschaltet? Die API-Referenz meldet „The API is not enabled for this interface“.' : ''}`} />

      {hasKey.data && (
        <Card title="Dienste">
          {services.data?.length === 0 && <Empty>Keine Dienste.</Empty>}
          {!!services.data?.length && (
            <table>
              <thead><tr><th>Dienst</th><th>Status</th><th>Aktionen</th></tr></thead>
              <tbody>
                {services.data.map((s) => {
                  const id = sid(s);
                  return (
                    <Fragment key={id}>
                      <tr>
                        <td><b>{sname(s)}</b><small>ID {id}{s.expires ?? s.expire ?? s.due ? ` · läuft bis ${s.expires ?? s.expire ?? s.due}` : ''}</small></td>
                        <td><LiveStatus id={id} /></td>
                        <td className="row-actions wrap">
                          <ActionButton label="Start" run={() => api.ab('POST', `/auth/services/${id}/power`, { action: 'start' })} />
                          <ActionButton label="Neustart" confirm={`${sname(s)} neu starten?`} run={() => api.ab('POST', `/auth/services/${id}/power`, { action: 'restart' })} />
                          <ActionButton label="Stopp" variant="danger" confirm={`${sname(s)} herunterfahren? Läuft darauf ein Mail-Node, fehlt er im Cluster.`} run={() => api.ab('POST', `/auth/services/${id}/power`, { action: 'stop' })} />
                          <ActionButton label="Hart aus" variant="danger" confirm={`${sname(s)} sofort ausschalten (wie Stecker ziehen)?`} run={() => api.ab('POST', `/auth/services/${id}/power`, { action: 'forcestop' })} />
                          <button className="btn btn-line btn-sm" onClick={() => setOpen(open === id ? null : id)}>{open === id ? 'Weniger' : 'Details'}</button>
                        </td>
                      </tr>
                      {open === id && <tr className="detail-row"><td colSpan={3}><Details id={id} service={s} /></td></tr>}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      )}

      <Card title="Mail-Nodes bei AffordableBytes">
        {nodes.length === 0 ? (
          <Empty>Kein Node mit Anbieter „AffordableBytes“. <button className="link" onClick={() => go('settings')}>In den Einstellungen zuordnen</button></Empty>
        ) : (
          <table>
            <thead><tr><th>Node</th><th>Status</th><th>Version</th><th>Laufzeit</th><th /></tr></thead>
            <tbody>
              {nodes.map((n) => {
                const h = health.data?.[n.id];
                return (
                  <tr key={n.id}>
                    <td><b>{n.name}</b><small>{n.ssh_host || n.api_url}</small></td>
                    <td>{!h ? <Badge tone="off">prüft …</Badge> : h.ok ? <Badge tone={h.v?.status === 'ok' ? 'ok' : 'warn'}>{h.v?.status}</Badge> : <><Badge tone="bad">nicht erreichbar</Badge><small className="error-text">{String(h.v)}</small></>}</td>
                    <td>{h?.ok ? h.v?.version : '–'}</td>
                    <td>{h?.ok && h.v?.uptime_secs != null ? duration(h.v.uptime_secs) : '–'}</td>
                    <td className="row-actions">{n.ssh_host && <button className="btn btn-line btn-sm" onClick={() => go('terminal', n.id)}>SSH</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      {hasKey.data && <Tickets services={services.data ?? []} />}
    </Page>
  );
}

function LiveStatus({ id }: { id: string }) {
  const st = useLoad(() => api.ab('GET', `/auth/services/${id}/status`), [id], 30_000);
  if (st.error) return <Badge tone="bad">Fehler</Badge>;
  if (!st.data) return <Badge tone="off">…</Badge>;
  const p = powerTone(st.data);
  return <Badge tone={p.tone}>{p.label}</Badge>;
}

function Details({ id, service }: { id: string; service: Json }) {
  const ips = useLoad(async () => listOf(await api.ab('GET', `/auth/services/${id}/ips`), 'ips', 'ipv4'), [id]);
  const overview = useLoad(() => api.ab('GET', `/auth/services/${id}/overview`), [id]);
  const log = useLoad(() => api.ab('GET', `/auth/services/${id}/log?limit=10&offset=0`), [id]);
  const [host, setHost] = useState(String(service.hostname ?? ''));
  const [rdns, setRdns] = useState<Record<string, string>>({});

  return (
    <div className="details">
      <div className="forms">
        <div className="form-row">
          <h3>IPv4 und Reverse DNS</h3>
          <ErrorBox error={ips.error} />
          {(ips.data ?? []).map((ip) => {
            const addr = String(ip.ip ?? ip.address ?? ip.ipv4 ?? ip);
            return (
              <div key={addr} className="ip-row">
                <code>{addr}</code>
                <input aria-label={`rDNS für ${addr}`} value={rdns[addr] ?? String(ip.rdns ?? ip.ptr ?? '')} onChange={(e) => setRdns({ ...rdns, [addr]: e.target.value })} />
                <ActionButton label="Setzen" variant="primary" run={() => api.ab('POST', `/auth/services/${id}/ips/${encodeURIComponent(addr)}`, { rdns: rdns[addr] ?? String(ip.rdns ?? '') })} done={ips.reload} />
              </div>
            );
          })}
        </div>
        <form className="form-row" onSubmit={(e) => e.preventDefault()}>
          <h3>Hostname</h3>
          <label>Hostname<input value={host} onChange={(e) => setHost(e.target.value)} /></label>
          <ActionButton label="Ändern" disabled={!host} run={() => api.ab('POST', `/auth/services/${id}/hostname`, { hostname: host })} />
        </form>
      </div>
      <div className="json-cols">
        <div><h3>Dienst</h3><pre>{JSON.stringify(service, null, 2)}</pre></div>
        <div><h3>Ressourcen und Nutzung</h3>{overview.error ? <ErrorBox error={overview.error} /> : <pre>{JSON.stringify(overview.data, null, 2)}</pre>}</div>
        <div><h3>Letzte Aktionen</h3>{log.error ? <ErrorBox error={log.error} /> : <pre>{JSON.stringify(log.data, null, 2)}</pre>}</div>
      </div>
    </div>
  );
}

/* Tickets, z. B. um den Vertrag zur Auftragsverarbeitung anzufordern. */
function Tickets({ services }: { services: Json[] }) {
  const list = useLoad(async () => listOf(await api.ab('GET', '/user/tickets'), 'tickets'), []);
  const [form, setForm] = useState({ subject: '', message: '', department: 'general', serviceid: '' });
  const [openId, setOpenId] = useState<string | null>(null);
  const ticket = useLoad(async () => (openId ? api.ab('GET', `/user/tickets/${openId}`) : null), [openId]);
  const [reply, setReply] = useState('');

  return (
    <Card title="Tickets">
      <ErrorBox error={list.error} />
      {!!list.data?.length && (
        <ul className="mini-list">
          {list.data.map((t) => {
            const id = String(t.id ?? t.ticketid);
            return (
              <li key={id}>
                <button className="link" onClick={() => setOpenId(openId === id ? null : id)}>{t.subject ?? `Ticket ${id}`}</button>
                <Badge tone={/close/i.test(String(t.status)) ? 'off' : 'info'}>{String(t.status ?? '–')}</Badge>
              </li>
            );
          })}
        </ul>
      )}
      {openId && (
        <div className="ticket">
          <ErrorBox error={ticket.error} />
          {ticket.data && <pre>{JSON.stringify(ticket.data, null, 2)}</pre>}
          <label>Antwort<textarea rows={3} value={reply} onChange={(e) => setReply(e.target.value)} /></label>
          <span className="row-actions">
            <ActionButton label="Antworten" variant="primary" disabled={!reply.trim()} run={() => api.ab('POST', `/user/tickets/${openId}/reply`, { message: reply })} done={() => { setReply(''); ticket.reload(); }} />
            <ActionButton label="Schließen" confirm="Ticket schließen?" run={() => api.ab('POST', `/user/tickets/${openId}/close`)} done={list.reload} />
          </span>
        </div>
      )}
      <h3>Neues Ticket</h3>
      <div className="form-grid">
        <label className="span-2">Betreff<input value={form.subject} onChange={(e) => setForm({ ...form, subject: e.target.value })} /></label>
        <label>Abteilung
          <select value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })}>
            <option value="general">Allgemein</option><option value="technical">Technik</option><option value="billing">Abrechnung</option>
          </select>
        </label>
        <label>Dienst
          <select value={form.serviceid} onChange={(e) => setForm({ ...form, serviceid: e.target.value })}>
            <option value="">keiner</option>
            {services.map((s) => <option key={sid(s)} value={sid(s)}>{sname(s)}</option>)}
          </select>
        </label>
        <label className="span-3">Nachricht<textarea rows={4} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })} /></label>
      </div>
      <ActionButton
        label="Ticket eröffnen"
        variant="primary"
        disabled={form.subject.trim().length < 3 || !form.message.trim()}
        run={() => api.ab('POST', '/user/tickets', { subject: form.subject, message: form.message, department: form.department, ...(form.serviceid && { serviceid: form.serviceid }) })}
        done={() => { setForm({ ...form, subject: '', message: '' }); list.reload(); }}
      />
    </Card>
  );
}
