# MAGMA GAMES

Spieleplattform von Lukii · Version 0.1.3 (Entwicklungsrelease)

**Funktionsfähiger erster Stand, kein fertig betriebener öffentlicher Store.** Das Backend, die Spielverwaltung, die Upload- und Freigabewege sowie der Desktop-Client sind implementiert. Die nativen Builds laufen in GitHub Actions. Ein HTTPS-Server muss eingerichtet werden, bevor die Clients sich verbinden können. Die Plattform muss vor allgemeinem öffentlichem Betrieb sicherheitstechnisch geprüft und moderiert werden.

## Funktionen

- Permanentes Seitenmenü mit Home, Store, Bibliothek, serverseitiger Wunschliste, Downloads und Developer Studio.
- Launcher-Anmeldung bei jedem Start: bekannte Kontonamen können ausgewählt und weitere Konten hinzugefügt werden. Passwörter werden nicht lokal gespeichert. Der Windows-Launcher kann serverseitig widerrufbare Sitzungen für mehrere Konten mit Windows-gestützter Verschlüsselung speichern. Ohne verfügbaren verschlüsselten Speicher bleibt die normale Anmeldung erforderlich. Die Anmeldung akzeptiert auch alte kurze Passwörter; die öffentliche Registrierung und Admin-Erstellung behalten sichere Mindestlängen.
- Einstellungen: eigener Passwortwechsel und Sitzungswiderruf. Admins können weitere Admin-Konten mit einem einmaligen Startpasswort anlegen; vor der weiteren Nutzung ist ein Passwortwechsel erforderlich.
- Benutzerverwaltung für Admins: Konten sperren (Grund und sofortige Sitzungsbeendigung) und entsperren. Ein bildschirmfüllender Sperrhinweis erscheint bei der Anmeldung oder innerhalb weniger Sekunden in einer aktiven Sitzung. Admin-Konten sind vor versehentlicher Sperrung geschützt. Bereits veröffentlichte Spiele bleiben verfügbar, bis sie gesondert zurückgezogen werden.
- Modern / Classic / Glass, helle und dunkle Darstellung, lokale Akzent-, Text-, Dichte- und Animations-Einstellungen.
- Developer Studio: Auswahl EXE-Builder oder Spiel veröffentlichen, direkt Datei und Metadaten hochladen. Eigene Entwürfe sind nur im eigenen Studio sichtbar. Game-Admin verwaltet und prüft fremde Veröffentlichungen gesondert.
- Spiele können durch ihren Eigentümer logisch gelöscht oder durch Admins gesperrt/entsperrt werden; die Download-Endpunkte verweigern danach den Zugriff. Sicherungsdaten und nicht öffentlich erreichbare Artefakte bleiben bis zu einer späteren Speicherbereinigung bestehen.
- Wahl kostenlos oder kostenpflichtig mit EUR-Preis; bis eine echte Händler-/Zahlungsanbindung und Zugriffskontrolle für Käufe vorhanden sind, können kostenpflichtige Spiele nicht veröffentlicht werden.
- Developer Studio: Spiele und Versionen pflegen; vorhandene EXE, MSI, ZIP, APK, IPA, DEB, RPM, AppImage, DMG und PKG hochladen.
- MAGMA Shield: Upload in Quarantäne, automatischer ClamAV-Scan mit frischen Signaturen; ZIP, APK, IPA und verschachtelte ZIP-Inhalte werden innerhalb fester Limits entpackt und einzeln geprüft. Anzeige betroffener Dateipfade und Befunde. Wenn Scan, Dateiformat oder Builder fehlen/fehlschlagen, bleibt die Datei blockiert. Bei undurchsichtigen Formaten kann der Scanner den inneren Dateipfad nicht immer angeben; dann wird das Containerpaket genannt.
- MAGMA Builder: Ein fertiges Windows-Spiel in einer ZIP mit ausgewählter EXE-Startdatei in einen NSIS-Installer verpacken. Keine Ausführung fremder Build-Skripte, keine beliebige Konvertierung zwischen Betriebssystemen und keine automatische Portierung von Quellcode. Andere Formate werden als vorhandene Pakete geprüft und verteilt.
- Jede neue Version durchläuft den gleichen Workflow. Nicht veröffentlichte und zurückgezogene Versionen können nicht vom öffentlichen Download-Endpunkt bezogen werden. Nach bestandenem Scan verhindert standardmäßig ein Admin-Gate die ungeprüfte öffentliche Publikation.
- Desktop: Windows-Desktop-Verknüpfung beim ersten Start des portablen Launchers; vorhandene fremde Verknüpfungen werden nicht überschrieben. Download-Verlauf pro Konto mit Fortschritt und SHA-256-Prüfung, kein automatisches Öffnen des Explorers. Eigene Windows-Fensterleiste mit Minimieren, Maximieren/Wiederherstellen und Schließen. Eigenständiges direkt startbares Electron-Fenster ohne zusätzliches Installationsprogramm, automatische Verbindung zu games.red-gaming.net, Downloads in ein eigenes Verzeichnis. SHA-256-Abgleich mit dem veröffentlichten Release und Benutzerentscheidung, ob der Downloadordner geöffnet wird. Kein automatischer Start fremder EXE.
- Android-/iOS-Clients sind sichere Portal-WebViews ohne native JavaScript-Brücke; Downloads werden bewusst im Browser geöffnet. Kein automatisches Installieren von Apps.
- Optionale KI-Erklärung von Scanbefunden auf dem Server (kein alleiniger Freigabeentscheid, keine hochgeladenen Dateien an die OpenAI API).

