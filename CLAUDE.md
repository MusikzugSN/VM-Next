# Regeln für KI-Agenten (Claude Code und andere)

Diese Datei gilt für alle Agenten, die in diesem Repo arbeiten; `AGENTS.md` verweist hierher. Die fachlichen Festlegungen stehen in `docs/` (Frontend: `docs/frontend-plan.md`, Bedienung und Texte: `docs/ux-konzept.md`, API: `docs/api.md`). Bei Widerspruch gilt `docs/`; dann diese Datei mit anpassen.

## Frontend (`apps/web`)

### Templates: jede Komponente hat eine eigene `.html`

- Jede Komponente bekommt ihr Template als eigene Datei neben der `.ts`: `print-dialog.ts` → `print-dialog.html`, eingebunden mit `templateUrl: './print-dialog.html'`.
- **Kein Inline-Template** (`template: \`…\``), auch nicht für kleine Komponenten oder Dialoge.
- Styles über Tailwind-Klassen im Template; `styleUrl`/`styles` nur, wenn Tailwind es nicht abdeckt.
- Stehen mehrere Komponenten in einer `.ts`, heißt die `.html` nach dem Selektor ohne `vm-` (z. B. `error-pages.ts` → `forbidden-page.html`, `not-found-page.html`).

### Übersetzungen: `global.json` nur für das, was überall gebraucht wird

Transloco, vorerst nur `de-DE`, Dateien unter `apps/web/public/translate/de-DE/` (Loader: `apps/web/src/app/core/i18n/i18n.ts`).

- **`global.json`** (beim Start geladen) enthält nur:
  - Seitenhülle und Navigation (`shell.*`, `nav.*`),
  - allgemeine Aktionen und Wörter (`common.*`: Speichern, Abbrechen, Schließen, Erneut versuchen …),
  - Fehlercodes der API (`errors.<code>`), Validierung, Statuswörter, Glossarbegriffe,
  - Texte von Komponenten, die in der App-Shell sitzen und **sofort** da sein müssen (z. B. Druckdialog, Update-Dialog des Druckservice).
- **Alles andere gehört in den Scope seines Bereichs:** `<scope>.scope.json` (`auth`, `me`, `library`, `system`, `print`, `legal`, `members`, `accounting`). Der Scope wird mit der Lazy Route geladen (`providers: [provideTranslocoScope('<scope>')]`), die Schlüssel haben den Scope als Präfix: `'me.start.title'`.
- Neuer Bereich → neue `<scope>.scope.json` plus `provideTranslocoScope` in seiner Route. Seiten, die nur in einem Bereich vorkommen (z. B. der Druckverlauf), kommen nicht in `global.json`.
- Ein Scope darf wie ein globaler Namespace heißen (`print`, `legal`): Transloco führt beide zusammen. Beispiel: Der Druckdialog sitzt in der Shell und nutzt global `print.*` und `print.serviceGuide.*`; der Druckverlauf nutzt `print.history.*` aus `print.scope.json`.
- Seitentitel und Breadcrumbs (`pages.*`, `nav.*`) bleiben global, weil die Shell sie rendert, bevor der Scope geladen ist.
- Specs, die eine Komponente mit Scope-Texten rendern, laden den Scope mit: `langs: { 'de-DE': global, 'print/de-DE': print }`.
- Vor dem Anlegen eines Schlüssels prüfen, ob es ihn schon gibt (`common.*`!), statt Texte zu doppeln.
- Keine sichtbaren Texte fest im Template oder Code; immer über einen Schlüssel.
- Texte auf Deutsch, Anrede „du“, kurz und ohne Fachjargon; Begriffe nach dem Glossar in `docs/ux-konzept.md`.
- `apps/web/src/app/core/i18n/i18n.spec.ts` prüft, dass jeder verwendete Schlüssel existiert. Nach Änderungen ausführen: `pnpm nx test web`.

### Aktionen: gleicher Name, gleiches Icon

Maßgeblich ist der Aktionskatalog in `docs/ux-konzept.md` (Abschnitt 3). Komponenten folgen Material Design 3.

