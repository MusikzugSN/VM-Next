# Druckservice – Schnittstelle (Vertrag 2, Vertrag 1 bleibt)

Der Druckservice (`apps/print-service`) läuft auf dem Rechner der Person und druckt große Aufträge direkt auf einen lokalen Drucker (D-3, D-4). VM-Web im Browser spricht ihn über `http://127.0.0.1:17631/v1` an. Der Browser legt mit `POST print/print-job` einen Druckauftrag in der API an und schickt dem Druckservice nur dessen Token und die Liste der Stücke. Der Druckservice lädt jedes Stück einzeln von `GET <allowedOrigin>/internal/v1/print/print-job/<token>/documents/<index>` und gibt es als eigenen CUPS-Auftrag an den Drucker. Große Mappen laufen so nie als ein riesiges PDF durch Browser und API.

Die Schemas liegen in `libs/shared/src/lib/print-service/print-service.schema.ts` (`PRINT_SERVICE_*`, `printJobRequestV2Schema`, `printJobMetaV1Schema`, `printJobSchema` …). Dieses Dokument beschreibt das Verhalten, das der Druckservice dazu einhalten muss. Umgesetzt in `apps/print-service` (Einrichtung: `apps/print-service/README.md`).

## Netzwerk und Sicherheit

- Lauscht **nur auf `127.0.0.1:17631`** (nicht `0.0.0.0`, kein IPv6-Wildcard). Kein TLS: `http://127.0.0.1` gilt in Browsern als sicherer Kontext, Aufrufe aus einer HTTPS-Seite sind erlaubt.
- **Origin-Prüfung (D-4):** Erlaubt ist genau die eingetragene VM-Web-Adresse (Konfiguration › Drucken › „Öffentliche Adresse von VM-Web“, `publicBaseUrl`). Der Druckservice liest sie aus seiner lokalen Konfigurationsdatei. Anfragen mit anderem oder fehlendem `Origin` → `403 { "code": "origin-not-allowed" }`.
- **CORS:** Für die erlaubte Origin `Access-Control-Allow-Origin: <origin>`, `Vary: Origin`, `Access-Control-Allow-Methods: GET, POST`, `Access-Control-Allow-Headers: Content-Type`. Preflight (`OPTIONS`) beantwortet er mit `204`.
- **Private Network Access (Chrome):** Auf Preflights mit `Access-Control-Request-Private-Network: true` antwortet er zusätzlich mit `Access-Control-Allow-Private-Network: true`.
- Keine Cookies, keine Anmeldung: Wer die erlaubte VM-Web-Seite offen hat, darf drucken (D-7).
- Größe eines PDFs höchstens 200 MB, sonst `413` (Vertrag 1) bzw. `download-too-large` am Stück (Vertrag 2).
- **Download (Vertrag 2):** nur von der eingetragenen VM-Web-Adresse (`allowedOrigin` + Pfad aus `API_ROUTES`), ohne Weiterleitungen (`redirect: 'error'`), höchstens 200 MB je Stück, die Datei muss mit `%PDF-` beginnen. Aus der Antwort übernimmt er nur `VMWeb-Print-Sides` (`one-sided`, `two-sided-long-edge`, `two-sided-short-edge`) und `VMWeb-Print-Media` (`A4`, `A3`); andere Werte ersetzt er durch `one-sided` und `A4`. Antwortet VM-Web mit `503 print-busy`, versucht er es bis zu fünfmal mit wachsender Pause (1 s, 2 s, 4 s …).

## Endpunkte

Alle Antworten sind JSON. Fehler haben den Body `printServiceErrorSchema` (`code`, `message`).