## Debian-VPS (separat vom Minecraft-Server)

Voraussetzungen: Docker Engine **mit Compose v2**, ein eigener DNS-Name, der auf den VPS zeigt, freie Ports TCP 80/443, mindestens ca. 4 GB frei verfügbares RAM für den Scanner und genügend Speicher für Uploads. NAT/Firewall und DNS vorher prüfen. Die Kommandos gelten für einen dedizierten VPS bzw. eine separate Bereitstellung. Wenn bereits ein Reverse Proxy auf 80/443 läuft, die Caddy-Konfiguration und Ports anpassen statt ihn zu überschreiben.

```bash
git clone https://github.com/LUKII15-hub/MAGMA-GAMES.git
cd MAGMA-GAMES
cp .env.example .env
nano .env
```

Setze `MAGMA_DOMAIN` und `MAGMA_ORIGIN` auf **deine echte Domain**. Standardmäßig ist die Registrierung geschlossen. Erstelle zuerst das Administratorkonto, dann erlaube bei Bedarf Registrierung über `MAGMA_REGISTRATION=open`. Passwörter werden nicht in Dateien oder GitHub eingetragen.

```bash
docker compose build
docker compose up -d
docker compose exec web python admin.py Lukii
docker compose logs -f worker
```

Im Browser die HTTPS-Domain öffnen. Als Lukii anmelden. Erstes Spiel anlegen, Logo/Banner setzen, Version und Datei hochladen. Auf das echte Scanergebnis warten. Erst bei „Bereit zum Veröffentlichen“ kann die Freigabe erfolgen. Standardmäßig nur Administratoren. Die öffentliche Store-Ansicht zeigt ausschließlich veröffentlichte Spiele. Die Konfiguration `MAGMA_SELF_PUBLISH=yes` erlaubt Selbstveröffentlichung nach bestandenem Scan; für den öffentlichen Betrieb nicht empfohlen.

## Testspiele

Zwei original erstellte kleine HTML-Spiele befinden sich in `examples/`. Erzeuge die ZIPs mit:

```bash
python3 examples/package.py
```

Lade sie mit dem Ziel „Originaldatei“ und Plattform „Sonstige“ über das Studio hoch. Beide ZIPs müssen den echten Scan bestehen und manuell veröffentlicht werden. Nach Download entpacken und `index.html` lokal im Browser öffnen. Es werden keine fremden Spiele mitgeliefert.

## GitHub Builds und Releases

Der Windows-Launcher wird automatisch durch `.github/workflows/launcher-windows.yml` bei relevanten Änderungen gebaut. Der vollständige Plattform-Build `.github/workflows/build.yml` läuft manuell über Actions oder bei Tags mit Präfix platforms-v. Tests müssen erfolgreich sein; anschließend werden die Plattform-Builds erzeugt und als nummeriertes **Prerelease** mit SHA256SUMS.txt abgelegt. Die eingebundenen Actions und Abhängigkeiten benötigen Netzwerkzugriff auf GitHub-Runnern. Wenn das Repository noch privat ist, sind auch seine Releases nicht öffentlich.

| Plattform | Ziel | Systemstatus |
|---|---|---|
| Windows x64 | Direkt startbarer EXE-Launcher (portable) | Ohne Authenticode-Zertifikat unsigniert |
| Linux x64 | DEB, RPM, AppImage | Nicht mit Paket-Repository-Schlüssel signiert |
| macOS | DMG, ZIP (Intel/ARM64) | Ohne Developer-ID nicht öffentlich notarisiert |
| Android | APK | Debug-signierter Entwicklungsbuild |
| iOS | IPA (explizit UNSIGNED) | Nicht installierbar; Apple-Signierung erforderlich |

Eine GitHub-Release-Datei ist keine Freigabe durch den MAGMA-Spielscanner. Für die eigenen Launcher-Binaries sind vor einem offiziellen Release zusätzlich unabhängige Scans, Signierung, Test auf den Zielsystemen und manuelle Freigabe nötig. Es wird nicht garantiert, dass ein Anti-Virus-Programm keine Erkennung meldet. Kein Umgehen von Endpoint-Schutz oder SmartScreen.

