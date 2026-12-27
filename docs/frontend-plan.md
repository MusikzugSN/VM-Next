# Frontend-Plan (`apps/web`)

Stufenplan für das Angular-Frontend von VM-Web.

**Grundlagen:**

- [Anforderungen](requirements.md), Abschnitt „Seiten & Unterseiten“
- [API-Katalog](api.md)
- Mockups: <https://claude.ai/artifact/1WwdmV83YPmcuAconCEUAr>. 36 Screens, jeweils für Desktop, Tablet und Mobil, gegliedert in die fünf Bereiche.
- Design Guideline: <https://claude.ai/artifact/LDi95rWoEnHsFZeFaobAWS>. Glossar, Ikonografie und Statusmuster sind ins [UI/UX-Konzept](ux-konzept.md) übernommen; ihre Token-Namen stehen noch im shadcn-Schema.
- [Design-System](design-system.md): maßgeblich für Tokens (`--mat-sys-*`) und `vm-*`-Bausteine im Code.
- [UI/UX-Konzept](ux-konzept.md): maßgeblich für Komponentenmuster, Aktionen (Name + Icon), Meldungstexte und Glossar.

**Arbeitsweise wie bei der API:**

- Gebaut wird in Stufen.
- Nach jeder Stufe muss `pnpm nx run-many -t lint typecheck test build -p web shared` grün sein.
- Danach folgen eine Zusammenfassung, ein Commit-Vorschlag und ein Stopp bis zur Freigabe.
- `apps/api` bleibt unverändert. Fehlt etwas an der API, wird es vorher in `docs/api.md` und `libs/shared` nachgezogen und dir gemeldet.

## Querschnitt (gilt für alle Stufen)

| Thema | Festlegung |
| --- | --- |
| Struktur | `apps/web/src/app/{core,shared,features/<bereich>}`. `core` enthält API-Client, Sitzung, Guards und Layout. `libs/ui` enthält M3-Theme, Zard-Basis und die `vm-*`-Bausteine, `shared/ui` die fachlichen Komponenten. Jeder Bereich wird per Lazy Loading geladen (`loadChildren`). |
| Zustand | Signals. Pro Seite ein kleiner Store (`signal` plus `resource`/`httpResource`), kein NgRx. |
| API-Zugriff | URLs nur über `apiUrl(API_ROUTES…)` aus `@vm-web/shared`. Typen per `z.infer` aus den Shared-Schemas. Responses werden im Dev-Build mit Zod geprüft, im Prod-Build nicht (Bundle-Größe und Laufzeit). |
| Routen | Englisch. Alle Pfade stehen als `APP_ROUTES` mit `appPath()` in `@vm-web/shared` (`libs/shared/src/lib/app-routes.ts`), analog zu `API_ROUTES`. Links: `appPath(APP_ROUTES.me.folder, { folderId })`; Angular-Routing: `childSegment(path, parent)`; Pfadparameter als `:name`; Reiter einer Seite sind Query-Parameter (`?tab=`), damit Links stabil bleiben. Das Angular-Routing, die Links und später die API (Weiterleitungen nach dem Login, Links in E-Mails o. Ä.) nutzen dieselben Konstanten. Tabelle siehe „Routen“. |
| i18n | Transloco, vorerst nur `de-DE`. Dateien unter `apps/web/public/translate/de-DE/`, ausgeliefert als `/translate/de-DE/…`. **Global** (`global.json`, beim Start geladen): Navigation, allgemeine Aktionen (Speichern, Abbrechen, Löschen …), Glossarbegriffe, Statuswörter (StatusBadge), Fehler-Codes der API (`errors.<code>`), Validierung, Seitenhülle. **Scopes** (`<scope>.scope.json`, mit dem Bereich per Lazy Loading geladen): `auth`, `me`, `library`, `print`, `system`, `legal`, `members`. Ein eigener `TranslocoLoader` bildet `de-DE` auf `global.json` und `me/de-DE` auf `me.scope.json` ab. Ein Test prüft, dass alle verwendeten Schlüssel vorhanden sind. |
| Fehler | Ein Interceptor wandelt Problem Details in `ApiProblem` um. Formulare mappen `errors[].pointer` auf Felder. Die Texte kommen aus i18n unter `errors.<code>`. Der Interceptor erledigt nur, was überall gleich ist: Bei 401 geht es zu `/login?returnTo=…`, bei `account-blocked` zu `/blocked`. 403 und 404 entscheidet die aufrufende Stelle: Beim Laden einer Seite folgt „Kein Zugriff“ bzw. „Nicht gefunden“, bei einer Aktion ein Toast. |
| Rechte | `SessionStore.can(code, ensembleId?)` bildet die Logik aus `AccessContext` nach (`club` / `anyEnsemble` / Ensemble mit Vererbung, Admin). Routen-Guard: `canMatch: [permission('score.view')]`. Menüpunkte ohne Recht werden ausgeblendet. |
| Listen | Eine Hilfsfunktion `cursorList()` (Signal mit `items`, `loadMore`, `loading`). Desktop und Tablet zeigen Tabellen, Mobil zeigt Karten. „Mehr laden“ als Button, kein Endlos-Scrollen (Tastatur, Barrierefreiheit). |
| Suche & Filter | Suchfeld mit Filter-Button (`sliders-horizontal`), Zähler-Badge und Chips. Der Filter öffnet sich als Dialog (480 px), mobil als Bottom-Sheet. Der Filterzustand steht in den Query-Parametern der URL. |
| Responsiv | `BreakpointObserver` liefert ein Signal `viewport()` mit `mobile` / `tablet` / `desktop` (768 / 1280 px). Wo die Mockups abweichen, gibt es eigene Templates, sonst nur Tailwind-Klassen. |
| Barrierefreiheit | Fokusring über Token `ring`. Fokus wird bei jedem Routenwechsel auf das `h1` gesetzt. Toasts mit `aria-live`. `axe-core` steht zur Verfügung; Tests damit gibt es bisher nur für einzelne Seiten, flächendeckende a11y-Tests stehen aus. |
| Downloads | PDF, ZIP und CSV über `<a href download>` auf die API-URL (Cookie-Sitzung, kein Blob). Druck-PDFs gehen per POST, daher als Blob. |
| Tests | Vitest (`@angular/build:unit-test`): Stores, Guards, Interceptor und Rechte-Logik als Unit-Tests, Seiten als Komponententests mit gemocktem `HttpTestingController`. E2E kommt später (laut Anforderungen). |

## Routen

Die Routen weichen bewusst von den deutschen Vorschlägen in `requirements.md` ab. Die Bereiche heißen wie in der API: `library` (Notenverwaltung) und `system`.