| Methode und Pfad | Zweck | Antwort |
| --- | --- | --- |
| `GET /v1/status` | Erreichbarkeit, Version, Drucker | `200 printServiceStatusSchema` |
| `GET /v1/jobs` | Verlauf der letzten 30 Tage, neueste zuerst (D-5) | `200 printJobListSchema` |
| `POST /v1/jobs` | Neuer Auftrag. Vertrag 2: JSON `printJobRequestV2Schema` (`token`, `documents[index, title, pages, copies]`, `printerId`, `source`). Vertrag 1: `multipart/form-data` mit `file` (PDF) und `meta` (JSON, `printJobMetaV1Schema`) | `201 printJobSchema` |
| `POST /v1/jobs/{id}/cancel` | Wartenden oder druckenden Auftrag abbrechen, mit allen offenen Stücken | `200 printJobSchema` |
| `POST /v1/jobs/{id}/retry` | Fertigen oder fehlgeschlagenen Auftrag erneut drucken (gleiche, lokal gespeicherte PDFs aller geladenen Stücke) | `201 printJobSchema` (neuer Auftrag) |
| `POST /v1/update` | Sich selbst auf ein neueres Release aktualisieren, JSON `printServiceUpdateRequestSchema` (`{ "version": "1.2.3" }`) | `200 printServiceUpdateResultSchema`, danach Neustart |

- `contracts` in `/status` listet die verstandenen Vertragsversionen, heute `[1, 2]`. VM-Web schickt Vertrag 2 (JSON) und setzt ihn voraus; meldet der Dienst ihn nicht, zeigt VM-Web den Update-Dialog. Vertrag 1 (Multipart mit fertigem PDF) bleibt dauerhaft erhalten, damit ältere VM-Web-Versionen weiter drucken können. Ein unbekannter Vertrag → `400 contract-unsupported`.
- `printerId = null` druckt auf den Standarddrucker; ein unbekannter Drucker → `400 printer-not-found`.
- Vertrag 2 antwortet sofort mit `201` und dem Auftrag im Zustand `waiting`; die Stücke lädt und druckt der Dienst danach der Reihe nach. Jedes Stück ist ein eigener CUPS-Auftrag mit `sides` und `media` aus den Antwortköpfen, so beginnt jedes Stück auf einem neuen Blatt, ohne dass VM-Web Leerseiten einfügt (D-1, D-6). Beim Marschbuch (D-8) ist jedes Dokument ein Schneidestapel aus höchstens 10 Blättern mit zwei Karten je Blatt, immer einseitig; der Dienst behandelt ihn wie ein Stück, ohne etwas über Karten wissen zu müssen.
- `printJobSchema.parts` (`total`, `done`, `failed`) zählt bei Vertrag-2-Aufträgen die Stücke. Der Zustand des Auftrags fasst die Stücke zusammen: `printing`, solange eines druckt oder noch wartet, während andere schon fertig sind; `failed`, sobald eines scheiterte und keines mehr läuft; sonst `cancelled` oder `done`. `error` ist der Fehler des ersten gescheiterten Stücks.

## Zustände (D-5)

`waiting` → `printing` → `done`, bei Problemen `failed` mit `error` als Klartext für die Anzeige. `cancelled` nach `cancel`. Während `printing` meldet `printedPages` den Fortschritt, wenn CUPS ihn liefert, sonst `null`. Der Verlauf und die PDFs (Vertrag 2 unter `pdf/<auftrag>/<index>.pdf`) bleiben 30 Tage lokal gespeichert, damit „Erneut senden“ ohne VM-Web funktioniert. Aufgeräumt wird beim Start und danach einmal täglich. Ältere `jobs.json` ohne Stücke liest der Dienst als Auftrag mit einem Stück.

## Update

VM-Web und Druckservice haben dieselbe Release-Version (Root-`package.json`, `.github/scripts/set-version.mjs`).