## Upload-Größe

100 GB ist die vorgesehene absolute Plattformobergrenze, **nicht** das derzeit unterstützte Scanlimit. Der aktuelle Scanner verarbeitet bis zu 512 MiB pro Datei, die VPS-Konfiguration kann niedriger sein; der Webserver verwendet das kleinere Limit und reserviert 1 GiB freien Speicher. Ein 100-GB-Release erfordert erheblich mehr Festplattenspeicher als die Datei selbst, eine geeignete Scan- und Archivpipeline sowie überprüfte Ressourcenlimits. Das Prüfmaximum wird nicht durch einen bloßen Konfigurationswert angehoben.

## KI und Schlüssel

Optional auf dem VPS in `.env` einen eigenen OpenAI-API-Key eintragen (`OPENAI_API_KEY`), der nur dem Scanner-Worker zur Verfügung steht. Standardmodell ist über `MAGMA_AI_MODEL` einstellbar. Ohne Schlüssel gibt es weiterhin echte ClamAV-Ergebnisse; die KI-Erklärung ist dann deaktiviert. Der Schlüssel muss von einem berechtigten API-Konto kommen, wird nicht in die Clients, GitHub-Repo oder Logs geschrieben. Keine Dateiübermittlung an die KI; nur Scan-Metadaten. API-Nutzung kann Kosten verursachen.

## Herausgeber „Lukii“

In den App-Metadaten steht Lukii. Der Windows-Dialog „Verifizierter Herausgeber“ benötigt ein vertrauenswürdiges Authenticode-Signaturzertifikat bzw. einen Signaturdienst mit verifizierter Identität. Der angezeigte Herausgeber entspricht dessen bescheinigtem Namen, nicht einem beliebigen Text. Private Schlüssel ausschließlich bei einem geschützten Signaturdienst bzw. als entsprechend zulässige, eingeschränkte CI-Credentials verwenden. Apple benötigt eigene Signier-/Verteilungsnachweise. APK-Release-Key sicher verwahren und bei späteren Updates wiederverwenden. Der vorliegende Workflow signiert **nicht** mit einem solchen Zertifikat.

## Lokale Tests

```bash
python -m pip install -r server/requirements.txt httpx
python -m unittest discover -s tests -v
node --check server/static/app.js
node --check desktop/main.js
```

Die Unit-/Integrationstests verwenden an manchen Stellen einen Scanner-Stub, um die Zustandsübergänge und Blockaden zu testen. Das ist kein echter Virentest. Es wird zusätzlich der Fehlerfall ohne Scanner geprüft.

## Vor öffentlichem Produktivbetrieb

- Sicherheitsreview, Live-Scans mit aktueller ClamAV-Datenbank sowie Plattformtest der nativen Pakete. Keine 100%-Garantie gegen Malware; statische Prüfung erkennt nicht alle Bedrohungen. Keine Ausführung untrusted game code auf dem VPS.
- Scanner/Builder für öffentliches Upload-Aufkommen in getrennten Sandboxen bzw. isolierten VMs mit Ressourcenlimits, begrenztem Netzwerk und separater Datenablage betreiben. Der aktuelle erste Stand verwendet zwei unprivilegierte Container mit gemeinsamem Volume. Das ist keine starke Sandbox für absichtlich bösartige Parser-Angriffe.
- Speicherquoten, Löschen abgebrochener Uploads, Backups, Monitoring, Malware-Response, Passwort-Reset, E-Mail-Verifizierung, kontinuierliche Neubewertung älterer Releases und Moderations-/Meldeprozess ergänzen.
- Rechtliche Anforderungen, Datenschutz, Nutzungsbedingungen und Rechte an Spielen prüfen. Nur eigene oder autorisiert zu verteilende Programme veröffentlichen.
- Keine automatische systemweite App-Installation oder universelle Portierung: Der Launcher lädt freigegebene Pakete herunter; Nutzer installieren sie nach eigener Entscheidung.

### Prüf-Assistent und Oberfläche

Der Worker lädt ClamAV nach Möglichkeit dauerhaft über einen privaten Unix-Socket. Die Archiv- und Scanlimits sowie die Sperre bei Scannerfehlern bleiben erhalten; bei fehlgeschlagenem Daemon-Start wird der vollständige Kommandozeilenscanner verwendet. Ergebnisse stehen direkt nach der Prüfung bereit. Eine optionale KI-Erklärung läuft anschließend in einer begrenzten Hintergrundwarteschlange und entscheidet niemals über die Freigabe. Die tatsächliche Laufzeit hängt von Dateigröße, Archivstruktur und Serverlast ab.

Der Store bietet eine globale Suche, Plattformfilter, Sortierung und eine echte Vorschau der veröffentlichten Spiele. Anzeige-, Startseiten- und Animationseinstellungen bleiben lokal auf dem Gerät.
