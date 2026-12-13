# mallu Desktop

Verwaltung für mallu an einem Ort, für Windows und Linux:

- **Übersicht:** Was Aufmerksamkeit braucht, alle Mail-Nodes mit Status und Antwortzeit, Cluster, Anbieter, Support.
- **Mail-Cluster:** Kennzahlen, Nodes im Cluster, Warteschlange (erneut senden, entfernen), Wartung, Neustart.
- **quicksrv.io:** Server starten, stoppen, neu starten, rDNS und Hostname, neue Server bestellen (mit Preisvorschau).
- **AffordableBytes:** Dienste und Stromaktionen, IPs und rDNS, Guthaben, Tickets.
- **Terminal:** SSH zu den Nodes in Tabs, offene Sitzungen bleiben beim Seitenwechsel bestehen.
- **mal.lu-Admin** und die Anbieter-Panels öffnen in eigenen Fenstern.

Gebaut mit Tauri 2 (Rust) und React.

## Installieren

Fertige Pakete baut GitHub Actions bei jedem Push auf `main` (unter *Actions → Build → Artifacts*). Ein Tag `v*` legt einen Release-Entwurf an.

- Windows: `.msi` oder Setup-`.exe`
- Linux: `.deb`, `.rpm` oder `.AppImage`

## Einrichten

Unter **Einstellungen** (Zahnrad oben rechts):

1. **Nodes** anlegen: Name, Anbieter, API-Adresse (`https://…`), SSH-Host und -Benutzer, Land und Ort.
2. Für jeden Node das **Admin-Token** von mallu Mail eintragen.
3. **API-Schlüssel** für quicksrv.io (`qsk_live_…`) und AffordableBytes (`hk_…`) eintragen.

Schlüssel und Tokens liegen im Schlüsselbund des Betriebssystems (Windows-Anmeldeinformationen, unter Linux GNOME Keyring oder KWallet über Secret Service), nie in einer Datei. Die Oberfläche kann sie nicht auslesen: Alle Anfragen laufen über den Rust-Teil.

Hinweise:

- **mallu Mail:** Die Admin-API ist standardmäßig nur über Tailscale erreichbar (`tailscale.restrict_admin_api`). Entweder läuft der PC im Tailnet, oder die Einschränkung ist aus.
- **AffordableBytes:** Meldet die API „not enabled for this interface“, muss der API-Zugang im Panel freigeschaltet werden.
- **Linux:** Ein Secret-Service-Schlüsselbund muss laufen (bei GNOME und KDE Standard). Für das Terminal wird `ssh` gebraucht (`openssh-client`).
- **Windows:** SSH nutzt den eingebauten OpenSSH-Client. Unter Windows 11 liegt Mica hinter dem Fenster, unter Windows 10 Acrylic.

## Entwickeln

```bash
npm install
npm run tauri dev      # startet die App mit Hot Reload
npm run tauri build    # baut die Pakete für das aktuelle System
```

Unter Linux vorher: `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev libayatana-appindicator3-dev libssl-dev libdbus-1-dev`.
