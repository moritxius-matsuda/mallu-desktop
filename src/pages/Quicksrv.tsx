import { Fragment, useState } from 'react';
import { api, errorText, type Json } from '../api';
import { useApp } from '../App';
import { ActionButton, Badge, Card, Empty, ErrorBox, Page, useLoad, type Tone } from '../ui';

/* quicksrv.io über deren API (https://docs.quicksrv.io). Die Felder der Server-Objekte sind dort nicht vollständig
   beschrieben, deshalb liest diese Seite sie vorsichtig und zeigt bei Bedarf das ganze JSON. */

export function instanceList(v: Json): Json[] {
  if (Array.isArray(v)) return v;
  for (const k of ['instances', 'items', 'data', 'results']) if (Array.isArray(v?.[k])) return v[k];
  return [];
}

export function instanceStatus(i: Json): { tone: Tone; label: string } {
  const raw = String(i.status ?? i.state ?? i.power_status ?? 'unbekannt');
  const s = raw.toLowerCase();
  const tone: Tone = /run|online|active|up|started/.test(s) ? 'ok' : /stop|off|halt/.test(s) ? 'off' : /pend|provision|install|creat|start|reboot|busy/.test(s) ? 'warn' : /fail|error|suspend|lock/.test(s) ? 'bad' : 'info';
  return { tone, label: raw };
}

const ipOf = (i: Json) => i.ipv4 ?? i.ip ?? i.main_ip ?? (Array.isArray(i.ips) ? i.ips[0] : undefined) ?? '–';
const nameOf = (i: Json) => i.hostname ?? i.name ?? `#${i.id}`;
const planOf = (i: Json) => i.plan_name ?? i.service_name ?? i.plan?.name ?? i.service?.name ?? '';