| Seite | Route | Recht |
| --- | --- | --- |
| Anmeldung | `/login` (`?error=`, `?returnTo=`) | öffentlich |
| Konto gesperrt | `/blocked` | öffentlich |
| Kein Zugriff / Nicht gefunden | `/forbidden`, `/**` | – |
| Start | `/me` | Mitglied |
| Mappen / Mappe | `/me/folders`, `/me/folders/:folderId` | Mitglied |
| Events / Event | `/me/events` (`?tab=archive`), `/me/events/:eventId` | Mitglied |
| Tags | `/me/tags`, `/me/tags/club/:tagId`, `/me/tags/personal/:tagId` | Mitglied |
| Stück (Mein Bereich) | `/me/scores/:scoreId` | Mitglied |
| Meine Uploads | `/me/uploads` | Mitglied |
| Erstattungen / Neue Erstattung / Erstattung | `/me/claims`, `/me/claims/new`, `/me/claims/:claimId` | Mitglied; in der Seitenleiste nur, wenn eine Kasse erreichbar ist (`canClaim`) |
| Profil | `/me/profile` | Mitglied |
| Stücke / anlegen / Stück | `/library/scores`, `/library/scores/new`, `/library/scores/:scoreId` | `score.view` / `score.create` |
| Stücke importieren (CSV) | `/library/scores/import` | `score.create` und `score.edit` |
| Prüfung | `/library/review`, `/library/review/:uploadId` | `sheet.approve` |
| Mappen / bearbeiten | `/library/folders`, `/library/folders/:folderId` | `folder.view` |
| Events / bearbeiten | `/library/events`, `/library/events/:eventId` | `event.view` |
| Vereins-Tags | `/library/tags` | `tag.view` |
| Stimmen & Instrumente | `/library/voices` | `voice.view` |
| Druck & Besetzung | `/library/print-setup`, `/library/print-setup/:ensembleId` | `ensemble.print-setup` oder `ensemble.edit` |
| Druckverlauf | `/print` | Mitglied |
| Mitglieder | `/members` | `member.read` |
| Mitglied anlegen | `/members/new` | `member.create` |
| Mitglied | `/members/:memberId` (Stammdaten; weitere Tabs folgen mit ihren Scheiben) | `member.read`, Bearbeiten nach `canWrite`/`canDelete` aus `header` |
| Satzung & Regeln | `/members/settings` (ohne Reiter: Regeln mit Zeitraum, gruppiert, „Stand am“, „+ Regel hinzufügen“; darunter „Weitere Einstellungen“) | `member.settings-read`; ohne `member.settings` nur Ansicht |
| Buchhaltung: Übersicht, Buchungen, Buchung, Konten & Kassen, Berichte | `/accounting`, `/accounting/entries` (`?tab=drafts\|without-receipt`), `/accounting/entries/:entryId`, `/accounting/accounts`, `/accounting/reports` (`?tab=cash\|areas\|projects\|export`) | `accounting.view`, `accounting.close` oder `accounting.audit` |
| Erstattungen / Erstattung | `/accounting/claims` (`?tab=open\|approved\|all`), `/accounting/claims/:claimId` | wie Übersicht |
| Belege | `/accounting/receipts` | wie oben oder `accounting.receipts` |
| Abschluss / Kassenprüfung / Einstellungen | `/accounting/closing`, `/accounting/audit`, `/accounting/settings` | `accounting.close` oder `accounting.audit` / wie Übersicht / `accounting.settings` |
| Benutzer / Detail | `/system/users`, `/system/users/:userId` | `user.view` |
| Ensembles / Detail | `/system/ensembles`, `/system/ensembles/:ensembleId` (`?tab=lineup\|members\|print`) | `ensemble.view`; mit nur `member.view` zeigt die Liste die eigenen Ensembles und die Detailseite nur den Tab „Mitglieder“ |
| Rollen / Rolle | `/system/roles`, `/system/roles/:roleId` | `role.view` |
| Konfiguration | `/system/settings` (`?tab=club\|defaults\|print\|fields`) | `config.view` oder `config.edit` (Tab Eigene Felder auch mit `member.settings`; Notenwart:innen verwalten die Felder im Stückformular) |

Tabs, die einen Teil einer Seite zeigen, sind Query-Parameter. So bleiben Links stabil und die Zurück-Taste funktioniert.

## Stufe 0 – Fundament

**Ziel:** Leere App mit Design-Tokens, Zard UI, i18n und API-Client.

**Aufgaben:**

- Tailwind CSS v4 und Zard UI einrichten (`components.json`, Zard-CLI). In `styles.css` kommen die Tokens aus der Design Guideline (shadcn-Variablen und `brass`/`*-soft`/`*-ink`), dazu Inter über `@fontsource-variable/inter`, lokal gebündelt, kein Google-CDN.
- Basis-Komponenten von Zard holen: Button, Badge, Input, Select, Checkbox, Switch, Dialog, Alert Dialog, Sheet, Tabs, Table, Dropdown Menu, Command, Toast (Sonner), Tooltip, Toggle Group.
- Transloco mit eigenem Loader für `/translate/de-DE/global.json` und `*.scope.json`; alle Fehler-Codes aus `docs/api.md` kommen in `global.json`.
- `APP_ROUTES` und `appUrl()` in `libs/shared` mit Tests. Dazu ziehe ich die drei fest eingetragenen Frontend-Pfade der API nach: `/me`, `/login?error=` und `/gesperrt` → `/blocked`. Sonst landet ein gesperrtes Konto auf „Nicht gefunden“. Das ist die einzige Änderung an `apps/api`; `docs/api.md` wird angepasst.
- `proxy.conf.json` korrigieren: Es leitet heute `/api` weiter, richtig ist `/internal` nach `http://localhost:3000`.
- `provideHttpClient(withXsrfConfiguration({cookieName:'XSRF-TOKEN', headerName:'X-XSRF-TOKEN'}), withInterceptors([problemInterceptor]))`.
- `ApiProblem`, `cursorList()` und das `viewport()`-Signal anlegen.
- `nx-welcome.ts` entfernen. `index.html` bekommt `lang="de"` und den Titel „VM-Web“.
- Budget für das initiale Bundle: Warnung ab 700 kB, Fehler ab 1 MB. Stand Stufe 0: 600 kB roh, 145 kB übertragen (Angular etwa 250 kB, CSS 102 kB, zod 100 kB, Toasts und tailwind-merge etwa 70 kB). zod wird mit `import * as z from 'zod'` eingebunden, die benannte Form zieht alle zod-Übersetzungen mit (454 statt 85 kB).

**Prüfung:**

- lint, test und build sind grün.
- Eine Demo-Route zeigt Buttons und Badges in den Token-Farben (wird in Stufe 1 entfernt).
- Interceptor-Tests decken 400 mit `errors[]`, 401, 403 und 404 ab.

## Stufe 1 – Anmeldung, Layout, Navigation

**Mockups:** Öffentlich (Anmeldung, Konto gesperrt, Fehlerseiten) sowie die Hülle aus allen anderen Screens (Seitenleiste, Kopfzeile, untere Leiste).

**Aufgaben:**

- `SessionStore` auf Basis von `GET auth/session`, `APP_INITIALIZER` lädt die Sitzung.
- Guards: `authGuard` und `permission(...)`; `blockedGuard` leitet nach `/blocked`.
- Seiten `/login` (Logo und Banner aus `auth/login-page` und `auth/branding/logo`), `/blocked`, `/forbidden` und „Nicht gefunden“.
- Layout:
  - Desktop: feste Seitenleiste, 256 px.
  - Tablet: Sheet von links.
  - Mobil: Kopfzeile, Menü-Button und untere Leiste je nach Bereich. In Mein Bereich und überall außerhalb der Notenverwaltung: Start, Mappen, Events, Profil. Unter `/library`: Mein Bereich (zurück), Stücke, Prüfung mit Zähler, Mappen, Events; Ziele ohne Recht entfallen, bleibt außer „Mein Bereich“ keins übrig, gilt die Leiste von Mein Bereich. „Mein Bereich“ ist dort nie aktiv, die Stimme steht nur in Mein Bereich über dem Inhalt.
- Kopfzeile: Brotkrumen und Seitentitel, aktive Stimme (VoiceChip-Menü, M-2, `me/voice-context`, nur in Mein Bereich), Benutzermenü mit Abmelden (`auth/logout`).
- Navigation wird aus einer Konfiguration mit Recht je Eintrag erzeugt. Der Zähler „Prüfung 4“ kommt aus `review` (Anzahl) und erscheint nur mit `sheet.approve`.
- Kein Ensemble-Umschalter (entschieden): Mein Bereich zeigt immer alle eigenen Ensembles. Oben in der Seitenleiste stehen Vereinslogo und Vereinsname.

**Prüfung:**

- Echter Login über Pocket ID mit `PUBLIC_BASE_URL=http://localhost:4200`.
- Als „Musiker Local“ sind nur Mein Bereich und Drucken sichtbar, als Admin alles.
- Navigation per Tab-Taste durch Seitenleiste und Menü funktioniert.
- Mobil-, Tablet- und Desktop-Ansicht wurden im Browser-Pane geprüft.

## Stufe 2 – Mein Bereich

**Mockups:** Start, Stimmen wählen, Mappen, Mappe, Events, Event, Tags, Stück, Meine Uploads, Profil.