- Eine Aktion hat überall denselben Namen und dasselbe Icon (oder überall keins); ein Icon steht für genau eine Aktion.
- **Löschen** (`trash-2`, mit Rückfrage) vernichtet Daten, **Entfernen** (`x`, ohne Rückfrage, „Rückgängig“) löst nur eine Zuordnung. **Anlegen** (`plus`) erzeugt ein eigenständiges Objekt, **Hinzufügen** (`list-plus`) einen Eintrag am aktuellen Objekt.
- Neue Aktion → erst in den Katalog, dann in den Code. Kein zusammengesetztes Icon (`folder-plus`, `calendar-cog`).
- Der Katalog steht als Code in `apps/web/src/app/shared/ui/action-icons.ts`; Aktionsnamen kommen aus `common.actions.*`. `action-icons.spec.ts` prüft Icons und Namen in allen Templates.
- Downloads heißen „Herunterladen“ (`download`); mehrere Formate über `vm-download-menu`.
- Höchstens ein Filled Button je Ansicht; `danger` nur als Bestätigung im Dialog. Bestätigt wird nur Unumkehrbares; Buttons heißen wie die Aktion, nie „Ja“ oder „OK“.

### Meldungen: ganze Sätze, ohne Füllwörter, immer mit Weg weiter

Maßgeblich ist `docs/ux-konzept.md` (Abschnitt 4).

- Jede Information, Warnung und jeder Fehler ist **ein ganzer Satz** (Subjekt, Verb, Punkt) – auch Feldfehler, Snackbars, Leerzustände und Hilfetexte. Titel, Buttons und Statuswörter sind keine Meldungen.
- **Ohne Füllwörter:** kein „bitte“, „leider“, „einfach“, „eigentlich“, „gerade“, „erfolgreich“; Handlungen im Imperativ („Melde dich erneut an.“).
- **Ist der Fehler klar, wird nichts erklärt** („Dieses Feld ist ein Pflichtfeld.“, „Dieser Name ist schon vergeben.“). **Ist er nicht klar, folgt im zweiten Satz, was zu tun ist** („Der Druckservice ist zu alt für diese VM-Web-Version. Aktualisiere den Druckservice.“).
- **Jede blockierende Meldung hat eine Aktion**, mit der es weitergeht: „Erneut versuchen“, ein Link zurück, „Stück ohne Mappe öffnen“.
- Fehler eines Felds stehen am Feld (`vm-field-error` mit `aria-describedby`), nicht nur als Toast.
- Kann eine Seite ihr Element nicht laden, zeigt sie nur `vm-page-problem` mit `notFoundKey="pages.notFound.titles.<element>"`, `backPath`/`backKey` (die übergeordnete Liste) und `(retry)`, ohne Suche, Tabelle oder zweite Meldung.
- Lädt nur ein Abschnitt einer Seite nicht, zeigt er `vm-section-problem` mit `[error]` und `(retry)`: Infobox ohne Überschrift, mit Hinweis und „Erneut versuchen“.

### Barrierefreiheit: WCAG 2.2 AA

Maßgeblich ist `docs/ux-konzept.md` (Abschnitt 6).

- Fokus geht nach dem Schließen eines Dialogs zum Auslöser, nach Löschen einer Zeile zur nächsten, nach „Mehr laden“ zum ersten neuen Element, nach Speichern mit Fehlern zum ersten fehlerhaften Feld.
- Meldungen ohne Fokuswechsel werden angesagt: Erfolg `role="status"`, Fehler `role="alert"`; Feldfehler über `aria-invalid` und `aria-describedby`.
- Pflichtfelder mit `*` und `required` (oder `aria-required="true"`); Bestehendes speichert automatisch (`autoSave`, `docs/ux-konzept.md`, „Automatisch speichern“); wo es „Speichern“ gibt, ist es nur ohne Änderung gesperrt, nie wegen ungültiger Eingaben. Ungültige Eingaben zeigt `vmFormProblems` beim Absenden am Feld (in `vm-form-dialog`: `canSubmit`; „ohne Änderung“: `changed`).
- `autocomplete`-Token nur bei eigenen Daten der Person am Bildschirm; Felder über andere Personen `autocomplete="off"`.
- Tastenkürzel aus einer Taste gelten nur im Bereich mit Fokus, nie am `document`.
- Kein `aria-label`, das den sichtbaren Text eines Buttons ersetzt; Icons neben Text `aria-hidden="true"`.
- Icon-Buttons (`vm-icon-button`) zeigen ihr `aria-label` als Tooltip (`vmTooltip`); Wissen, das man braucht, steht nie allein im Tooltip.
- Bewegung nur, wenn `prefers-reduced-motion` sie erlaubt; Bedienelemente haben auch in `forced-colors` einen Rahmen.