export function Quicksrv() {
  const { config, go } = useApp();
  const hasKey = useLoad(() => api.secretHas('quicksrv'), []);
  const who = useLoad(async () => (hasKey.data ? api.qs('GET', '/whoami') : null), [hasKey.data]);
  const list = useLoad(async () => (hasKey.data ? instanceList(await api.qs('GET', '/instances')) : []), [hasKey.data], 30_000);
  const [open, setOpen] = useState<string | null>(null);
  const [ordering, setOrdering] = useState(false);

  if (hasKey.data === false) {
    return (
      <Page title="quicksrv.io">
        <Empty>
          Kein API-Schlüssel hinterlegt. Erstelle im quicksrv-Panel einen Schlüssel mit den Rechten <code>vps:read</code> und <code>vps:write</code>
          (für Bestellungen zusätzlich <code>vps:create</code>) und trage ihn in den <button className="link" onClick={() => go('settings')}>Einstellungen</button> ein.
        </Empty>
      </Page>
    );
  }

  return (
    <Page
      title="quicksrv.io"
      lead={who.data ? <>Angemeldet als {who.data.email ?? who.data.user_id} · Schlüssel {who.data.key_name ?? who.data.key_prefix} · Rechte {(who.data.scopes ?? []).join(', ')}</> : 'VPS bei quicksrv.io verwalten.'}
      actions={
        <>
          <button className="btn btn-line" onClick={() => api.openSite('quicksrv-panel', 'quicksrv.io', config.quicksrv_panel)}>Panel öffnen</button>
          <button className="btn btn-line" onClick={list.reload}>Aktualisieren</button>
          <button className="btn btn-primary" onClick={() => setOrdering((o) => !o)}>{ordering ? 'Bestellung schließen' : 'Neuen VPS bestellen'}</button>
        </>
      }
    >
      <ErrorBox error={who.error} />
      {ordering && <Order onDone={() => { setOrdering(false); list.reload(); }} />}
      <ErrorBox error={list.error} />
      <Card title="Server">
        {list.data && list.data.length === 0 && <Empty>Keine Server.</Empty>}
        {list.data && list.data.length > 0 && (
          <table>
            <thead><tr><th>Server</th><th>Status</th><th>IPv4</th><th>Tarif</th><th>Aktionen</th></tr></thead>
            <tbody>
              {list.data.map((i) => {
                const st = instanceStatus(i);
                const id = String(i.id);
                return (
                  <Fragment key={id}>
                    <tr>
                      <td><b>{nameOf(i)}</b><small>ID {id}</small></td>
                      <td><Badge tone={st.tone}>{st.label}</Badge></td>
                      <td><code>{ipOf(i)}</code></td>
                      <td>{planOf(i)}</td>
                      <td className="row-actions wrap">
                        <ActionButton label="Start" run={() => api.qs('POST', `/instances/${id}/start`)} done={list.reload} />
                        <ActionButton label="Neustart" confirm={`${nameOf(i)} neu starten?`} run={() => api.qs('POST', `/instances/${id}/restart`)} done={list.reload} />
                        <ActionButton label="Stopp" variant="danger" confirm={`${nameOf(i)} wirklich stoppen? Läuft darauf ein Mail-Node, fehlt er im Cluster.`} run={() => api.qs('POST', `/instances/${id}/stop`)} done={list.reload} />
                        <button className="btn btn-line btn-sm" onClick={() => setOpen(open === id ? null : id)}>{open === id ? 'Weniger' : 'Details'}</button>
                      </td>
                    </tr>
                    {open === id && (
                      <tr className="detail-row">
                        <td colSpan={5}><Details id={id} instance={i} /></td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>
    </Page>
  );
}

function Details({ id, instance }: { id: string; instance: Json }) {
  const status = useLoad(() => api.qs('GET', `/instances/${id}/status`), [id]);
  const tasks = useLoad(() => api.qs('GET', `/instances/${id}/tasks?limit=10&offset=0`), [id]);
  const [ip, setIp] = useState(String(instance.ipv4 ?? ''));
  const [ptr, setPtr] = useState('');
  const [host, setHost] = useState(String(instance.hostname ?? ''));

  return (
    <div className="details">
      <div className="forms">
        <form className="form-row" onSubmit={(e) => e.preventDefault()}>
          <h3>Reverse DNS</h3>
          <label>IP<input value={ip} onChange={(e) => setIp(e.target.value)} /></label>
          <label>PTR<input value={ptr} onChange={(e) => setPtr(e.target.value)} placeholder="mx1.mal.lu" /></label>
          <ActionButton label="Setzen" variant="primary" disabled={!ip || !ptr} run={() => api.qs('POST', `/instances/${id}/rdns`, { ip, ptr })} />
        </form>
        <form className="form-row" onSubmit={(e) => e.preventDefault()}>
          <h3>Hostname</h3>
          <label>Hostname<input value={host} onChange={(e) => setHost(e.target.value)} /></label>
          <ActionButton label="Ändern" disabled={!host} run={() => api.qs('PATCH', `/instances/${id}/hostname`, { hostname: host })} />
        </form>
      </div>
      <div className="json-cols">
        <div><h3>Server</h3><pre>{JSON.stringify(instance, null, 2)}</pre></div>
        <div><h3>Live-Status</h3>{status.error ? <ErrorBox error={status.error} /> : <pre>{JSON.stringify(status.data, null, 2)}</pre>}</div>
        <div><h3>Letzte Vorgänge</h3>{tasks.error ? <ErrorBox error={tasks.error} /> : <pre>{JSON.stringify(tasks.data, null, 2)}</pre>}</div>
      </div>
    </div>
  );
}

/* Bestellung: Tarif und System wählen, Testlauf (dry_run) zeigt Preis und Guthaben, erst dann wird bestellt.
   Der Idempotency-Key entsteht einmal pro Bestellformular, ein zweiter Klick bestellt also nicht doppelt. */
function Order({ onDone }: { onDone: () => void }) {
  const services = useLoad(async () => instanceList(await api.qs('GET', '/services')), []);
  const [serviceId, setServiceId] = useState('');
  const os = useLoad(async () => (serviceId ? api.qs('GET', `/services/${serviceId}/os-options`) : null), [serviceId]);
  const [form, setForm] = useState({ os: '', hostname: '', ssh_pubkey: '' });
  const [quote, setQuote] = useState<Json | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const [result, setResult] = useState<Json | null>(null);

  const body = () => ({ service_id: Number(serviceId), ...(form.os && { os: form.os }), ...(form.hostname && { hostname: form.hostname }), ...(form.ssh_pubkey.trim() && { ssh_pubkey: form.ssh_pubkey.trim() }) });
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => { setForm({ ...form, [k]: e.target.value }); setQuote(null); };

  async function check() {
    setBusy(true); setError(null);
    try {
      setQuote(await api.qs('POST', '/instances?dry_run=true', body()));
      setKey(key ?? (await api.uuid()));
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  async function order() {
    if (!quote || !key) return;
    if (!window.confirm(`Jetzt verbindlich bestellen? ${quote.charge_amount} ${quote.currency} werden vom quicksrv-Guthaben abgebucht.`)) return;
    setBusy(true); setError(null);
    try {
      setResult(await api.qs('POST', '/instances', body(), key));
      onDone();
    } catch (e) { setError(errorText(e)); } finally { setBusy(false); }
  }

  return (
    <Card title="Neuen VPS bestellen" className="order">
      <ErrorBox error={services.error ?? error} />
      <div className="form-grid">
        <label>Tarif
          <select value={serviceId} onChange={(e) => { setServiceId(e.target.value); setQuote(null); setForm({ ...form, os: '' }); }}>
            <option value="">Bitte wählen</option>
            {(services.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>{s.name} · {s.specs?.vcpu} vCPU, {s.specs?.ram}, {s.specs?.storage} · {s.price} €/{s.billing_cycle === 'monthly' ? 'Monat' : s.billing_cycle}</option>
            ))}
          </select>
        </label>
        <label>Betriebssystem
          <select value={form.os} onChange={set('os')} disabled={!os.data}>
            <option value="">Standard des Tarifs</option>
            {(os.data?.os_options ?? []).map((o: Json) => <option key={o.slug} value={o.slug}>{o.label} {o.version}</option>)}
          </select>
          {os.data?.location_label && <small>Standort: {os.data.location_label}</small>}
        </label>
        <label>Hostname<input value={form.hostname} onChange={set('hostname')} placeholder="mx4.mal.lu" /></label>
        <label className="span-2">SSH-Schlüssel (öffentlich)<textarea rows={2} value={form.ssh_pubkey} onChange={set('ssh_pubkey')} placeholder="ssh-ed25519 AAAA…" /></label>
      </div>
      <div className="order-foot">
        <button className="btn btn-line" disabled={!serviceId || busy} onClick={check}>Preis prüfen</button>
        {quote && (
          <p className={quote.sufficient_funds ? '' : 'error-text'}>
            {quote.plan_name}: {quote.charge_amount} {quote.currency}{quote.discount_amount ? ` (Rabatt ${quote.discount_amount})` : ''} · Guthaben {quote.wallet_balance} {quote.currency}
            {!quote.sufficient_funds && ' · Guthaben reicht nicht'}
          </p>
        )}
        <button className="btn btn-primary" disabled={!quote?.would_create || !quote?.sufficient_funds || busy || !!result} onClick={order}>Verbindlich bestellen</button>
      </div>
      {result && <p className="ok-text">Bestellt. Der Server wird eingerichtet, IP und Status erscheinen in der Liste, sobald er bereit ist.</p>}
    </Card>
  );
}