**Eigene Komponenten:** `StatusBadge`, `VmChip` mit `VoiceChipPicker`, `ScoreRow` (mit Nummernfeld 40×40) und `PdfViewer` (pdf.js).

**Aufgaben:**

- `/me`: Start mit kommenden Events, Mappen und Upload-Status. Beim ersten Besuch ohne Stimmen öffnet sich der Dialog „Stimmen wählen“ (M-1).
- `/me/folders` und `/me/folders/:folderId`: Suche, Ersatz- und Fehlt-Hinweise, ZIP-Download. „Drucken“ ist bis Stufe 6 ein Platzhalter-Dialog.
- `/me/events` mit den Tabs Kommende und Archiv, `/me/events/:id` mit der Setlist.
- `/me/tags` und die Tag-Seiten: Vereins-Tags und persönliche Tags.
- `/me/scores/:scoreId`: PDF-Vorschau der eigenen Stimme, Download, persönliche Tags. „Fehlende Stimme hochladen“ öffnet den Upload-Dialog aus Stufe 4; bis dahin ist der Link deaktiviert.
- `/me/uploads` mit Ablehnungsgrund; `/me/profile` mit Stimmen, Ensembles und Rollen.
- `PdfViewer`: pdf.js als Worker. Bietet Blättern, Zoom und Seitenzahl, per Tastatur bedienbar. Er wird in Stufe 4 für die Prüfung wiederverwendet.

**Prüfung:**

- Komponententests je Seite.
- Ein axe-Test pro Seite.
- Manueller Durchlauf als Musiker:in mit Daten aus der Dev-Datenbank.

## Stufe 3 – Notenverwaltung: Stammdaten

**Mockups:** Stücke (mit Filter), Stück anlegen, Stück, Stimmen & Instrumente, Vereins-Tags, Mappen, Mappe bearbeiten, Events verwalten, Event bearbeiten.

**Aufgaben:**

- `/library/scores`:
  - Tabelle mit festen und eigenen Feldern als Spalten.
  - Spalte „In Mappen“ mit einem Chip je Mappe und Nummer (nicht sortierbar); mobil unter Titel und Komponist (N-5).
  - Standardmäßig sichtbar: Titel, Arrangeur, Mappen, eigene Felder, Vollständigkeit. Komponist, Dauer, Verlag und Verlagsnummer nur über das Spaltenmenü; die Auswahl steht in `localStorage` unter `vmweb.scoreTable.hiddenColumns.v2`.
  - Sortierung und Filter-Dialog, darin „Mappe“ (`folderId`, Mappen aus `folders/folder-list`).
  - Vollständigkeit „18/24“.
  - CSV-Export.
  - Mobil als Karten.
- `/library/scores/new`: Formular mit eigenen Feldern; „Feld hinzufügen“ legt ein neues eigenes Feld direkt im Formular an (N-2). Mit `folder.edit` darunter die Karte „Mappen“: Mappen wählen (`vm-folder-choice`), je Mappe optional eine Nummer (Platzhalter: nächste freie aus `numbering`). Gespeichert wird in einem Aufruf, Stück und Zuordnung atomar; eine belegte Nummer steht am Feld, das Formular bleibt offen. Danach öffnet das Stück im Tab „Mappen & Nummern“ (N-5).
- `/library/scores/:scoreId` mit den Tabs Stammdaten, Stimmen & Vollständigkeit sowie Mappen & Nummern. Die Stammdaten speichern automatisch (`docs/ux-konzept.md`, „Automatisch speichern“).
- `/library/scores/import` (N-19): CSV wählen → je Spalte ein Ziel wählen (festes Feld, eigenes Feld, neues eigenes Feld, Mappe, Nummer in der Mappe, nicht importieren), Mappe alternativ als fester Name, Ensemble für Mappen → Vorschau über `scores/scores/import` mit `dryRun` (Treffer, Aktion je Zeile umstellbar, Fehler und Warnungen) → Importieren. Die Zuordnung wird je Spaltenname in `localStorage` gemerkt.
- `/library/voices`: Liste nach Instrument gruppiert, mit Autovervollständigung und Ersatzstimmen. Das Plus am Instrument legt eine Stimme mit vorausgewähltem Instrument an; die Reihenfolge innerhalb eines Instruments ändert man per Ziehen oder mit den Pfeilen.
- `/library/tags`: Tags anlegen, umbenennen und löschen; die Bestätigung erfolgt als Toast mit „Rückgängig“, wo das umkehrbar ist.
- Mappen und Events verwalten:
  - `/library/folders` und `/library/folders/:folderId` mit Nummern je Stück.
  - `/library/events` und `/library/events/:eventId` mit Setlist. Die Reihenfolge lässt sich per Drag & Drop (`@angular/cdk/drag-drop`) ändern, alternativ per Tastatur über „Nach oben“ und „Nach unten“ (N-16). Jede Änderung der Setlist speichert sofort; Entfernen lässt sich in der Snackbar rückgängig machen.
  - Mappe und Event teilen sich den Kopf `library/ui/collection-details` (Name, Datum nur beim Event, Ensemble, „In Mein Bereich anzeigen“); er speichert automatisch.
  - Schalter „in Mein Bereich anzeigen“ (N-15).

Diese Stufe ist die größte. Bei Bedarf teile ich sie in **3a** (Stücke, Stimmen, Tags) und **3b** (Mappen, Events).

**Prüfung:**

- Als Notenwart:in wird eine Mappe angelegt, Stücke werden nummeriert, und die Mappe erscheint in Mein Bereich.
- Die Setlist lässt sich allein per Tastatur sortieren.

## Stufe 4 – Hochladen & Prüfung

**Mockups:** Hochladen (Dialog), Prüfung.

**Aufgaben:**

- Upload-Dialog, aufrufbar aus jeder Liste und aus Mein Bereich:
  - Mehrfachauswahl und Drag & Drop von Dateien.
  - Stimmenvorschlag aus dem Dateinamen (API).
  - Zusammenfassung vor dem Absenden.
  - Fortschritt je Datei.
- `/library/review` und `/library/review/:uploadId`:
  - Warteschlange mit `PdfViewer`, Drehen und Zuschneiden. Zuschneiden geht per Ziehen eines Rahmens oder über Zahlenfelder als Tastatur-Alternative.
  - Zuordnung von Stück und Stimme.
  - „Annehmen & weiter“ und „Ablehnen mit Grund“; Ersetzen nur mit Löschrecht.
- Tastenkürzel A / R / ← / → (N-13) über `previousUploadId`/`nextUploadId`. Die Kürzel sind nur aktiv, wenn der Fokus nicht in einem Eingabefeld liegt.
- Sammel-PDF aufteilen (N-18): „Aufteilen …“ an jeder PDF im Upload-Dialog öffnet einen Viewer mit allen Seiten untereinander. An einer Seite setzt man „ab hier“ Stück und Stimme oder „überspringen“; die Werte gelten bis zur nächsten Markierung. Beim Übernehmen teilt `pdf-lib` die PDF im Browser, die Abschnitte ersetzen die Datei in der Upload-Liste. Neue Stücke werden über `scores/scores/create` angelegt (nur mit `score.create`).
- Scans umwandeln (N-10, N-12, S-4): `features/uploads/scan-convert/`. `ScanConverter.convert` erkennt Scan-Seiten an einem Bild, das mindestens die Hälfte der Seite deckt (`scan-detect.ts`, Operatorliste von pdf.js mit mitgeführter CTM), rendert sie mit 300 dpi (höchstens 16,7 MP je Seite, Grenze von iOS Safari) und baut mit pdf-lib ein neues PDF: Schwarzweiß als 1-bit-Bild mit Otsu-Schwellwert und `CompressionStream('deflate')`, Graustufen als JPEG; Notensatz-Seiten werden kopiert. Es liegt immer nur eine Seite im Speicher. Die Pixelarbeit läuft im Hauptthread (pdf.js rendert in seinem eigenen Worker, das Umrechnen dauert je Seite nur Millisekunden), ein eigener Web Worker ist dafür nicht nötig. Ergebnis nur, wenn Seitenzahl gleich und Datei kleiner; Fehler → Original mit Hinweis, Abbrechen über `AbortSignal`. Upload-Dialog: Auswahl nur mit `sheet.approve`, gilt für Dateien mit Stück und Stimme. Prüfansicht: Auswahl, Vorher/Nachher der aktuellen Seite, beim Annehmen `review/uploads/:uploadId/replace-file` vor `approve`.
- Auf dem Tablet lässt sich die Warteschlange einklappen.

