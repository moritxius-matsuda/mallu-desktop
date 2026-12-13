import { invoke } from '@tauri-apps/api/core';

/* Schnittstelle zum Rust-Teil. Tokens und API-Schlüssel bleiben dort, die Oberfläche bekommt nur Ergebnisse. */

export type Node = {
  id: string;
  name: string;
  provider: string;
  api_url: string;
  ssh_host: string;
  ssh_user: string;
  ssh_port: number;
  country: string;
  city: string;
};

export type Config = {
  nodes: Node[];
  admin_url: string;
  quicksrv_panel: string;
  affordablebytes_panel: string;
};

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Json = any;

export const api = {
  config: () => invoke<Config>('config_get'),
  saveConfig: (config: Config) => invoke<void>('config_save', { config }),
  secretSet: (key: string, value: string) => invoke<void>('secret_set', { key, value }),
  secretHas: (key: string) => invoke<boolean>('secret_has', { key }),
  secretDelete: (key: string) => invoke<void>('secret_delete', { key }),
  health: (id: string) => invoke<Json>('node_health', { id }),
  node: (id: string, methodName: Method, path: string, body?: Json) => invoke<Json>('node_api', { id, methodName, path, body }),
  qs: (methodName: Method, path: string, body?: Json, idempotencyKey?: string) => invoke<Json>('quicksrv', { methodName, path, body, idempotencyKey }),
  ab: (methodName: Method, path: string, body?: Json) => invoke<Json>('affordablebytes', { methodName, path, body }),
  uuid: () => invoke<string>('new_uuid'),
  openSite: (label: string, title: string, url: string) => invoke<void>('open_site', { label, title, url }),
  sshOpen: (id: string, cols: number, rows: number) => invoke<string>('ssh_open', { id, cols, rows }),
  sshWrite: (sid: string, data: string) => invoke<void>('ssh_write', { sid, data }),
  sshResize: (sid: string, cols: number, rows: number) => invoke<void>('ssh_resize', { sid, cols, rows }),
  sshClose: (sid: string) => invoke<void>('ssh_close', { sid }),
};

export const errorText = (e: unknown) => (typeof e === 'string' ? e : e instanceof Error ? e.message : JSON.stringify(e));

export function ago(unixSecs: number) {
  const s = Math.max(0, Math.round(Date.now() / 1000 - unixSecs));
  if (s < 60) return `vor ${s} s`;
  if (s < 3600) return `vor ${Math.round(s / 60)} min`;
  if (s < 86400) return `vor ${Math.round(s / 3600)} h`;
  return `vor ${Math.round(s / 86400)} Tagen`;
}

export function duration(secs: number) {
  const d = Math.floor(secs / 86400), h = Math.floor((secs % 86400) / 3600), m = Math.floor((secs % 3600) / 60);
  return d > 0 ? `${d} T ${h} h` : h > 0 ? `${h} h ${m} min` : `${m} min`;
}

export function bytes(n: number) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toLocaleString('de-DE', { maximumFractionDigits: 1 })} ${units[i]}`;
}

const PROVIDERS: Record<string, string> = { quicksrv: 'quicksrv.io', affordablebytes: 'AffordableBytes', hetzner: 'Hetzner' };
export const providerName = (p: string) => PROVIDERS[p] ?? (p ? p[0].toUpperCase() + p.slice(1) : '–');