- **Prüfung beim Start:** Die App-Shell fragt einmal `GET /v1/status` ab und vergleicht `version` mit der eigenen Version. Das passiert nur, wenn der Druckservice in diesem Browser schon einmal erreichbar war (`localStorage`), damit Browser nicht alle Personen nach Zugriff aufs lokale Netzwerk fragen. Entwicklungsstände (`0.0.0`, `0.0.0-dev`) werden nicht geprüft.
- **Älterer Druckservice** (oder `contracts` ohne den aktuellen Vertrag): Dialog mit „Jetzt aktualisieren“. VM-Web schickt `POST /v1/update { version: <VM-Web-Version> }` und fragt danach `/status` ab, bis die neue Version gemeldet wird (höchstens 60 s), dann „Druckservice aktualisiert“.
- **Neuerer Druckservice:** nur ein Hinweis, der Druckservice installiert keine älteren Versionen.
- **Ablauf im Druckservice:** nur `X.Y.Z` und nur neuer als die laufende Version (`400 update-invalid-version`), nur als installierte Binärdatei unter Linux (sonst `400 update-unsupported`), ein Update gleichzeitig (`409 update-running`). Er lädt `SHA256SUMS` und `vm-web-print-<version>-linux-<arch>.tar.gz` aus dem GitHub-Release `v<version>`, prüft die Prüfsumme, ersetzt `~/.local/bin/vm-web-print` atomar, antwortet `200` und beendet sich mit Exit-Code 75. systemd startet ihn wegen `Restart=on-failure` nach 5 s neu. Fehler beim Laden oder Prüfen → `502 update-failed`, die alte Version läuft weiter. Konfiguration, Unit-Datei und Verlauf bleiben unverändert.
- **Druckservices vor diesem Endpunkt** antworten `404`. VM-Web zeigt dann die Anleitung für ein einmaliges Update von Hand (Archiv aus dem Release, `./install.sh`).

## Umsetzung

- `apps/print-service`: Node ohne weitere Abhängigkeiten außer `zod` (HTTP mit `node:http`, Multipart und Downloads über die eingebaute Fetch-API, Druck über `child_process`).
- Druckausgabe hinter `PrinterBackend`; MVP: `CupsBackend` mit `lpstat`, `lpoptions`, `lp` und `cancel`. Die `lp`-Optionen folgen der CUPS-Doku ([Command-Line Printing and Options](https://www.cups.org/doc/options.html), [lp(1)](https://www.cups.org/doc/man-lp.html)):
  - `-o sides=one-sided | two-sided-long-edge | two-sided-short-edge`. Laut Doku passt `two-sided-long-edge` zu Hochformat und `two-sided-short-edge` zu Querformat; VM-Web wählt die Kante deshalb je Stück nach der Ausrichtung seiner Seiten (`VMWeb-Print-Sides`).
  - `-o media=A4 | A3`. Groß- und Kleinschreibung zählt laut Doku nicht; welche Formate ein Drucker kennt, steht in seinem PPD (`lpoptions -p <drucker> -l`). A3 steht nicht in der Liste der Standardnamen der Doku, die meisten A3-fähigen Drucker führen es aber unter diesem Namen.
  - Keine Skalierungsoption: Ohne `-o fit-to-page` druckt CUPS in der Größe, die im PDF steht – die Stücke sind schon auf das Papier eingepasst. Das früher gesetzte `fit-to-page=false` beschreibt die Doku nicht; es entfällt.
  - `-n <kopien>` und bei mehr als einer Kopie `-o collate=true`, sonst kämen die Kopien laut Doku unsortiert (alle Seite 1, dann alle Seite 2 …).
  - `lpstat -W not-completed | completed` steht vor `-o` und dem Druckernamen, wie die Doku es verlangt. CUPS meldet keinen Seitenfortschritt, `printedPages` bleibt `null`. Windows kommt als zweite Umsetzung dazu (D-4).
- Konfiguration in `~/.config/vm-web-print/config.json` (`allowedOrigin`) oder `VMWEB_PRINT_ORIGIN`; Verlauf und PDFs in `~/.local/share/vm-web-print/`.
- VM-Web fragt den Status beim Öffnen des Druckdialogs und im Druckverlauf ab (alle 2 s, solange die Seite sichtbar ist). Ist er nicht erreichbar (Timeout 1,5 s), zeigt VM-Web Warnung, Installationsanleitung und den Browser-Druck als Ausweg (D-3).