**Prüfung:**

- Ein Upload als Musiker:in erscheint als „Ungeprüft“ und wird als Notenwart:in angenommen.
- Danach ist das Notenblatt in der Mappe sichtbar, und der Status unter Meine Uploads ist „Freigegeben“.

## Stufe 5 – Systemverwaltung

**Mockups:** Benutzer, Benutzer-Detail, Ensembles, Ensemble-Detail mit Tab Druck, Rollen, Rolle, Konfiguration.

**Aufgaben:**

- `/system/users` und `/system/users/:userId`: Rolle je Ensemble zuweisen, Stimmen vorbelegen (speichert automatisch), Konto sperren.
- `/system/ensembles` und `/system/ensembles/:ensembleId`:
  - Ensemble-Baum.
  - Stammdaten, Besetzung, Mitglieder und Druckregeln.
  - Import der Besetzungs-Vorlage.
- `/system/roles` und `/system/roles/:roleId`:
  - Rechte-Matrix, gruppiert nach Noten, Mitglieder und System; Kästchen nur, wo es das Recht gibt. Vorausgesetzte Rechte werden mit angehakt, Vereinsrechte tragen den Hinweis „Gilt im ganzen Verein“.
  - „Auf Standard zurücksetzen“.
  - Warnbanner bei Vereinsrechten (B-1).
- `/system/settings` mit den Tabs Verein & Anmeldung (mit Logo-Upload), Standardwerte, Drucken, Uploads (Vorgabe für Scans) und Eigene Felder.
- **Änderungsprotokoll (S-6) entfällt.** Es gibt dafür keinen API-Endpunkt (bewusst nicht im MVP), obwohl ein Mockup existiert. Die Route wird nicht angelegt.

**Prüfung:**

- Der Admin vergibt einer Person eine Rolle im Sub-Ensemble; danach sieht diese Person die neuen Bereiche.
- Die Rechte-Matrix ist mit dem Screenreader-Label „Stücke – Bearbeiten“ bedienbar.

## Stufe 6 – Drucken

**Mockups:** Druckdialog, Druckverlauf (die Dateien heißen `druck-warteschlange-*`).

**Aufgaben:**

- Druckdialog, aufrufbar aus Mappe, Event, Stück und Stückliste:
  - Auswahl von Umfang und Stimmen. Aus Mein Bereich sind die aktiven Stimmen vorgewählt, aus der Notenverwaltung keine (`preselect: 'none'`).
  - Druckregeln des Ensembles werden nur angezeigt.
  - Vorab steht fest, welcher Weg genommen wird: Browser oder Druckservice (läuft der Druckservice, immer er; sonst feste Seitengrenze von 5 Seiten, D-2, D-3).
- Jeder Weg beginnt mit `POST print/print-job`; die API liefert ein Token und die Stücke.
- Browser-Weg: Jedes Stück kommt als Blob in ein verstecktes `iframe`, danach folgt `print()`. Bei mehreren Stücken zeigt der Dialog die Liste und druckt mit „Stück k von n drucken“ eines nach dem anderen.
- Geräte-Weg (Smartphone, Tablet): ein Stück öffnet sich sofort; mehrere stehen als Liste mit „Öffnen“ je Stück und „Alle teilen“ da. Beim Schließen meldet der Dialog den Auftrag mit `print-job/{token}/close` ab.
- Druckservice-Weg: ein `PrintServiceClient` hinter einer Schnittstelle, der `http://127.0.0.1:<port>` anspricht und mit Vertrag 2 nur Token und Stückliste schickt; der Druckservice lädt die Stücke selbst. Meldet er Vertrag 2 nicht, erscheint der Update-Dialog. Ist der Druckservice nicht erreichbar, erscheinen eine Warnung mit Installationsanleitung und ein Fallback auf den Browser-Druck (D-3).
- `/print`: Verlauf vom lokalen Druckservice mit den Zuständen Wartend, Druckt, Fertig und Fehler, bei mehreren Stücken „x von n Stücken fertig“, sowie „Erneut senden“. Statuswechsel werden als Toast angekündigt.

**Abhängigkeit:**

- `apps/print-service` ist bisher nur ein Gerüst, und seine HTTP-Schnittstelle (Port, Endpunkte, Origin-Prüfung) ist nicht festgelegt.
- Vorschlag: In dieser Stufe lege ich den Vertrag als Zod-Schema in `libs/shared/src/lib/print-service` an und baue das Frontend dagegen.
- Der Druckservice selbst wäre ein eigener Auftrag nach dem Frontend.
- Bis dahin funktioniert der Browser-Weg vollständig, und `/print` zeigt die Installationsanleitung.

**Prüfung:**

- Eine Stimme mit 3 Seiten öffnet den Browser-Druckdialog.
- Eine ganze Mappe ohne Druckservice zeigt Warnung und Fallback.
- Gegen einen Mock des Druckservice (im Test) zeigt der Verlauf alle vier Zustände.

## Mitgliederverwaltung – Mitglieder-Kern (Scheibe 2)

**Mockups:** `Main` (Liste), `MitgliedNeu`, `MitgliedStammdaten`, `MemberHead` im Design-Artefakt „VM-Web Mitgliederverwaltung – Mockups“. Regeln: [members.md](members.md).

- Seitenleiste: „Mitglieder“ mit `member.read`; der Eintrag bleibt in „Einstellungen Mitglieder“ inaktiv (`inactiveFor`).
- `/members`: Suche (Name, E-Mail, Nummer), Filter Ensemble und Status („Ohne Ausgetretene“ als Standard, „Alle“), Sortierung nach Name oder Nummer, „Mehr laden“. Spalten Nr., Name (E-Mail oder Alter), Status, Ensembles, Mitglied seit. Die Spalten Modell und Zugang aus dem Mockup kommen mit Scheibe 3 bzw. 5.
- `/members/new`: Karten Person, Kontakt, Status & Ensembles (nur eigene `member.create`-Ensembles), Erziehungsberechtigte (Pflicht bei Minderjährigen, Hinweis wie im Mockup). Dublettenwarnung, sobald Vor- und Nachname stehen (`duplicate-check`, entprellt). Mitgliedschaft und Modellwahl folgen mit Scheibe 3, eigene Felder als Folgeaufgabe.
- `/members/:memberId`: Kopf mit Name, Nummer, Eintritt, Alter, Ensembles, Status, Austritt und Zugang; Knöpfe „Austritt erfassen“ (`canWrite`) und „Endgültig löschen“ (`canDelete`). Darunter Stammdaten als Formular (ohne `canWrite` gesperrt), Erziehungsberechtigte mit Dialog „Person verknüpfen“ (neue Person oder Mitglied suchen), Notfallkontakte im Dialog, Ensembles mit Datum, Status-Historie mit „Status ändern“. Die Reiter des Mockups kommen, sobald es einen zweiten Reiter gibt.
- Austritt im Dialog: Kündigungsdatum, Austrittsdatum (Vorschlag aus `exit-preview`), Grund; Warnung und Pflichtfeld Begründung, wenn die Frist unterschritten ist; Schalter „Konto sperren“, wenn ein aktives Konto verknüpft ist.
- Löschen im Dialog mit Eingabe des Namens.
- Einstellungen Mitglieder: Reiter „Mitgliedsnummern“ (Vorsatz, Stellen, nächste Nummer mit Vorschau).
- Texte im Scope `members`; Fehler `notice-period-violated`, `already-exited`, `guardian-required` global.

## Mitgliederverwaltung – Mitgliedschaften & Prüfungen (Scheibe 3)