## API (`apps/api`)

### Vertrag: Pfade und Schemas liegen in `libs/shared`

Der Vertrag zwischen Frontend und API steht genau einmal, maschinenlesbar, in `libs/shared`. Nichts davon wird auf einer Seite von Hand wiederholt.

- **Pfade** nur in `libs/shared/src/lib/routes.ts` (`API_ROUTES`). Controller: `@Controller(API_ROUTES.<feature>.base)`, Endpunkt: `@Get(R.<name>.path)`. Frontend: `apiUrl('<feature>', '<name>', { … })`. Kein Pfad-String irgendwo sonst.
- **Nur `GET` und `POST`**, auch für Ändern und Löschen (`post('scores/:scoreId/delete')`). Kein `PUT`, `PATCH`, `DELETE`.
- **Schemas** in `libs/shared/src/lib/<feature>/*.schema.ts`, Zod. Eingaben mit `ZodValidationPipe` (`@Query(new Zod(…))`, `@Body(new Zod(…))`, `@Param(new Zod(…))`).
- **Jede Antwort mit Körper bekommt `@ResponseSchema(…)`.** Der `ZodResponseInterceptor` parst sie und antwortet bei Abweichung 500 – eine Antwort ohne Schema ist unbemerkt frei erfunden. Ausnahme: `StreamableFile` (`binary: true` in `API_ROUTES`).
- Kein `.subscribe()` unter `apps/web/src/app/features/`: `ActionRunner`, `httpResource`, `toSignal` oder `firstValueFrom` verwenden (Lint-Fehler).
- Frontend ruft ausschließlich über `ApiClient` (`apps/web/src/app/core/api/api-client.ts`) mit dem Schema aus `@vm-web/shared`, nie `HttpClient` direkt.
- Grenzwerte (Längen, Mengen) stehen im Schema; Formulare lesen sie von dort, statt sie zu kopieren.
- Endpunkte ohne Antwortkörper werden im Vertrag markiert: `binary: true` (Datei), `redirect: true` (302) – oder sie antworten mit `@HttpCode(204)`. Alles andere braucht ein `@ResponseSchema`.

### Fehler: `ProblemException` mit bekanntem Code

- Fachliche Fehler immer als `ProblemException` (`apps/api/src/common/problem-details/problem.exception.ts`), nie `HttpException` oder `throw new Error`.
- Der `code` muss in `problemCodeSchema` stehen (`libs/shared/src/lib/common/problem-details.schema.ts`). Neuer Fall → Code dort ergänzen **und** `errors.<code>` in `global.json`.
- `detail` ist Englisch, für Logs und Entwickler. **Die API schickt nie einen UI-Text.** Der Text entsteht im Frontend aus `errors.<code>`.
- Für Formularfehler `ProblemException.validation([...])` mit JSON-Pointern (`/body/name`); das Frontend verteilt sie über `ApiProblem.fieldErrors()`.

### Rechte: `@RequirePermission` an jedem Handler

