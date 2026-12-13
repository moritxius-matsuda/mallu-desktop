import { useEffect, useState } from 'react';
import { api, errorText, type Config, type Node } from '../api';
import { useApp } from '../App';
import { Badge, Card, ErrorBox, Page } from '../ui';

/* Einstellungen: Nodes, Adressen und Schlüssel. Schlüssel landen im Schlüsselbund des Systems und werden nie angezeigt. */

const emptyNode = (n: number): Node => ({ id: `node${n}`, name: `Node ${n}`, provider: '', api_url: '', ssh_host: '', ssh_user: 'root', ssh_port: 22, country: '', city: '' });

export function Settings() {
  const { config, reloadConfig } = useApp();
  const [draft, setDraft] = useState<Config>(config);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => setDraft(config), [config]);

  const setNode = (i: number, patch: Partial<Node>) => setDraft({ ...draft, nodes: draft.nodes.map((n, j) => (j === i ? { ...n, ...patch } : n)) });

  async function save() {
    setMsg(null);
    try {
      await api.saveConfig(draft);
      await reloadConfig();
      setMsg({ ok: true, text: 'Gespeichert' });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e) });
    }
  }

  const dirty = JSON.stringify(draft) !== JSON.stringify(config);

  return (
    <Page title="Einstellungen" actions={<><button className="btn btn-primary" disabled={!dirty} onClick={save}>Speichern</button>{msg && <small className={msg.ok ? 'ok-text' : 'error-text'}>{msg.text}</small>}</>}>
      <Card title="Mail-Nodes" aside={<button className="btn btn-line btn-sm" onClick={() => setDraft({ ...draft, nodes: [...draft.nodes, emptyNode(draft.nodes.length + 1)] })}>Node hinzufügen</button>}>
        <p className="fine">
          API-Adresse ohne <code>/api/v1</code>, z. B. <code>https://mx1.mal.lu</code>. Das Admin-Token erstellst du in der Weboberfläche des Nodes unter API-Tokens.
          Ist die Admin-API auf Tailscale beschränkt, muss dieser PC im Tailnet sein.
        </p>
        {draft.nodes.map((n, i) => (
          <fieldset key={i} className="node-edit">
            <legend>{n.name || n.id}</legend>
            <div className="form-grid">
              <label>Name<input value={n.name} onChange={(e) => setNode(i, { name: e.target.value })} /></label>
              <label>Kennung<input value={n.id} onChange={(e) => setNode(i, { id: e.target.value.trim() })} /></label>
              <label>Anbieter
                <select value={n.provider} onChange={(e) => setNode(i, { provider: e.target.value })}>
                  <option value="">anderer</option>
                  <option value="quicksrv">quicksrv.io</option>
                  <option value="affordablebytes">AffordableBytes</option>
                </select>
              </label>
              <label>Land (Code)<input value={n.country} maxLength={2} onChange={(e) => setNode(i, { country: e.target.value.toUpperCase() })} placeholder="DE" /></label>
              <label className="span-2">Ort<input value={n.city} onChange={(e) => setNode(i, { city: e.target.value })} placeholder="Frankfurt am Main" /></label>
              <label className="span-3">API-Adresse<input value={n.api_url} onChange={(e) => setNode(i, { api_url: e.target.value.trim() })} placeholder="https://mx1.mal.lu" /></label>
              <label>SSH-Host<input value={n.ssh_host} onChange={(e) => setNode(i, { ssh_host: e.target.value.trim() })} placeholder="mx1 oder 100.x.y.z" /></label>
              <label>SSH-Benutzer<input value={n.ssh_user} onChange={(e) => setNode(i, { ssh_user: e.target.value.trim() })} /></label>
              <label>SSH-Port<input type="number" min={1} max={65535} value={n.ssh_port} onChange={(e) => setNode(i, { ssh_port: Number(e.target.value) || 22 })} /></label>
            </div>
            <div className="node-edit-foot">
              <SecretField secret={`node:${config.nodes[i]?.id ?? n.id}`} label="Admin-Token" disabled={config.nodes[i]?.id !== n.id} hint="Erst speichern, dann Token eintragen." />
              <button className="btn btn-danger btn-sm" onClick={() => { if (window.confirm(`${n.name} aus der App entfernen? Der Node selbst bleibt unverändert.`)) setDraft({ ...draft, nodes: draft.nodes.filter((_, j) => j !== i) }); }}>Entfernen</button>
            </div>
          </fieldset>
        ))}
      </Card>

      <Card title="Anbieter">
        <div className="form-grid">
          <label className="span-3">quicksrv.io-Panel<input value={draft.quicksrv_panel} onChange={(e) => setDraft({ ...draft, quicksrv_panel: e.target.value.trim() })} /></label>
        </div>
        <SecretField secret="quicksrv" label="quicksrv.io API-Schlüssel (qsk_live_…)" />
        <div className="form-grid">
          <label className="span-3">AffordableBytes-Panel<input value={draft.affordablebytes_panel} onChange={(e) => setDraft({ ...draft, affordablebytes_panel: e.target.value.trim() })} /></label>
        </div>
        <SecretField secret="affordablebytes" label="AffordableBytes API-Schlüssel (hk_…)" />
      </Card>

      <Card title="mal.lu">
        <div className="form-grid">
          <label className="span-3">Admin-Bereich<input value={draft.admin_url} onChange={(e) => setDraft({ ...draft, admin_url: e.target.value.trim() })} /></label>
        </div>
        <p className="fine">Öffnet sich in einem eigenen Fenster mit deiner normalen Anmeldung. Das Fenster hat keinen Zugriff auf die Schlüssel dieser App.</p>
      </Card>
    </Page>
  );
}

function SecretField({ secret, label, disabled, hint }: { secret: string; label: string; disabled?: boolean; hint?: string }) {
  const [has, setHas] = useState<boolean | null>(null);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!disabled) api.secretHas(secret).then(setHas, (e) => setError(errorText(e))); }, [secret, disabled]);

  async function store() {
    setError(null);
    try { await api.secretSet(secret, value); setValue(''); setHas(true); } catch (e) { setError(errorText(e)); }
  }
  async function remove() {
    if (!window.confirm(`${label} aus dem Schlüsselbund löschen?`)) return;
    try { await api.secretDelete(secret); setHas(false); } catch (e) { setError(errorText(e)); }
  }

  return (
    <div className="secret">
      <label>{label}
        <span className="secret-row">
          <input type="password" autoComplete="off" value={value} disabled={disabled} onChange={(e) => setValue(e.target.value)} placeholder={disabled ? hint : has ? 'hinterlegt, zum Ersetzen neu eingeben' : 'einfügen'} />
          <button className="btn btn-line btn-sm" disabled={disabled || !value.trim()} onClick={store}>Sichern</button>
          {has && <button className="btn btn-line btn-sm" onClick={remove}>Löschen</button>}
          {!disabled && has !== null && <Badge tone={has ? 'ok' : 'off'}>{has ? 'hinterlegt' : 'fehlt'}</Badge>}
        </span>
      </label>
      <ErrorBox error={error} />
    </div>
  );
}