**Mockups:** `MitgliedMitgliedschaft`, `Mitgliedschaft`, `DialogHinzufuegen`, `Jahreswechsel`, `MitgliedNeu` (Karte „Mitgliedschaft“), `MemberHead` (Reiterleiste), `Sidebar`. Regeln: [members.md](members.md#mitgliedschaften-scheibe-3-v-9-bis-v-14).

- Seitenleiste: „Aufgaben“ mit `member.write` oder `member.applications` und Zahl aus `members/nav-counts` (`MemberTasksCountStore`, nach jeder Aktion und jedem bearbeiteten Antrag neu geladen). Die Seite zeigt Kacheln aus `checks/summary` (`features/members/tasks/task-tiles.ts`); die Unterseiten Satzungsverstöße, Datenqualität und Fristen sind eine Komponente (`member-checks-page`), die ihren Abschnitt aus den Routendaten (`section`) liest. „Mitglieder“ bleibt in Einstellungen und Aufgaben inaktiv.
- `/members/:memberId?tab=membership`: Reiterleiste „Stammdaten“ und „Mitgliedschaft“ (weitere Reiter mit Scheibe 4 und 5). Ohne Mitgliedschaft: Karte „Keine Mitgliedschaft“ mit „Mitgliedschaft anlegen“ und „Zu bestehender Mitgliedschaft hinzufügen“. Mit Mitgliedschaft: dieselbe Ansicht wie auf der Seite der Mitgliedschaft (`vm-membership-view`, eingebettet) plus Karte „Nachweis in Ausbildung“ mit Dialog (Ablauf vorgeschlagen aus `trainingProofMonths`).
- Einzelmodelle bleiben unsichtbar (V-9): Die Ansicht zeigt nur „Aktuelles Modell“ mit Beitrag und „Modell wechseln“, keinen Link zur Mitgliedschaft und keine Personenliste. Wechselt eine Einzelmitgliedschaft zu einem Gruppenmodell, erscheint sie ab dann als Gruppe mit Link „Mitgliedschaft öffnen“ und „Person hinzufügen“.
- `/members/memberships/:membershipId`: Titel aus Modell und Nachnamen der sichtbaren Personen, Beitrag, „seit“, beitragszahlende Person. Hinweise zum Jahreswechsel mit Vorschlag per Klick, Belegung Erwachsene/Kinder jetzt und zum nächsten Stichtag, Regel des Modells, Personen mit Einstufung beider Jahre (Zeilen mit Wechsel markiert), „N weitere Personen“ ohne Namen, Historie. Aktionen (nur `canWrite`) über Dialoge: Person hinzufügen (Mitgliedersuche, bei 409 Vorschlag „Eigene Mitgliedschaft anlegen“), Austragen (optional eigene Einzelmitgliedschaft ab dem Folgetag), Modell wechseln, beitragszahlende Person, Grenze überschreiben mit Grund.
- Dialog „Zu bestehender Mitgliedschaft hinzufügen“ (`vm-join-membership-dialog`): Gruppensuche mit „Passt“/„Voll“, Belegung und Datum. Am Mitglied fügt er direkt hinzu, beim Anlegen wählt er nur aus.
- `/members/new`: Karte „Mitgliedschaft“ mit „Neue Mitgliedschaft“ (Modell, Vorschlag aus `create-form`) oder „Zu bestehender hinzufügen“. Antwortet die API mit 409 `membership-limit-exceeded`, erscheint der Hinweis mit „Neue Mitgliedschaft verwenden“.
- `/members/checks?tab=`: Reiter Jahreswechsel, Datenqualität, Fristen & Nachweise mit Zahlen aus `checks/summary`. Jahreswechsel: Hinweis, ab wann der Reiter aktiv ist; Kacheln je Art; Tabelle Mitgliedschaft, was passiert, Beitrag vorher/nachher, Vorschläge als Knöpfe. Datenqualität und Fristen verlinken auf den passenden Reiter des Mitglieds.
- `/members`: Filter und Spalte „Modell“.
- Einstellungen Mitglieder: neuer Reiter „Prüfungen“ mit „Jahreswechsel prüfen ab“ (TT.MM.); in „Satzung & Beitragsordnung“ die Spalte „Wechsel“ (bis Alter, danach) je Modell.
- Texte im Scope `members` (`membership`, `join`, `checks`, `checkSettings`); `membership-limit-exceeded` und `membership-overlap` global.

## Mitgliederverwaltung – Satzung & Regeln (V-46)

Ersetzt die Reiter von „Einstellungen Mitglieder“; die Reiter-Beschreibungen der Scheiben unten gelten für die übrigen Einstellungen, die vorerst unter „Weitere Einstellungen“ stehen.

- Menüpunkt „Satzung & Regeln“ (`/members/settings`, `member.settings-read`), ohne Reiter. Regeln: [members.md](members.md) › Satzung & Regeln.
- Kopf: Feld „Stand am“ (Standard heute) und Knopf „Regel hinzufügen“ mit Menü nach Gruppen (Mitgliedschaft & Beiträge, Stimmrecht, Verband & Links, Ehrungen).
- Liste je Gruppe als Karte, darin Abschnitte je Art. Eine Zeile je Regel: Name, Kurzbeschreibung, „immer“/„seit …“/„ab …“ und „bis …“; gibt es eine spätere Fassung, steht sie gelb darunter („ab 01.01.2027: 72 € im Jahr“). Regeln, die am Stichtag noch nicht gelten, tragen „Geplant“.
- Klick öffnet den Dialog der Regel: Fassungen als Zeitleiste (wählbar), bei der geltenden Fassung „Ab Datum ändern“ oder „Korrigieren“, Felder „Gültig ab“ (mit „Gilt schon immer“) und „Gültig bis“ (leer = offen). Beendet eine neue Fassung die alte, steht der Hinweis „Die bisherige Fassung endet am …“ im Dialog. „Ab heute beenden“ und „Fassung löschen“ (nur noch nicht gültige) unten.

## Mitgliederverwaltung – Qualifikationen, Ämter & Ehrungen (Scheibe 4)

**Mockups:** `MitgliedQualifikationen`, `Qualifikationstypen`, `Ehrungsregeln`, `Ehrungen`, `SettingsTabs`, `Sidebar`. Regeln: [members.md](members.md#qualifikationen-ämter--ehrungen-scheibe-4-v-15-bis-v-20).

- Kein eigener Menüpunkt „Ehrungen“: erreichbar über die Kachel Ehrungen unter Aufgaben (`member.write`).
- `/members/:memberId?tab=honors`: Reiter „Qualifikationen, Ehrungen & Ämter“ mit Karten Qualifikationen (Tabelle mit Status, Eintragen/Bearbeiten im Dialog mit Vorschlag „gültig bis“, Entfernen mit Rückfrage), Führungszeugnis (nur mit `member.criminal-record`, Einsicht im Dialog, Wiedervorlage + 5 Jahre vorgeschlagen), Ehrungen (vergeben, voraussichtlich, Vorschläge; „Ehrung eintragen“ mit Regel oder freiem Namen) und Ämter (Hinzufügen mit Namensvorschlägen, Amtszeit beenden, Löschen mit Rückfrage für falsch Eingetragenes).
- `/members/tasks/honors?tab=&year=` (Unterseite von Aufgaben, kein eigener Menüpunkt): Reiter „Fällig <Jahr>“, „Vorschläge“, „Vergeben“, Jahr wählbar. Fällig: Auswahl und „Ausgewählte als vergeben eintragen“ (Datum, Anlass), Grundlage als Text der Bedingungen, Stand der Einwilligung. Vorschläge: nur die erfüllten Bedingungen, „Zustimmen“, „Nicht jetzt“, „Zur JHV vormerken“ im Dialog mit Begründung (Pflicht je Regel). Exporte (XLSX, PDF, PDF für den Verband) nur mit `member.reports`, als Links mit `download`.
- `/members`: Filter „Hinweis“ und Badges für ablaufende bzw. abgelaufene Qualifikationen.
- Aufgaben › Fristen & Nachweise: auch Qualifikationen und Wiedervorlagen Führungszeugnis, Sprung auf den Reiter `honors`.
- Einstellungen Mitglieder: Reiter „Ehrungen & Qualifikationen“ mit Umschalter `?section=` für Qualifikationstypen (gruppiert nach Kategorie, Dialog, Vorlage übernehmen, Ausblenden) und Ehrungsregeln (Fassungen wie bei der Satzung, Regel-Dialog mit Art, Bedingungen „alle/eine“, Vergeber, Begründung, Einwilligung und Vorschau je Jahr).
- Texte im Scope `members` (`qualifications`, `criminalRecord`, `offices`, `honors`, `qualificationTypes`, `honorRules`); Bedingungen als Text über `vm-honor-conditions`.

## Mitgliederverwaltung – Datenschutz & Zugang (Scheibe 5)

Regeln: [members.md](members.md#datenschutz--zugang-scheibe-5-v-21-bis-v-30-v-50).

- Seitenleiste: „Anträge“ (`member.write` oder `member.applications`), „Archiv“ (`member.read`), „Protokoll“ (nur Admin, `NavAccess { admin: true }`, Route mit `adminGuard`).
- `/members/:memberId?tab=privacy`: Reiter „Einwilligungen & Zugang“ mit Karten Einwilligungen (Erfassen im Dialog, unter 16 mit erziehungsberechtigter Person, Verlauf), Zugang (Erlaubnis erfassen, Konto anlegen – direkt beim Identity-Server oder als Übergabe mit Kopierfeldern –, vorhandenes Konto verknüpfen, sperren, lösen), Änderungsanträge (Übernehmen, Ablehnen mit Grund) und Datenauskunft (PDF, JSON als Links mit `download`). `?tab=audit`: Protokoll des Mitglieds, nur für Admins.
- `/members/requests?tab=done`: offene und erledigte Anträge, Art-Filter, Antrag im Dialog.
- `/members/archive`: ausgetretene Mitglieder mit Datum der Reduzierung, Filter „in den nächsten 90 Tagen“, „Jetzt reduzieren“ mit Rückfrage (`member.delete`).
- `/members/audit`: `vm-audit-log` mit Filtern, „Mehr laden“ und Export.
- `/me/profile?tab=member-data`: „Meine Mitgliedsdaten“ mit Daten, Einwilligungen als Schalter (ab 16, ohne `account-access`), Änderung beantragen (nur geänderte Felder werden gesendet), Anträge zurückziehen, Datenauskunft. Die IBAN für Erstattungen speichert automatisch (`vm-my-iban`, BU-20).
- Einstellungen Mitglieder: Reiter „Datenschutz“ mit Einwilligungsarten (Dialog, neuer Text ab Datum) und Aufbewahrung.
- System › Einstellungen › Rechtliches: Hosting mit drei Optionen; Angaben zum Hoster freiwillig.
- Texte im Scope `members` (`consents`, `account`, `changes`, `dataExport`, `requests`, `archive`, `audit`, `consentTypes`, `retention`) und `me` (`memberData`, `profile.tabs`).

## Mitgliederverwaltung – Formulare & QR-Code (Scheibe 6)

Regeln: [members.md](members.md#formulare--qr-code-scheibe-6-v-47-v-48). Mockups: `Formulare`, `Schnellerfassung`, `EinwilligungCode`, `PdfEinwilligung`, `PdfDatenschutzhinweise`, `PdfAufnahmeantrag`.

- Kein eigener Menüpunkt „Formulare“: erreichbar über die Kachel Formulare unter Aufgaben (`member.write`).
- `/members/tasks/forms?code=` (Unterseite von Aufgaben, kein eigener Menüpunkt): Formular zurücknehmen (Code eingeben oder – wo der Browser `BarcodeDetector` kann – mit der Kamera scannen), ausgegebene Serien mit Rücklauf, Leerformulare, letzte Eingänge. Formulare erzeugt man in der Mitgliederliste (Auswahl, „Formulare drucken“, Dialog fragt bei offenen Formularen: überspringen oder neu ausstellen). Die Schnellerfassung ist ein Dialog mit Ja/Nein/leer je Art, „Speichern & nächstes“ öffnet wieder den Scanner.
- `/einwilligung` und `/einwilligung/:code`: öffentlich, ohne Shell (wie Impressum), Scope `consent`, für Telefone gebaut. Geburtsdatum → Schalter je Art → Absenden; angemeldet als das Mitglied direkt; mit Recht Weiterleitung zur Schnellerfassung.
- Mitglied › Einwilligungen: „Formular drucken“ erzeugt eine Serie für das Mitglied und bietet das PDF an.

## Mitgliederverwaltung – Online-Aufnahme & Anträge (Scheibe 7)

Regeln: [members.md](members.md#online-aufnahme--anträge-scheibe-7-v-31-bis-v-34-v-57). Mockups: `EinstellungenAufnahme`, `AufnahmeOeffentlich`, `Aufnahmeantraege`.

- Einstellungen Mitglieder: Reiter „Aufnahmeantrag“ mit Ein/Aus (nur mit E-Mail-Versand), Feldern, Modellen, Einwilligungen, Start-Status und Frist.
- `/aufnahme`: öffentlich, ohne Shell, Scope `join`; nur die eingestellten Felder, unter 18 der Block „Erziehungsberechtigte Person“, Modelle als Auswahl, Einwilligungen, Bestätigung der Satzung, verstecktes Honeypot-Feld. `/aufnahme/bestaetigen/:token` bestätigt beim Öffnen.
- `/members/requests`: Aufnahmeanträge in derselben Liste (Modell, Alter, Status); Dialog mit Angaben, Erziehungsberechtigten, Einwilligungen, Vorschau „wird angelegt als …“, Start-Status, eigene Ensembles, Annehmen, Ablehnen mit Grund, Bestätigung erneut senden.

## Mitgliederverwaltung – Import (Scheibe 8)

Regeln: [members.md](members.md#import-scheibe-8-v-51-bis-v-55).

- Import mit `member.create` (neue Mitglieder) oder `member.write` (Aktualisieren); die Seite bietet nur die erlaubten Arten an.
- `/members/import?run=`: ohne eigenen Menüpunkt; wie bei den Stücken erreichbar über „Importieren“ neben „Mitglied anlegen“ in der Mitgliederliste, Brotkrumen zurück zur Liste. Schritte Datei → Zuordnen → Prüfen → Fertig. Datei-Schritt mit Umschalter für den Modus und Dateiauswahl; keine Vorlage, Spalten werden über ihre Namen oder von Hand zugeordnet. Zuordnen als Tabelle Spalte → Feld und je Wertefeld eine Karte Wert → Schlüssel; „Zuordnung merken“. Prüfen mit Filtern, Familien als Schalter, Zeilen korrigieren (Dialog), überspringen, trotzdem anlegen; „Übernehmen“ erst ohne Fehler. Fertig mit Zahlen, Rücknahmefrist und Serien-PDF.
- Darunter „Bisherige Importe“ mit Fortsetzen und Zurücknehmen.
- Einstellungen › Datenschutz: Frist für die Rücknahme.

## Mitgliederverwaltung – Berichte & Verteiler (Scheibe 9)

Regeln: [members.md](members.md#berichte--kommunikation-scheibe-9-v-35-bis-v-45).

- Seitenleiste: „Berichte“ und „Verteiler & E-Mail“ mit `member.reports`.
- `/members/reports/:report?year=&date=`: links die Berichte nach Jahreshauptversammlung, Verband (mit Link auf die Ehrungsliste) und Verwaltung, rechts Jahr bzw. Stichtag, XLSX und PDF. Mitgliederentwicklung mit Kennzahlen und Balken, Altersstruktur mit Balken und Tabelle, übrige als Tabellen. Hinweis „Unvollständig“ bei `complete: false`.
- `/members/mailing`: Karte „Empfänger“ mit gespeicherter Liste, Filtern, „notwendig“, „Empfänger ermitteln“ (Anzahl, Ausgenommene mit Grund, Adressen kopieren, XLSX, als Liste speichern). Karte „Nachricht“ mit Vorlage, Betreff, Text, Platzhaltern, Testmail und „An N senden“ mit Bestätigung. Darunter der Verlauf.
- `/abbestellen/:token` (öffentlich, Scope `unsubscribe`): erklärt die Folge, erst der Knopf meldet ab.
- Einstellungen › Satzung › Verband: Altersgruppen der Verbandsstatistik als Obergrenzen.

## Buchhaltung

Regeln: [accounting.md](accounting.md). Bereich `features/accounting`, Scope `accounting`.

- Seitenleiste „Buchhaltung“ mit Zählern für Entwürfe, Belege ohne Buchung und offene Erstattungen (`AccountingCountStore`).
- Übersicht: Konten mit Stand, offene Punkte, Jahreszahlen mit Freigrenze, letzte Buchungen (BU-1, BU-3).
- Buchungen: Journal mit Suche, Zeitraum, Konto und Sortierung. Entwürfe tragen statt der Nummer das Kennzeichen „Entwurf“.
- Buchung: Der Entwurf speichert automatisch. „Festschreiben“ nennt zuerst, was fehlt, speichert offene Eingaben und fragt nach (BU-4, BU-9). Das Formular gibt Änderungen als Funktion auf den aktuellen Entwurf weiter, damit schnell aufeinanderfolgende Eingaben sich nicht überschreiben.
- Belege: Karten mit Vorschau; aus einem Beleg entsteht ein Entwurf oder eine Verknüpfung (BU-8).
- Erstattungen (`features/accounting/claims`): Mein Bereich und Buchhaltung teilen Liste und Detailseite; die Routen unter `/me` laden dafür den Scope `accounting` mit. „Beleg fotografieren“ erscheint nur auf Geräten mit Touch-Bedienung. Die Eingabe bleibt bis „Einreichen“ im Browser; beim Verlassen fragt die Seite nach (BU-13 bis BU-16). Eine Ausgabe ohne Beleg trägt in Eingabe und Detailseite „Ohne Beleg“ mit der Begründung; der Annehmen-Dialog nennt beides an der Kategorie (BU-21). Fehlt nach einem Storno die IBAN, steht an ihrer Stelle ein Hinweis; die Löschfrist steht in den Einstellungen bei der Kilometerpauschale (BU-17).
- Einstellungen: Die Karte „Steuern“ enthält im Abschnitt „Erstattungen“ Kilometerpauschale und Schalter „E-Mails zu Erstattungen“ (BU-19).
- Zuwendungsbestätigung: Karte auf der Detailseite einer gespendeten Erstattung (`vm-claim-certificates`) mit Dialog für die Anschrift. Fehlen Vereinsangaben, nennt der Dialog sie und führt zu den Einstellungen. Die Karte „Gemeinnützigkeit“ in den Einstellungen speichert automatisch, auch unvollständig (BU-18).
- Konten: Verlauf als Stufenlinie mit Tabelle (BU-1).
- Abschluss: Monatskacheln, Prüfpunkte des nächsten Monats, Jahresabschluss, Prüfkette (BU-5, BU-10).
- Kassenprüfung: Bestände, Rückfragen, Abschluss, ZIP (BU-12).
- Das Jahr steht als `?year=` in der Adresse (`vm-year-select`).

## Neue Abhängigkeiten (Freigabe nötig)

| Paket | Zweck |
| --- | --- |
| `tailwindcss` v4, `@tailwindcss/postcss` | Pflicht laut Anforderungen (Zard) |
| Zard UI 1.12 (`zard-cli`, Komponenten als Quellcode in `libs/ui/src/lib/zard`) samt `class-variance-authority`, `clsx`, `tailwind-merge`, `@angular/cdk`, `ngx-sonner`, `@ng-icons/core` und `@ng-icons/lucide` | UI-Bibliothek. Das ältere npm-Paket `@ngzard/ui` nutzt `lucide-angular`, das Angular 22 nicht unterstützt. |
| `pdfjs-dist` | PDF-Vorschau (Anforderung) |
| `@jsverse/transloco` | i18n zur Laufzeit mit JSON-Dateien (siehe Frage 1) |
| `@fontsource-variable/inter` | Schrift lokal statt über das Google-CDN (Datenschutz) |
| `axe-core` (dev) | Barrierefreiheits-Tests |

## Entscheidungen

- **i18n:** Transloco, vorerst nur `de-DE`. Gemeinsame Texte liegen in `global.json`, die Bereiche in `/translate/de-DE/<scope>.scope.json`.
- **Routen:** Englisch, als `APP_ROUTES` in `@vm-web/shared`, damit Client und API dieselben Pfade nutzen.
- **Druckservice:** Den Vertrag lege ich in Stufe 6 in `libs/shared` fest; der Druckservice selbst ist ein eigener Auftrag danach.
- **Änderungsprotokoll (S-6):** vorerst weggelassen.
- **Reihenfolge:** wie oben. Getestet wird ohnehin am Ende im Zusammenspiel.
- **Ensemble-Umschalter (R-1):** gibt es nicht. Die Listen in Mein Bereich umfassen immer alle eigenen Ensembles, wie in der API.
- **Mein Bereich (Stufe 2), Lücken zur API:** Die Mockups zeigen einiges, das die API nicht liefert. Weggelassen sind:
  - Ersatz- und Fehlt-Zähler in der Mappenliste; die Mappe selbst zeigt „fehlt“ über `missingCount`.
  - Suche in Mappen- und Eventlisten sowie Zähler an den Tabs „Kommende/Archiv“.
  - Mappen mit Nummer, eigene Felder und Hörprobe auf der Stückseite; Tags-Spalte in der Tag-Liste.
  - Hinweis „Mehr als 5 Seiten druckt der Druckservice“ (feste Seitengrenze `BROWSER_PRINT_PAGE_LIMIT`), kommt mit Stufe 6.
  - Abschnitt „Druckservice auf diesem Computer“ im Profil, kommt mit Stufe 6.
- **Hochladen und Drucken vor Stufe 4/6:** Die Buttons sind schon da und rufen `UploadLauncher` bzw. `PrintLauncher` auf; bis die Dialoge gebaut sind, erklärt ein Toast, wann die Funktion kommt.
- **Pluralformen:** eigene Pipe `tPlural` (`<key>.one` / `<key>.other`) statt eines Transloco-Plugins.
- **Notenverwaltung (Stufe 3a), Lücken zur API:** weggelassen sind
  - Filter nach Vollständigkeit (die API kann danach nur sortieren) und nach Mappe;
  - „Fehlliste exportieren“ auf der Stückseite;
  - „Besetzungs-Vorlage übernehmen“ auf der Stimmen-Seite (gehört zu den Ensembles, Stufe 5);
  - Spalte „Mitglieder“ bei den Stimmen; stattdessen Anzahl Notenblätter und Besetzungen aus `voice-list`.
- **Sortieren ohne Drag & Drop:** Instrumente, Stimmen und Ersatzstimmen werden mit „nach oben/unten“ sortiert (F-16, N-9); Drag & Drop kommt mit der Setlist in 3b.
- **Hochladen und Prüfung (Stufe 4):**
  - Der Upload-Dialog sitzt in der Seitenhülle und wird überall über `UploadLauncher.open({ scoreId, scoreTitle, voiceId })` geöffnet. Uploads ohne Stück oder Stimme sind erlaubt; die Zuordnung erfolgt dann in der Prüfung (die API lässt beides offen).
  - Zuschneiden erfolgt über Ränder in Prozent mit Vorschau als abgedunkelter Bereich; Ziehen eines Rahmens mit der Maus ist nicht gebaut.
  - Seiten lassen sich beim Annehmen weglassen („Seite übernehmen“), z. B. leere Rückseiten.
  - Die Pfeiltasten wechseln zwischen Uploads (N-13); Seiten blättert man mit den Buttons der Werkzeugleiste.
- **Toasts** sitzen in der Seitenhülle, nicht in der Root-Komponente; dadurch bleiben ngx-sonner und tailwind-merge aus dem Start-Bundle (589 statt 691 kB).
- **Systemverwaltung (Stufe 5):**
  - Tab „Druck“ (Druckregeln je Ensemble) kam später dazu, siehe „Druckregeln“.
  - Mitglieder kommen über die Benutzer-Seite ins Ensemble; der Tab „Mitglieder“ im Ensemble zeigt sie nur an.
  - Die Besetzung wird mit Checkboxen je Instrument gewählt; ihre Reihenfolge folgt der Reihenfolge der Instrumente und Stimmen.
  - Rechte-Matrix: „Anlegen“, „Bearbeiten“ und „Löschen“ setzen „Sehen“ im selben Bereich mit; wer „Sehen“ abwählt, nimmt dem Bereich alle Rechte.
  - Den Tab „Eigene Felder“ sehen auch Notenwart:innen (`score.edit`), alle mit `config.edit` und alle mit `member.settings`. Er hat die Abschnitte „Stücke“ und „Mitglieder“; jede Person sieht nur die Abschnitte, deren Endpunkte die API ihr freigibt.
  - Die Bezeichnungen der Feldtypen liegen jetzt global unter `terms.fieldTypes` (gebraucht von Notenverwaltung und Konfiguration).
- **Dialoge statt Inline-Formularen (nach Stufe 5):** Anlegen, Hinzufügen, Umbenennen und Bearbeiten ohne eigene Seite laufen immer in einem Dialog, damit die Seite nicht springt.
  - Bausteine: `vm-form-dialog` (Rahmen mit Titel, Formular und Fußzeile), `vm-name-dialog` (ein Namensfeld), `vm-create-in-ensemble-dialog` (Mappe/Event), `vm-field-dialog` (eigenes Feld, aus Stückformular und Konfiguration) und die Stückauswahl in `vm-form-dialog` ohne Absende-Button.
  - Am Handy (unter `md`) sind alle Dialoge Vollbild, die Fußzeile sitzt unten; ab `md` ein zentriertes Fenster (Breite über `zWidth`). Bestätigungsdialoge (Löschen, Zurücksetzen) bleiben kleine Fenster.
  - Fehler der API erscheinen als Toast, der Dialog bleibt dabei offen.
  - Ein Test verhindert neue Inline-Formulare hinter `@if (creating()/renaming()/adding()/editing())`.
  - Die Feld-Texte liegen global unter `fields.*`.
- **Rückmeldungen nach den Dialogen:**
  - Ensemble-Auswahlen zeigen den Baum: Die Auswahl-Endpunkte liefern Baum-Reihenfolge mit `depth` (`ensembleOptionSchema`, `docs/api.md` › Ensemble-Auswahl); `treeLabel` rückt die Optionen ein. Ausnahme: die Ensemble-Filter in „Mappen/Events verwalten“ kommen aus der Sitzung (nur direkte Mitgliedschaften) und bleiben flach.
  - Dialoge haben drei getrennte, gepolsterte Bereiche (Kopf mit Linie, Inhalt, Fußzeile mit Linie).
  - Ein/Aus-Einstellungen in Dialogen sind Schalter-Zeilen (`vm-toggle-field`) statt Checkboxen: „In Mein Bereich anzeigen“, „Besetzung aus Vorlage“, „Pflichtfeld“.
  - Stück › Mappen & Nummern: Nummer als erste Spalte. Stück › Stimmen: „Hochladen“ als Outline-Button.
  - Stimme anlegen: ein Feld für den vollen Namen; das Instrument ergibt sich daraus (`instrumentFromVoiceName`, längstes vorhandenes Instrument im Namen, sonst Name ohne Nummer/Stimmung) und lässt sich über Chips oder einen neuen Namen ändern. Die Datalist-Vorschläge entfallen.
- **Abstände:** Jede geroutete Seite ist ein senkrechter Stapel mit 24 px (Handy) bzw. 32 px (ab `md`) zwischen ihren Abschnitten (`styles.css`, `#main > router-outlet + *`); vorher war das Seitenelement `display: block` und der Abstand von `<main>` griff nicht. Dialog-Elemente sind `display: contents`, eine leere Listen-Statuszeile ist ausgeblendet, damit sie keine Lücke erzeugen. Listenzeilen und Tabellenzellen haben `px-4 py-3`, Hinweisboxen `p-4`, Einleitungen `mt-2`; die Stücktabelle bleibt seitlich enger (`px-3`).
- **Navigation:** „Meine Uploads“ und „Profil“ stehen in der Seitenleiste unter Mein Bereich (Uploads war vorher nirgends verlinkt). Detailseiten halten ihren Listeneintrag aktiv (`isActive` in `nav.ts`); Stücke aus Mein Bereich markieren „Start“. Breadcrumbs zeigen Bereich / Liste / Name (z. B. „Noten / Mappen verwalten / Frühjahrskonzert 2027“); den Namen setzt die Detailseite über `usePageName`, er ist auch Fenstertitel und Kopfzeile auf Tablet und Handy.
- **Drucken (Stufe 6):**
  - Vertrag mit dem Druckservice in `libs/shared/src/lib/print-service` und `docs/print-service.md`: `http://127.0.0.1:17631/v1`, `GET /status`, `GET/POST /jobs`, `POST /jobs/{id}/cancel|retry`, Origin-Prüfung gegen die VM-Web-Adresse aus der Konfiguration des Druckservice (`VMWEB_PRINT_ORIGIN`), CORS inkl. Private Network Access. Der Druckservice selbst wird danach gebaut.
  - Der Druckdialog sitzt in der Seitenhülle (`PrintLauncher.open({ scope, id, title, voiceIds })`) und ist erreichbar aus Mein Bereich (Mappe, Event, Stück) und der Notenverwaltung (Stück, Mappe bearbeiten, Event bearbeiten). Wahl: Umfang (ganz oder Auswahl), Stimmen, beidseitig, Ersatzstimmen; „So wird gedruckt“ zeigt Seiten → Blätter je Stück und fehlende Stimmen.
  - Weg: läuft der Druckservice, immer er mit Druckerwahl, daneben „Im Browser drucken“ für diesen einen Auftrag; sonst bis zur Seitengrenze (5 Seiten) Browser (verstecktes iframe + `print()`), darüber ohne Druckservice Warnung, Link zur Anleitung und „Im Browser drucken“ (D-3). Auf Handy und Tablet „PDF öffnen“ bzw. „Teilen“.
  - Druckverlauf `/print`: Status des Druckservice, Aufträge mit Wartend/Druckt/Fertig/Fehler/Abgebrochen, Abbrechen und „Erneut senden“, Abfrage alle 2 s bei sichtbarer Seite, Statuswechsel als Toast; ohne Druckservice die Installationsanleitung mit der VM-Web-Adresse zum Kopieren.
- **Nach Stufe 6:**
  - Mehrfachauswahl in den Listen von Mein Bereich (Mappe, Event, Tag) mit „Als ZIP“ und „Drucken“ (M-6, M-7) und in der Stückliste der Notenverwaltung mit „Drucken“ und – mit `folder.edit` – „Zu Mappe hinzufügen“ (Dialog: Mappen wählen, je Mappe optionale Startnummer und Nummer je Stück, vorbelegt mit der Vorschau aus `numbering`; N-5); die Aktionen stehen in einer schwebenden Leiste (`vm-selection-bar`), damit sich die Liste nicht verschiebt.
  - Sitzungen liegen in MySQL (`cache_entries`), API-Neustarts melden nicht mehr ab.
  - Druckservice für Linux/CUPS in `apps/print-service` (README mit Einrichtung).
  - **Druckregeln (S-2, D-6):** Tab „Druck“ im Ensemble-Detail mit Regeln „ab X Seiten → einseitig/beidseitig“, Vererbung von übergeordneten Ensembles, sonst Standard (1 Seite einseitig, ab 2 beidseitig). Der Druckdialog fragt „beidseitig“ nicht mehr ab, sondern zeigt die angewandten Regeln und je Stück Druckart und Blätter; Mappen und Events drucken nach den Regeln ihres Ensembles, einzelne Stücke nach denen des Hauptensembles.