- **Jeder Handler trägt genau einen von fünf Dekoratoren**, am Handler oder an seiner Klasse:
  - `@Public()` – ohne Sitzung erreichbar (nur Anmeldeablauf, Logo, Impressum/Datenschutz),
  - `@RequirePermission(...)` – ein Recht aus dem Rechtemodell,
  - `@RequireAdmin()` – nur das Admin-Kennzeichen (R-6),
  - `@RequireMember()` – jede angemeldete Person eines Ensembles darf aufrufen, **der Service schränkt das Ergebnis auf ihren Zugriff ein** (Mein Bereich R-2, Downloads, Drucken, Auswahllisten wie `folder-list`),
  - `@RequirePrintToken()` – ohne Sitzung, das Token eines Druckauftrags im Pfad berechtigt (nur die Stücke eines Druckauftrags, die der Druckservice lädt; im Vertrag mit `printToken: true` markiert).
- **Ohne Dekorator ist der Endpunkt für jede angemeldete Person offen** – der `PermissionGuard` lässt ihn durch. `@RequireMember()` hat zur Laufzeit dieselbe Wirkung; es steht da, damit ein *vergessener* Dekorator von einem *gewollten* unterscheidbar ist. `apps/api/src/app/api-contract.spec.ts` erzwingt das.
- Rechte und ihr Geltungsbereich stehen in `libs/shared/src/lib/common/permissions.schema.ts` (`PERMISSION_AREAS`, `SINGLE_PERMISSIONS`). Neues Recht nur dort ergänzen und in `PERMISSION_MODULES` einer Zeile der Rechte-Matrix zuordnen.
- Rechte mit Bereich `ensemble` brauchen `ensembleFrom` (`'param:folderId'` oder `{ from, resolver }`); der Resolver steht in `apps/api/src/access/ensemble-resolvers.ts`.
- Wer ein Element gar nicht sehen darf, bekommt **404, nicht 403**. Das macht der Guard; Services sollen es nicht umgehen.
- Prüfungen, die vom Inhalt abhängen (Mappenrechte beim Import), gehören zusätzlich in den Service – der Dekorator deckt nur das grobe Recht ab.

### Datenzugriff: Abfragen gehören in ein Repository

- Drizzle-Abfragen stehen in `*.repository.ts`. **Ein Service injiziert nicht `DATABASE`**, sondern das Repository seines Features; er enthält die Fachlogik, das Repository die Abfragen.
- **Liest eine Operation und schreibt abhängig vom Gelesenen, bleibt sie als *eine* Methode im Repository** – zusammen mit der Sperre oder dem Constraint, der sie absichert. Nicht in „Service prüft, Repository schreibt" aufteilen: dazwischen passt ein zweiter Request (siehe Transaktionen unten). Betrifft `voices`, `uploads/review` und `system/ensembles`.
- Ausgenommen ist Infrastruktur, die selbst die Datenbank ist oder sie einmalig füllt: `cache/sql-cache.service.ts`, `seed/seed.service.ts`, `legal/legal.store.ts`, `health.controller.ts`.
- Eine Datei enthält eine Art Klasse: `*.controller.ts`, `*.service.ts`, `*.repository.ts`, `*.module.ts`. Kein Controller und kein Service in einer `*.module.ts`.

### Datenbank und Migrationen

- Schema in `apps/api/src/db/schema/*.ts`, Drizzle, MySQL. Ids sind UUIDv7 aus `uuidv7()` (`apps/api/src/common/ids/`), nie `AUTO_INCREMENT` und nie `randomUUID`.
- Nach einer Schemaänderung `pnpm db:generate`. **Erzeugte SQL-Dateien unter `apps/api/drizzle/` nicht von Hand ändern** und nie eine bereits veröffentlichte Migration umschreiben – `.github/scripts/check-migrations.mjs` vergleicht Release-Branches gegen `master`.
- Mehrere Schreibvorgänge, die zusammengehören, laufen in einer Transaktion (`Tx`); Hilfen dafür: `replaceRows`, `nextPosition`, `assertPermutation`, `withNameTaken`, `isUniqueViolation` in `apps/api/src/db/`.
- **Eine Transaktion gibt Atomarität, keine Isolation.** Unter `REPEATABLE READ` – dem Standard von InnoDB – liest ein `SELECT` aus einem Snapshot und sperrt nichts: zwischen Prüfung und Schreiben darf ein zweiter Request einfügen und committen. Wer sich auf das Gelesene verlässt, braucht `SELECT … FOR UPDATE` (Vorbild: `db/schema/seed-lock.ts`) oder einen Fremdschlüssel, der die Datenbank entscheiden lässt – `onDelete: 'restrict'` schützt, `'set null'` nicht.
- Transaktionen enden an der Datenbank. Dateien, Mails und der Druckservice gehören nicht hinein: erst die Datei schreiben, dann die Transaktion, und im Fehlerfall die Datei wieder entfernen (Vorbild: `uploads/review.service.ts`).

## Für beide Seiten

### Keine Kommentare im Code

Der Code trägt **keine Kommentare**: keine Zeilenkommentare, kein JSDoc, keine Kommentare an Funktionen, Klassen oder in Templates und Styles. Was ein Kommentar erklären würde, gehört in einen sprechenden Namen, in eine kleinere Funktion oder nach `docs/`.

- Auch `/** … */` über einer Klasse, einem Controller oder einer exportierten Hilfe entfällt.
- Ebenso auskommentierter Code und `TODO`-Kommentare; Offenes gehört in ein Issue.
- Ausgenommen ist, was ein Werkzeug auswertet, nicht ein Mensch: `@ts-expect-error` mit Begründung, `eslint-disable-next-line`, Lizenzköpfe.

### Anforderungs-IDs

Die Anforderungen in `docs/requirements.md` tragen IDs (`R-4`, `N-19`, `D-3`, `A-1`, `M-9`, `F-2`, `S-5`). Da im Code keine Kommentare stehen, wird die Spur außerhalb gehalten: **jeder Commit und jede PR-Beschreibung nennt die IDs**, die sie umsetzt. Wo eine Regel ohne ihre ID nicht verständlich ist, wird sie in `docs/` beschrieben, nicht im Code kommentiert.

### Tests

- `*.spec.ts` sind Unit-Tests und laufen ohne Datenbank.
- `*.integration.spec.ts` brauchen MySQL über `TEST_DATABASE_URL` und legen sich ihre eigene Datenbank an. Ohne die Variable überspringen sie sich.
- Nest-Tests bauen die App mit `createTestApp()` (`apps/api/src/testing/test-app.ts`) – mit echten Guards, Filter und Interceptor, damit Rechte und Fehlercodes mitgeprüft werden. `loginAs()` liefert Cookie und CSRF-Header.
- **Jedes Feature-Modul der API hat mindestens einen Integrationstest**, der seine Endpunkte mit und ohne Recht aufruft.
- `apps/api/src/app/api-contract.spec.ts` hält `API_ROUTES` gegen die gebauten Controller: jede Route hat einen Handler, jeder Handler steht im Vertrag, jede Antwort mit Körper hat ein Schema, jeder Handler hat einen der fünf Rechte-Dekoratoren, und genau die Routen mit `printToken` tragen `@RequirePrintToken()`. Der Test braucht keine Datenbank und läuft in Millisekunden – er ersetzt kein Review, verhindert aber das Vergessen.
- Neue Logik mit Verzweigungen, Sortierung, Rechten oder Geld bekommt mindestens einen Test. Reine Verdrahtung nicht.

### Commits

Conventional Commits mit deutschem Betreff: `feat(api): …`, `fix(print-service): …`, `refactor(web): …`, `chore: …`, `ci(release): …`. Der Betreff sagt, was sich für Nutzende ändert, nicht welche Datei angefasst wurde.

## Bekannte Abweichungen

Die Regeln oben gelten ab sofort für neuen Code. Diese Stellen erfüllen sie noch nicht und werden in eigenen Folge-PRs nachgezogen; wer eine davon ohnehin anfasst, zieht sie gleich mit. Erledigte Zeile hier löschen.

- **Kommentare:** 405 von 551 Dateien enthalten Doc- oder Zeilenkommentare (~3200 Zeilen). Entfernen, Inhalt wo nötig nach `docs/`.

## Prüfen vor dem Abschluss

```bash
pnpm nx run-many -t lint typecheck test build -p <betroffene Projekte>
```
