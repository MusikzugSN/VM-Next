# VM-Web API-Katalog (MVP)

Stand: 2026-12-01 · Status: **Entwurf zur Freigabe** · Grundlage: [requirements.md](requirements.md)

Dieser Katalog beschreibt alle Endpunkte von `apps/api` für die erste Version (alles „Muss“, nicht „Später“). Die Zod-Schemas liegen in `libs/shared/src/lib/<feature>/`, die Pfade als Konstanten in `libs/shared/src/lib/routes.ts` (`API_ROUTES`, `apiUrl()`).

## Inhalt

1. [Konventionen](#1-konventionen)
2. [Rechtemodell](#2-rechtemodell)
3. [Standardfehler](#3-standardfehler)
4. [auth – Anmeldung & Sitzung](#4-auth--anmeldung--sitzung)
5. [me – Mein Bereich](#5-me--mein-bereich)
6. [uploads – Hochladen](#6-uploads--hochladen)
7. [review – Prüfung](#7-review--prüfung)
8. [scores – Stücke & eigene Felder](#8-scores--stücke--eigene-felder)
9. [voices – Stimmen & Instrumente](#9-voices--stimmen--instrumente)
10. [folders – Mappen](#10-folders--mappen)
11. [events – Events](#11-events--events)
12. [tags – Vereins-Tags](#12-tags--vereins-tags)
13. [print – Drucken](#13-print--drucken)
14. [system – Systemverwaltung](#14-system--systemverwaltung)
14a. [member-settings – Satzung & Regeln](#14a-member-settings--satzung--regeln)
14b. [members – Mitglieder](#14b-members--mitglieder)
14c. [memberships – Mitgliedschaften](#14c-memberships--mitgliedschaften)
14d. [checks – Prüfungen](#14d-checks--prüfungen)
14e. [honors – Ehrungen](#14e-honors--ehrungen)
14o. [accounting – Buchhaltung](#14o-accounting--buchhaltung)
15. [Übersicht](#15-übersicht)
16. [Offene Fragen & Annahmen](#16-offene-fragen--annahmen)

---

## 1. Konventionen

### Pfade

| Art | Muster | Beispiel |
| --- | --- | --- |
| Lesen (ein UI-Baustein) | `GET /internal/v1/{feature}/{baustein}` | `GET /internal/v1/me/upcoming-events` |
| Lesen (Baustein zu einem Element) | `GET /internal/v1/{feature}/{ressource}/{id}/{baustein}` | `GET /internal/v1/me/folders/{folderId}/scores` |
| Aktion auf Element | `POST /internal/v1/{feature}/{ressource}/{id}/{aktion}` | `POST /internal/v1/review/uploads/{uploadId}/approve` |
| Aktion ohne Element (Anlegen, Sammelaktion) | `POST /internal/v1/{feature}/{ressource}/{aktion}` | `POST /internal/v1/folders/folders/create` |

- Ein NestJS-Modul (ein Controller) pro Feature: `auth`, `me`, `uploads`, `review`, `scores`, `voices`, `folders`, `events`, `tags`, `print`, `system`.
- Die Ressource steht immer ausdrücklich im Pfad, auch wenn sie wie das Feature heißt (`/scores/scores/{scoreId}/update-details`). So kollidieren feste Segmente nie mit IDs.
- Jeder GET liefert genau einen UI-Baustein, fertig gefiltert (Rechte, Ensembles, Stimmen) und sortiert. Es gibt kein PUT, PATCH oder DELETE; Änderungen sind benannte POST-Aktionen.
- Englisch für Pfade, Felder und Codes. Der Server liefert keine UI-Texte, nur Codes (`status: "pending"`, `code: "sheet-exists"`); Ausnahmen sind von Personen eingegebene Inhalte (Namen, Ablehnungsgrund).

### Kennzeichnung

| Marke | Bedeutung |
| --- | --- |
| 📄 **Binär** | Antwort ist ein Stream (`application/pdf`, `application/zip`, `text/csv`, Bild) mit `Content-Disposition` |
| 📤 **Multipart** | Request ist `multipart/form-data` |
| 🌐 **Öffentlich** | ohne Sitzung erreichbar |
| 🎫 **Druck-Token** | ohne Sitzung, das Token eines Druckauftrags im Pfad berechtigt (`@RequirePrintToken()`) |

### Datentypen

- **IDs** sind UUIDs (v7, vom Server erzeugt). In den Beispielen unten abgekürzt (`"ens-1"`, `"score-7"`).
- **Datum** `YYYY-MM-DD` (`isoDateSchema`), **Zeitpunkt** ISO 8601 mit Offset (`isoDateTimeSchema`).
- Leere optionale Werte sind `null`, nie weggelassen (Responses). In Requests sind optionale Felder mit Standardwert weglassbar.
- Mehrfach-Query-Parameter werden wiederholt: `?voiceId=v-1&voiceId=v-2`.

### Listen & Pagination

- Query `cursor` (opak) und `limit` (Standard 50, max. 200). Antwort `{ "items": [...], "nextCursor": "…" | null }`.
- Manche Listen ergänzen Zusatzfelder neben `items` (z. B. `totalPending`). 
- **Nicht paginiert** sind nur begrenzte Stammdaten-/Auswahllisten; sie sind im Katalog mit „nicht paginiert“ markiert und antworten mit `{ "items": [...] }` bzw. `{ "groups": [...] }`.

### Ensemble-Auswahl

Auswahllisten von Ensembles (`folders/ensemble-options`, `events/ensemble-options`, `scores/ensemble-options`, `system/ensemble-options`, `system/user-assignment-options`, `system/config/default-options`) kommen in **Baum-Reihenfolge** (F-3): übergeordnetes Ensemble vor seinen Unter-Ensembles, Geschwister nach Name. Jeder Eintrag hat `depth` = Anzahl der ebenfalls enthaltenen Vorfahren (0 = oberste Ebene dieser Liste); das Frontend rückt danach ein. Schema: `ensembleOptionSchema`.

### Stimmen-Kontext (M-2, M-3)

Alle Listen und Downloads unter `me` und `print` filtern serverseitig auf die **aktiven Stimmen**:

- Standard: die Profilstimmen (M-1).
- `?voiceId=…` (wiederholbar, max. 20) ersetzt sie vorübergehend, z. B. als Aushilfe. Das Profil bleibt unverändert (M-2).
- Zu jeder aktiven Stimme kommen ihre Ersatzstimmen (N-9) in Reihenfolge dazu, immer nachrangig und als `kind: "substitute"` mit `substituteFor` markiert (M-3).
- Pro Stück ergibt sich `availability`: `available` (mind. ein eigenes Blatt), `substitute-only`, `missing` („Stimme fehlt“, M-3).

Gemeinsamer Zeilentyp `MemberScoreRow` (`common/sheet.schema.ts`):

```json
{
  "scoreId": "score-7",
  "number": "12",
  "title": "Böhmischer Traum",
  "composer": "Norbert Gälle",
  "availability": "available",
  "sheets": [
    { "sheetId": "sheet-31", "voice": { "id": "v-tp1", "name": "Trompete 1 in B", "instrumentId": "i-tp" }, "pageCount": 2, "kind": "own", "substituteFor": null },
    { "sheetId": "sheet-40", "voice": { "id": "v-flh", "name": "Flügelhorn 1 in B", "instrumentId": "i-flh" }, "pageCount": 2, "kind": "substitute", "substituteFor": { "id": "v-tp1", "name": "Trompete 1 in B", "instrumentId": "i-tp" } }
  ]
}
```

### Anmeldung, Sitzung, CSRF

- BFF: Die API führt OIDC (Authorization Code + PKCE) serverseitig aus. Der Browser erhält nur das Cookie `vmweb_session` (`HttpOnly`, `Secure`, `SameSite=Lax`, `Path=/`). Auf dem Server bleibt nur das ID-Token in der Sitzung; Access- und Refresh-Token speichert VM-Web nicht ([security.md](security.md#token-des-identity-servers)).
- CSRF: Synchronizer-Token pro Sitzung, ausgeliefert im lesbaren Cookie `XSRF-TOKEN`, zurückgeschickt im Header `X-XSRF-TOKEN` (Angular-Standard). Pflicht für **alle** POST außer `auth/callback` (ist GET). Fehlt oder passt er nicht: `403 csrf-invalid`.
- Gesperrte Konten (A-5): Login endet auf `/blocked`; bestehende Sitzungen werden beim nächsten Aufruf beendet → `403 account-blocked`.

### Downloads

- `Content-Disposition: attachment; filename="<ascii>"; filename*=UTF-8''<utf8>` (RFC 6266), bei Vorschau `inline`.
- Dateinamen (M-6): `Nr – Titel – Stimme.pdf` mit Halbgeviertstrich und Leerzeichen; ohne Mappen-/Event-Kontext `Titel – Stimme.pdf`. Verbotene Zeichen `\ / : * ? " < > |` und Steuerzeichen werden zu `_`, Länge max. 150 Zeichen ohne Endung, Doppelte im ZIP erhalten ` (2)`, ` (3)` …

---

## 2. Rechtemodell

### Geltungsbereiche

| Geltungsbereich | Bedeutung | Prüfung |
| --- | --- | --- |
| **Öffentlich** | ohne Sitzung | – |
| **Angemeldet** | gültige Sitzung, Konto nicht gesperrt | Session-Guard |
| **Mitglied** | Mitglied in ≥ 1 Ensemble; Inhalte nur aus eigenen Ensembles (R-2) | Session + Daten-Filter |
| **Ensemble** | Recht im Ensemble des Elements **oder einem übergeordneten Ensemble** (Mappen, Events, Mitglieder) (R-4, F-3) | `@RequirePermission(p, { scope: 'ensemble', ensembleFrom: … })` |
| **Ensemble (mind. eines)** | Element ohne Ensemble (Stücke, Stimmen, Vereins-Tags, Hochladen, Prüfung): Recht in mind. einem Ensemble (R-4) | `scope: 'any-ensemble'` |
| **Verein** | Systemrecht in einer Rolle irgendeiner Mitgliedschaft, egal in welchem Ensemble (R-4, F-1) | `scope: 'club'` |
| **Admin** | Admin-Kennzeichen, in der Oberfläche „Systemadmin“; darf immer alles (R-6) | – |

**Ensemble-Hierarchie (F-3):** Ensembles bilden einen Baum. Die oberste Ebene (Wurzel) wird beim ersten Start automatisch angelegt und kann weder gelöscht, archiviert noch verschoben werden. Rechte ergänzen sich nach unten: Eine Rolle in einem Ensemble gilt auch in allen Unter-Ensembles. Die effektiven Rechte in Ensemble X sind die Vereinigung der Rollen in X und allen Vorfahren.

**Rollen haben keinen eigenen Geltungsbereich (F-1):** Jede Rolle wird pro Mitgliedschaft vergeben und darf beliebige Rechte enthalten. Enthaltene Systemrechte (`user.*`, `role.*`, `ensemble.*`, `config.*`) gelten vereinsweit, unabhängig vom Ensemble der Mitgliedschaft.

**Ausnahme – Bereichsgrenze:** Wo ein Systemrecht den *Geltungsbereich* von Rechten verschiebt, wirkt es nur im eigenen Bereich (eigene Mitgliedschaften samt Nachfahren). Das betrifft `set-membership`, `remove-membership` und `set-parent`. Sonst genügte eine Rolle in einem einzigen Unter-Ensemble, um sich eine Mitgliedschaft im Wurzel-Ensemble zu geben und damit Rechte im ganzen Verein zu erlangen. Das Admin-Kennzeichen (R-6) ist davon ausgenommen.

Das Admin-Kennzeichen besteht jede Prüfung. Sichtbarkeit ohne Recht: Elemente, die eine Person gar nicht sehen darf, antworten mit `404 not-found` (keine Existenz-Leaks); sichtbare Elemente ohne das nötige Schreibrecht mit `403 forbidden`.

### Rechte-Codes (`common/permissions.schema.ts`)

| Bereich (Zeile der Matrix, R-7) | `view` | `create` | `edit` | `delete` | Geltung |
| --- | --- | --- | --- | --- | --- |
| `score` Stücke (inkl. eigene Felder) | ✓ | ✓ | ✓ | ✓ | Ensemble (mind. eines) |
| `voice` Stimmen & Instrumente | ✓ | ✓ | ✓ | ✓ | Ensemble (mind. eines) |
| `tag` Vereins-Tags | ✓ | ✓ | ✓ | ✓ | Ensemble (mind. eines) |
| `folder` Mappen | ✓ | ✓ | ✓ | ✓ | Ensemble |
| `event` Events | ✓ | ✓ | ✓ | ✓ | Ensemble |
| `user` Benutzer | ✓ | ✓ | ✓ | ✓ | Verein |
| `role` Rollen | ✓ | ✓ | ✓ | ✓ | Verein |
| `ensemble` Ensembles | ✓ | ✓ | ✓ | ✓ | Verein |

| Einzelrecht (R-3) | Bedeutung | Geltung |
| --- | --- | --- |
| `sheet.upload` | „Noten hochladen“: Upload-Dialog, fehlende Stimme hochladen (F-2) | Ensemble (mind. eines) |
| `sheet.approve` | „Noten freigeben“: Prüfung, eigene Uploads sofort sichtbar (N-10) | Ensemble (mind. eines) |
| `member.view` | „Konten im Ensemble sehen“: Konten und Rollen eines Ensembles (nicht die Mitgliederverwaltung) | Ensemble |
| `ensemble.print-setup` | „Druck und Besetzung pflegen“: Druckregeln des Ensembles sehen und ändern (D-6), ohne die übrigen Ensemble-Rechte | Ensemble |
| `config.view`, `config.edit` | Konfiguration | Verein |
| `member.read` | „Mitglieder lesen“: alle Daten der Mitglieder in diesen Ensembles (V-56) | Ensemble |
| `member.create` | „Mitglieder anlegen“: Formular, Import neuer Mitglieder, Aufnahme eines Antrags in Ensembles; schließt `member.read` ein | Ensemble |
| `member.write` | „Mitglieder bearbeiten“, auch Import zum Aktualisieren; schließt `member.read` ein, nicht `member.create` | Ensemble |
| `member.delete` | „Mitglieder löschen“; schließt `member.write` und `member.read` ein | Ensemble |
| `member.criminal-record-read` | „Führungszeugnis-Vermerke sehen“ (V-17), auch in Berichten und Datenauskunft | Verein |
| `member.criminal-record` | „Führungszeugnis-Vermerke bearbeiten“; schließt `member.criminal-record-read` ein | Verein |
| `member.applications` | „Aufnahmeanträge bearbeiten“ (V-34) | Verein |
| `member.reports` | „Berichte & E-Mails“: Berichte, Verteiler und E-Mail-Versand, nur mit lesbaren Mitgliedern | Ensemble |
| `member.settings-read` | „Satzung & Regeln sehen“: alle `GET` der Einstellungen | Verein |
| `member.settings` | „Satzung & Regeln bearbeiten“ und die übrigen Einstellungen der Mitgliederverwaltung; schließt `member.settings-read` ein | Verein |
| `accounting.view` | „Buchhaltung sehen“: Konten, Buchungen und Berichte dieser Ensembles (BU-2) | Ensemble |
| `accounting.book` | Buchungen und Konten anlegen, ändern, festschreiben, stornieren; schließt `accounting.view` und `accounting.receipts` ein | Ensemble |
| `accounting.receipts` | Belege hochladen und die eigenen sehen (BU-8) | Ensemble |
| `accounting.close` | Monate und Jahre abschließen (BU-10); sieht alle Konten | Verein |
| `accounting.audit` | Kasse prüfen (BU-12); sieht alle Konten | Verein |
| `accounting.settings` | Steuern, Kategorien, Bereiche, Projekte (BU-3) | Verein |

**Mitglieder (V-56):** Ein Mitglied ist sichtbar, wenn das Recht in einem seiner aktiven Ensembles gilt (Zuordnung ohne Ende oder mit Ende ab heute); ein Mitglied ohne aktives Ensemble sieht jede Person, die das Recht in irgendeinem Ensemble hat. Endpunkte an einem Mitglied prüfen das mit `@RequirePermission(p, { memberFrom: 'param:memberId' })`: unsichtbar → `404`, sichtbar ohne das Recht → `403`. Listen filtern in SQL über `MemberScopeService` (siehe [members.md](members.md)). Die eingeschlossenen Rechte (`member.write` → `member.read` …) rechnet `AccessContext` aus; `auth/session` liefert sie mit.

`user.create` ist im MVP ohne Endpunkt (Konten entstehen beim ersten Login, A-3), bleibt aber in der Matrix für Vollständigkeit. Ohne eigenes Recht, nur über Mitgliedschaft: Mein Bereich, persönliche Tags (M-8, F-2), Drucken (D-7). Hochladen braucht `sheet.upload` (F-2, abweichend vom Wortlaut von N-10).

Standardrollen für `defaults/roles.default.json` (Feinabstimmung noch offen laut Anforderungen):

| Rolle | Rechte |
| --- | --- |
| `admin` Vereinsverwaltung (beim ersten Start automatisch angelegt, F-3; hieß bis Version 4 der Datei „Administrator:in“ und wird beim Start einmal umbenannt, wenn der Name unverändert ist) | alle Rechte |
| `musician` Musiker:in | `sheet.upload` |
| `librarian` Notenwart:in | `score.*`, `voice.*`, `folder.*`, `event.*`, `tag.*`, `sheet.upload`, `sheet.approve`, `member.view`, `ensemble.print-setup` |
| `board` Vorstand | `member.view`, `event.*`, alle `member.*`-Rechte der Mitgliederverwaltung |
| `treasurer` Kassierer:in | `accounting.view`, `accounting.book`, `accounting.receipts`, `accounting.close`, `accounting.settings` |
| `auditor` Kassenprüfer:in | `accounting.audit` |

---

## 3. Standardfehler

Alle Fehler als `application/problem+json` (RFC 9457). `type` = `urn:vm-web:problem:<code>`, `code` wiederholt den Code für i18n, `title` ist ein englischer Kurztext für Logs (nicht für die UI).

```json
{
  "type": "urn:vm-web:problem:validation-failed",
  "title": "Validation failed",
  "status": 400,
  "detail": "Request does not match schema",
  "instance": "/internal/v1/folders/folders/create",
  "code": "validation-failed",
  "errors": [
    { "path": "/body/name", "code": "too_small" },
    { "path": "/query/limit", "code": "too_big" }
  ]
}
```

| Status | `code` | Wann | gilt für |
| --- | --- | --- | --- |
| 400 | `validation-failed` | Params, Query oder Body passen nicht zum Schema (`errors[]` mit JSON-Pointer und Zod-Code) | alle |
| 401 | `unauthenticated` | keine oder abgelaufene Sitzung | alle außer 🌐 |
| 403 | `account-blocked` | Konto gesperrt (A-5) | alle außer 🌐 |
| 403 | `csrf-invalid` | CSRF-Token fehlt/falsch | alle POST |
| 403 | `forbidden` | Recht fehlt | mit Recht |
| 404 | `not-found` | Element existiert nicht oder ist unsichtbar | mit Pfad-ID |
| 413 | `payload-too-large` | Upload zu groß | 📤 |
| 415 | `unsupported-media-type` | Dateityp nicht erlaubt | 📤 |
| 500 | `internal-error` | unerwarteter Fehler (ohne Details) | alle |

Weitere fachliche Codes: `404 folder-not-found` (Stück wurde mit einer Mappe aufgerufen, zu der es nicht gehört, M-6), `404 event-not-found` (ebenso mit einem Event, M-5), `409 conflict` (allgemein, z. B. veraltete Reihenfolge), `409 name-taken`, `409 in-use`, `409 sheet-exists`, `409 last-admin`, `409 not-default-role`, `409 upload-not-pending`, `409 version-not-planned` (Fassung gilt schon, V-46), `409 version-date-taken` (Fassung mit diesem Datum existiert, V-21), `409 rule-version-order` (neue Fassung beginnt nicht nach der letzten, V-46), `409 rule-overlap` (Fassungen einer Regel überschneiden sich, V-46), `409 rules-invalid` (Regeln wären an einem Tag unvollständig, V-46), `409 notice-period-violated` (Austritt vor Ablauf der Kündigungsfrist ohne Begründung, V-6), `409 already-exited` (V-6), `409 guardian-required` (letzte erziehungsberechtigte Person eines minderjährigen Mitglieds, V-3), `409 membership-limit-exceeded` (Grenze des Mitgliedschaftsmodells, V-11), `409 membership-overlap` (Person gehört im Zeitraum schon zu einer Mitgliedschaft, V-9), `409 entry-posted` (Buchung ist festgeschrieben, BU-9), `409 entry-incomplete` (Angaben fehlen zum Festschreiben, BU-4), `409 entry-already-reversed` (BU-6), `409 period-closed` (Monat ist abgeschlossen, BU-10), `409 account-in-use` (BU-1), `409 closing-blocked` (`errors[]` nennt `drafts`, `month_not_over` oder `earlier_month_open`, BU-10), `409 audit-finished` und `409 audit-incomplete` (BU-12), `409 entry-of-claim` und `409 receipt-of-claim` (gehört zu einer Erstattung, BU-15), `409 claim-decided` (über die Erstattung ist entschieden, BU-15), `409 own-claim` (eigene Erstattung, BU-15), `409 claim-not-donated` (keine festgeschriebene Spende), `409 donation-certificate-exists`, `409 donation-notice-expired` und `409 donation-settings-incomplete` (`errors[]` nennt `/settings/<Angabe>`, BU-18).

In den Endpunkten unten steht unter **Fehler** nur, was über die Standardfehler hinausgeht.

**Codes in `errors[].code`:** Zod-Codes (`invalid_type`, `invalid_format`, `too_small`, `too_big`, `invalid_value` …) und diese fachlichen Codes:

| Code | Bedeutung |
| --- | --- |
| `invalid_cursor` | `cursor` ist ungültig oder passt nicht zur Liste |
| `unknown_voice` | Stimme existiert nicht (`voiceId`, `voiceIds`, Ersatzstimmen) |
| `unknown_field` | eigenes Feld existiert nicht (Werte, Filter, Sortierung) |
| `required` | Pflichtfeld ohne Wert (N-2) |
| `invalid_option` | Auswahlwert gehört nicht zum Feld |
| `options_not_allowed` | Optionen bei einem Feldtyp ohne Auswahl |
| `unknown_option` | Options-ID beim Ändern eines Felds unbekannt |
| `unsupported_operator` | Filter-Operator passt nicht zum Spaltentyp (N-3) |
| `self_reference` | Stimme als eigene Ersatzstimme |
| `duplicate` | Eintrag doppelt in einer Liste (Setlist, Ersatzstimmen) |
| `archived` | Ensemble ist archiviert |
| `not_pdf`, `encrypted`, `damaged`, `empty` | Upload: Datei ist kein PDF, verschlüsselt, nicht lesbar oder ohne Seiten (415, Pfad `/files/<i>`) |
| `count_mismatch`, `invalid_json` | Upload: `meta` passt nicht zur Zahl der Dateien bzw. ist kein JSON |
| `not_image` | Logo ist kein PNG, JPEG, WebP oder SVG (415, Pfad `/file`) |
| `not_square` | Logo ist nicht quadratisch (1:1) oder seine Größe ist nicht lesbar (400, Pfad `/file`) |
| `po_box` | Anschrift des Vereinssitzes ist ein Postfach (S-7) |
| `not_eea` | Serverstandort außerhalb von EU/EWR (S-7) |
| `before_opening` | Datum liegt vor dem Anfangsbestand des Kontos (BU-4) |
| `date_in_future` | Datum liegt in der Zukunft (BU-4) |
| `before_original` | Storno liegt vor der stornierten Buchung (BU-6) |
| `same_account` | Umbuchung auf dasselbe Konto (BU-7) |
| `unknown_entry` | keine festgeschriebene Buchung mit dieser Nummer im Jahr (BU-12) |
| `above_limit` | Warnschwelle liegt über der Freigrenze (BU-3) |

---

## 4. auth – Anmeldung & Sitzung

Modul `AuthModule`, Schemas `libs/shared/src/lib/auth/`.

### `GET /internal/v1/auth/login` 🌐

Startet den OIDC-Login (Authorization Code mit PKCE). · A-1, A-2

- **Recht:** Öffentlich
- **Query:** `returnTo` (optional, relativer App-Pfad, Standard `/me`; absolute URLs werden abgelehnt)
- **Response:** `302 Found`, `Location: <issuer>/authorize?…` (state, nonce, code_challenge S256). Legt eine Vor-Sitzung mit `state`, `nonce`, `code_verifier`, `returnTo` an (TTL 10 min).
- **Fehler:** `400 validation-failed` (ungültiges `returnTo`)

### `GET /internal/v1/auth/callback` 🌐

Redirect-Ziel des Identity-Servers; legt Konto an bzw. aktualisiert es und startet die Sitzung. · A-1, A-3, A-4, A-5, S-5, R-5

- **Recht:** Öffentlich
- **Query:** `code`, `state` bzw. `error`, `error_description`
- **Ablauf:** Token-Tausch → ID-Token prüfen → Benutzer über `sub` suchen (A-4). Neu: Konto anlegen und Mitglied im Standard-Ensemble mit Standardrolle (A-3); ab Werk sind das Wurzel-Ensemble und `admin` (F-3, H-3). Erste Person überhaupt: zusätzlich Admin-Kennzeichen (S-5, H-2). `name`, `email`, `picture` bei jedem Login übernehmen, `lastLoginAt` setzen. Sitzungs-ID rotieren, Cookies `vmweb_session` und `XSRF-TOKEN` setzen.
- **Response:** `302 Found` nach `returnTo` (Standard `DEFAULT_APP_PATH` = `/me`; alle Frontend-Pfade stehen als `APP_ROUTES` in `libs/shared/src/lib/app-routes.ts`); gesperrt → `302 /blocked` ohne Sitzung (A-5); Fehler → `302 /login?error=login-failed|state-mismatch|idp-error`
- **Vorgemerkte Aktion:** Hat `start-idp-account` die Umleitung ausgelöst, legt der Callback das Konto beim Identity-Server an, lässt Sitzung und Cookies unverändert und leitet zurück zum Mitglied.
- **Fehler:** keine JSON-Fehler, alles über Redirect

### `POST /internal/v1/auth/logout`

Beendet die Sitzung in VM-Web und nennt die Adresse, an der es weitergeht. Das Frontend ruft sie auf: beim Identity-Server endet dort auch dessen Sitzung, danach landet die Person auf `/login?loggedOut=1`. Dort gibt es keine automatische Weiterleitung. · A-6, A-2

- **Recht:** Angemeldet
- **Body:** keiner
- **Response:** `200 { "redirect": "https://idp.example/logout?…" }`, löscht beide Cookies. Ohne `end_session_endpoint` oder bei nicht erreichbarem Identity-Server ist `redirect` = `/login?loggedOut=1`

### `GET /internal/v1/auth/session` 🌐

Liefert den Anmeldestatus, das Benutzerkopf-Profil und die effektiven Rechte für die Navigation. · A-4, R-1, R-4, R-6

- **Recht:** Öffentlich (ohne Sitzung `authenticated: false`)
- **Response 200:**

```json
{
  "authenticated": true,
  "user": { "id": "u-1", "name": "Alex Beispiel", "email": "alex@example.org", "pictureUrl": "https://id.example.org/pic/1.png", "isAdmin": false },
  "permissions": {
    "club": [],
    "anyEnsemble": ["score.view", "score.edit", "sheet.upload", "sheet.approve", "folder.view"],
    "memberships": [
      { "ensemble": { "id": "ens-1", "name": "Hauptorchester" }, "role": { "id": "role-lib", "name": "Notenwart:in" } },
      { "ensemble": { "id": "ens-2", "name": "Jugendorchester" }, "role": { "id": "role-mus", "name": "Musiker:in" } }
    ],
    "ensembles": [
      { "ensemble": { "id": "ens-1", "name": "Hauptorchester" }, "permissions": ["score.view", "score.edit", "sheet.upload", "sheet.approve", "folder.view"] },
      { "ensemble": { "id": "ens-1a", "name": "Hauptorchester – Bläserklasse" }, "permissions": ["score.view", "score.edit", "sheet.upload", "sheet.approve", "folder.view"] },
      { "ensemble": { "id": "ens-2", "name": "Jugendorchester" }, "permissions": ["sheet.upload"] }
    ]
  }
}
```

- **Fehler:** `403 account-blocked` (Sitzung wird beendet)

### `GET /internal/v1/auth/login-page` 🌐

Vereinsdaten für die Anmeldeseite. · A-2, S-4

- **Recht:** Öffentlich
- **Response 200:**

```json
{
  "clubName": "Musikzug Beispielstadt",
  "logoUrl": "/internal/v1/auth/branding/logo",
  "loginBanner": "Willkommen beim Musikzug! Zugang bekommst du bei der Notenwartin.",
  "imprint": { "kind": "external", "href": "https://musikzug.example.org/impressum" },
  "privacy": { "kind": "internal", "href": "/datenschutz" },
  "autoRedirect": false
}
```

### `GET /internal/v1/auth/branding/logo` 🌐 📄

Vereinslogo als Bild (das Anmelde-Banner ist Text, F-12). · A-2, S-4

- **Recht:** Öffentlich
- **Response 200:** `image/png` | `image/jpeg` | `image/svg+xml` | `image/webp`, `Content-Disposition: inline; filename="logo.png"`, `Cache-Control: public, max-age=300`, `ETag`
- **Fehler:** `404 not-found` (kein Bild hinterlegt)

---

## 5. me – Mein Bereich

Modul `MeModule`, Schemas `libs/shared/src/lib/me/`. **Recht für alle Endpunkte: Mitglied** (R-2) – kein Fachrecht nötig. Inhalte stammen aus den Ensembles mit Mitgliedschaft **und allen ihren Unter-Ensembles** (H-1); Mappen und Events nur mit „in Mein Bereich anzeigen“ (N-15). Sichtbar sind nur Stücke aus diesen Mappen und Events; Vereins- und persönliche Tags sind reine Filter darauf (F-6). Personen ohne Mitgliedschaft (z. B. nach Entfernen aller Mitgliedschaften) erhalten leere Listen statt 403, damit Profil und Stimmenwahl funktionieren.

### `GET /internal/v1/me/voice-context`

Kopfzeile: aktive Stimmen, Ersatzstimmen und ob die Stimmenwahl beim ersten Besuch nötig ist. · M-1, M-2, M-3

- **Recht:** Angemeldet
- **Query:** `voiceId` (wiederholbar, optional)
- **Response 200:**

```json
{
  "profileVoices": [{ "id": "v-tp1", "name": "Trompete 1 in B", "instrumentId": "i-tp" }],
  "activeVoices": [{ "id": "v-tp2", "name": "Trompete 2 in B", "instrumentId": "i-tp" }],
  "isOverride": true,
  "substituteVoices": [{ "id": "v-flh2", "name": "Flügelhorn 2 in B", "instrumentId": "i-flh" }],
  "needsVoiceSelection": false
}
```

- **Fehler:** `400 validation-failed` (unbekannte `voiceId` → Pfad `/query/voiceId/0`)

### `GET /internal/v1/me/voice-options`

Alle Stimmen gruppiert nach Instrument, für Umschalter, „Stimmen wählen“, Profil, Upload-Dialog und Prüfansicht (nicht paginiert). · M-1, M-2, N-6, N-11, N-12

- **Recht:** Angemeldet
- **Response 200:**

```json
{
  "groups": [
    { "instrument": { "id": "i-tp", "name": "Trompete" }, "voices": [{ "id": "v-tp1", "name": "Trompete 1 in B" }, { "id": "v-tp2", "name": "Trompete 2 in B" }] },
    { "instrument": { "id": "i-hn", "name": "Horn" }, "voices": [{ "id": "v-hnf1", "name": "Horn 1 in F" }] }
  ]
}
```

### `GET /internal/v1/me/upcoming-events`

Kommende Events (Datum ≥ heute, aufsteigend) für Start und Tab „Kommende“. · M-5, R-2

- **Recht:** Mitglied
- **Query:** `cursor`, `limit`
- **Response 200:**

```json
{ "items": [{ "id": "evt-3", "name": "Frühjahrskonzert", "date": "2027-03-20", "ensemble": { "id": "ens-1", "name": "Hauptorchester" }, "scoreCount": 14 }], "nextCursor": null }
```

### `GET /internal/v1/me/archived-events`

Vergangene Events (absteigend) für Tab „Archiv“. · M-5, R-2

- **Recht:** Mitglied
- **Query:** `cursor`, `limit`
- **Response 200:** wie `upcoming-events`

### `GET /internal/v1/me/folders`

Freigegebene Mappen der eigenen Ensembles (Start und Seite „Mappen“), sortiert nach Ensemble und Name. · R-2, M-4, N-15

- **Recht:** Mitglied
- **Query:** `cursor`, `limit`
- **Response 200:**

```json
{ "items": [{ "id": "fld-1", "name": "Marschbuch", "ensemble": { "id": "ens-1", "name": "Hauptorchester" }, "scoreCount": 48 }], "nextCursor": null }
```

### `GET /internal/v1/me/upload-summary`

Kachel „Status eigener Uploads“ auf der Startseite. · N-14

- **Recht:** Mitglied
- **Response 200:** `{ "pending": 2, "recentlyRejected": 1, "recentlyApproved": 5 }` (rejected/approved: letzte 30 Tage)

### `GET /internal/v1/me/my-uploads`

Eigene Uploads mit Status und Ablehnungsgrund, neueste zuerst. · N-14, M-9

- **Recht:** Mitglied
- **Query:** `cursor`, `limit`, `status` (`pending` | `approved` | `rejected`, optional)
- **Response 200:**

```json
{
  "items": [{
    "id": "up-9", "fileName": "Böhmischer Traum - Trompete 2.pdf", "uploadedAt": "2026-11-12T19:04:00Z",
    "status": "rejected", "score": { "id": "score-7", "name": "Böhmischer Traum" }, "voice": { "id": "v-tp2", "name": "Trompete 2 in B" },
    "rejectionReason": "Seite 2 fehlt", "decidedAt": "2026-11-13T08:15:00Z"
  }],
  "nextCursor": null
}
```

### `GET /internal/v1/me/folders/{folderId}/overview`

Kopf der Mappen-Seite mit Zählern für ZIP/Drucken. · M-4, M-3, D-2

- **Recht:** Mitglied (Mappe in eigenem Ensemble und freigegeben)
- **Path:** `folderId` · **Query:** `voiceId` (wiederholbar)
- **Response 200:**

```json
{ "id": "fld-1", "name": "Marschbuch", "ensemble": { "id": "ens-1", "name": "Hauptorchester" }, "scoreCount": 48, "missingCount": 3, "totalPages": 61 }
```

- **Fehler:** `404 not-found`

### `GET /internal/v1/me/folders/{folderId}/scores`

Stücke der Mappe nach Nummer, gefiltert auf aktive Stimmen, mit Suche und Tag-Filter. · M-2, M-3, M-4, M-8, N-5

- **Recht:** Mitglied
- **Path:** `folderId` · **Query:** `cursor`, `limit`, `voiceId`, `q` (Titel/Komponist), `clubTagId`, `personalTagId`
- **Response 200:** `{ "items": [MemberScoreRow…], "nextCursor": "…" }` (siehe [Konventionen](#stimmen-kontext-m-2-m-3))
- **Fehler:** `404 not-found`

### `GET /internal/v1/me/events/{eventId}/overview`

Kopf der Event-Seite. · M-5

- **Recht:** Mitglied
- **Path:** `eventId` · **Query:** `voiceId`
- **Response 200:**

```json
{ "id": "evt-3", "name": "Frühjahrskonzert", "date": "2027-03-20", "ensemble": { "id": "ens-1", "name": "Hauptorchester" }, "isPast": false, "scoreCount": 14, "missingCount": 0, "totalPages": 22 }
```

- **Fehler:** `404 not-found`

### `GET /internal/v1/me/events/{eventId}/setlist`

Setlist in Spielreihenfolge, gefiltert auf aktive Stimmen. · M-5, M-2, M-3

- **Recht:** Mitglied
- **Path:** `eventId` · **Query:** `cursor`, `limit`, `voiceId`
- **Response 200:** `{ "items": [{ "position": 1, …MemberScoreRow }], "nextCursor": null }` (`number` = Nummer in einer Mappe ist hier `null`)
- **Fehler:** `404 not-found`

### `GET /internal/v1/me/tags`

Vereins-Tags und eigene persönliche Tags als Filter (nicht paginiert). · M-8, R-2

- **Recht:** Mitglied
- **Response 200:**

```json
{
  "clubTags": [{ "id": "tag-1", "name": "Weihnachten", "scoreCount": 12 }],
  "personalTags": [{ "id": "ptag-1", "name": "Üben", "scoreCount": 3 }]
}
```

### `GET /internal/v1/me/club-tags/{tagId}/scores`

Sichtbare Stücke (aus freigegebenen Mappen/Events) mit einem Vereins-Tag, in den eigenen Stimmen, nach Titel. Tags filtern nur (F-6). · M-8, R-2

- **Recht:** Mitglied
- **Path:** `tagId` · **Query:** `cursor`, `limit`, `voiceId`, `q`
- **Response 200:** `{ "items": [MemberScoreRow…], "nextCursor": null }`
- **Fehler:** `404 not-found`

### `GET /internal/v1/me/personal-tags/{tagId}/scores`

Stücke mit einem eigenen persönlichen Tag. · M-8

- **Recht:** Mitglied (nur eigene Tags; fremde → 404)
- **Path/Query/Response:** wie `club-tags/{tagId}/scores`

### `GET /internal/v1/me/scores/{scoreId}/overview`

Stück-Seite: Blätter der aktiven Stimmen, fehlende Stimmen, Tags. · M-3, M-6, M-8, M-9

- **Recht:** Mitglied (Stück in einer freigegebenen Mappe oder einem freigegebenen Event, R-2, F-6)
- **Path:** `scoreId` · **Query:** `voiceId`, `folderId` oder `eventId` (optional, höchstens eine: Mappe oder Event, aus dem das Stück geöffnet wurde) · **Fehler:** `404 folder-not-found` (Mappe unsichtbar oder Stück nicht darin), `404 event-not-found` (Event unsichtbar oder Stück nicht in der Setlist). `context` in der Antwort nennt die Herkunft: `{ "kind": "folder" | "event", "id", "name" } | null`
- **Response 200:**

```json
{
  "id": "score-7", "title": "Böhmischer Traum", "composer": "Norbert Gälle", "arranger": null,
  "availability": "substitute-only",
  "sheets": [{ "sheetId": "sheet-40", "voice": { "id": "v-flh2", "name": "Flügelhorn 2 in B", "instrumentId": "i-flh" }, "pageCount": 2, "kind": "substitute", "substituteFor": { "id": "v-tp2", "name": "Trompete 2 in B", "instrumentId": "i-tp" } }],
  "missingVoices": [{ "id": "v-tp2", "name": "Trompete 2 in B" }],
  "clubTags": [{ "id": "tag-2", "name": "Polka" }],
  "personalTags": []
}
```

- **Fehler:** `404 not-found`

### `GET /internal/v1/me/profile`

Profilseite: Daten aus dem Identity-Server (nur lesen), Stimmen, Ensembles & Rollen. · M-1, A-4, R-1

- **Recht:** Angemeldet
- **Response 200:**

```json
{
  "id": "u-1", "name": "Alex Beispiel", "email": "alex@example.org", "pictureUrl": null,
  "voices": [{ "id": "v-tp1", "name": "Trompete 1 in B", "instrumentId": "i-tp" }],
  "memberships": [{ "ensemble": { "id": "ens-1", "name": "Hauptorchester" }, "role": { "id": "role-mus", "name": "Musiker:in" } }],
  "isAdmin": false
}
```

### `GET /internal/v1/me/sheets/{sheetId}/pdf` 📄

Ein Notenblatt als PDF für Vorschau (pdf.js) oder Download. · M-6, M-3

- **Recht:** Mitglied (Blatt gehört zu einem sichtbaren Stück; jede Stimme erlaubt, nicht nur die aktive – für M-2-Umschalten)
- **Path:** `sheetId` · **Query:** `folderId` (optional, Nummer im Dateinamen), `disposition` (`attachment` Standard | `inline`)
- **Response 200:** `application/pdf`, `Content-Disposition: attachment; filename*=UTF-8''12%20%E2%80%93%20B%C3%B6hmischer%20Traum%20%E2%80%93%20Trompete%201%20in%20B.pdf` → „12 – Böhmischer Traum – Trompete 1 in B.pdf“, `Content-Length`
- **Fehler:** `404 not-found`

### `GET /internal/v1/me/folders/{folderId}/zip` 📄

Ganze Mappe als ZIP, ein PDF pro Stück. · M-6, M-3

- **Recht:** Mitglied
- **Path:** `folderId` · **Query:** `voiceId`, `substitutes` (`fallback` Standard: Ersatz nur wenn eigenes Blatt fehlt | `all` | `none`)
- **Response 200:** `application/zip`, gestreamt (archiver), `Content-Disposition: attachment; filename="Marschbuch – Trompete 1 in B.zip"`. Inhalt: `01 – Alte Kameraden – Trompete 1 in B.pdf` … (Nummer der Mappe; bei mehreren aktiven Stimmen ein PDF pro Stück und Stimme)
- **Fehler:** `404 not-found`

### `GET /internal/v1/me/events/{eventId}/zip` 📄

Event-Setlist als ZIP; Nummer = Position in der Setlist (zweistellig). · M-6, M-5

- **Recht:** Mitglied
- **Path/Query:** wie Mappen-ZIP mit `eventId`
- **Response 200:** `application/zip`, `filename="2027-03-20 Frühjahrskonzert – Trompete 1 in B.zip"`, Einträge `01 – Titel – Stimme.pdf`
- **Fehler:** `404 not-found`

### `POST /internal/v1/me/downloads/selection-zip` 📄

Auswahl aus einer Liste als ZIP (POST wegen langer ID-Liste; ändert nichts). · M-6

- **Recht:** Mitglied (nur sichtbare Stücke; unsichtbare IDs → 404)
- **Body:**

```json
{ "scoreIds": ["score-7", "score-9"], "folderId": "fld-1", "voiceIds": [], "substitutes": "fallback" }
```

- **Response 200:** `application/zip`, `filename="Auswahl – Trompete 1 in B.zip"`
- **Fehler:** `404 not-found`

### `POST /internal/v1/me/profile/set-voices`

Profilstimmen setzen (auch Dialog „Stimmen wählen“). · M-1

- **Recht:** Angemeldet
- **Body:** `{ "voiceIds": ["v-tp1", "v-flh1"] }` (1–20)
- **Response:** `204 No Content`
- **Fehler:** `400 validation-failed` (unbekannte Stimme)

### `POST /internal/v1/me/personal-tags/create`

Persönlichen Tag anlegen. · M-8

- **Recht:** Mitglied
- **Body:** `{ "name": "Üben" }`
- **Response 201:** `{ "id": "ptag-2" }`
- **Fehler:** `409 name-taken` (eigener Tag gleichen Namens)

### `POST /internal/v1/me/personal-tags/{tagId}/rename`

- **Zweck:** Persönlichen Tag umbenennen. · M-8
- **Recht:** Mitglied (eigener Tag) · **Path:** `tagId` · **Body:** `{ "name": "Auswendig" }`
- **Response:** `204` · **Fehler:** `404 not-found`, `409 name-taken`

### `POST /internal/v1/me/personal-tags/{tagId}/delete`

- **Zweck:** Persönlichen Tag löschen (Zuordnungen entfallen). · M-8
- **Recht:** Mitglied (eigener Tag) · **Path:** `tagId` · **Body:** keiner
- **Response:** `204` · **Fehler:** `404 not-found`

### `POST /internal/v1/me/scores/{scoreId}/add-personal-tag`

- **Zweck:** Eigenen Tag an ein sichtbares Stück hängen (idempotent). · M-8
- **Recht:** Mitglied · **Path:** `scoreId` · **Body:** `{ "tagId": "ptag-1" }`
- **Response:** `204` · **Fehler:** `404 not-found` (Stück oder Tag)

### `POST /internal/v1/me/scores/{scoreId}/remove-personal-tag`

- **Zweck:** Eigenen Tag von einem Stück entfernen (idempotent). · M-8
- **Recht:** Mitglied · **Path:** `scoreId` · **Body:** `{ "tagId": "ptag-1" }`
- **Response:** `204` · **Fehler:** `404 not-found`

### Meine Mitgliedsdaten (V-24, V-29, V-30)

Alle mit `@RequireMember()`. Ohne verknüpftes Mitglied: `404 no-member-linked`.

#### `GET /internal/v1/me/member-data`

- **Response:** `{ "member": Stammdaten, "iban" | null (BU-20), "status", "membership": { "model", "since", "group", "annualFeeCents" } | null, "activeYears", "memberYears", "qualifications", "honors", "offices", "accountPermission", "openChangeRequests", "today" }`

#### `POST /internal/v1/me/member-data/set-iban`

- **Zweck:** eigene IBAN speichern oder mit `null` löschen, ohne Änderungsantrag. · BU-20
- **Body:** `{ "iban" | null }`, Leerzeichen erlaubt · **Response:** `204` · **Fehler:** `400` (`/body/iban`, `invalid_format`) · Protokoll Baustein `master-data`, Feld `iban` ohne Wert

#### `GET /internal/v1/me/member-consents` · `POST /internal/v1/me/member-consents/decide`

- **Response:** wie am Mitglied, je Eintrag zusätzlich `text` (aktuelle Fassung) und `selfDecidable`; `canDecide` ist `false` unter 16. **Body:** `{ "consentTypeId", "decision" }` (Form `online`) · **Fehler:** `403` (unter 16 oder `account-access`)

#### `GET /internal/v1/me/change-requests` · `POST …/change-requests/create` · `POST …/change-requests/{requestId}/withdraw`

- **Body (create):** `{ "changes": { "lastName"?, "email"?, "phone"?, "mobile"?, "street"?, "postalCode"?, "city"? }, "validFrom", "message" | null }` · **Response:** `{ "items": [Antrag] }` · **Fehler (withdraw):** `404` (nicht offen)

#### `GET /internal/v1/me/data-export?format=pdf|json` 📄

- Eigene Datenauskunft, mit Führungszeugnis-Vermerken und IBAN.

---

## 6. uploads – Hochladen

Modul `UploadsModule`, Schemas `libs/shared/src/lib/uploads/`. Der Upload-Dialog ist aus Notenverwaltung, Stück und Mein Bereich erreichbar (N-11).

### `GET /internal/v1/uploads/voice-suggestions`

Stimmenvorschlag aus Dateinamen für die Bestätigung im Dialog. · N-11

- **Recht:** `sheet.upload` · Ensemble (mind. eines) (F-2)
- **Query:** `fileName` (wiederholbar, 1–50)
- **Response 200:**

```json
{ "items": [
  { "fileName": "Boehmischer Traum - Trp 1.pdf", "voice": { "id": "v-tp1", "name": "Trompete 1 in B", "instrumentId": "i-tp" } },
  { "fileName": "scan_0042.pdf", "voice": null }
] }
```

### `GET /internal/v1/uploads/score-suggestions`

Stückvorschlag aus Dateinamen für die Bestätigung im Dialog. Alle bedeutsamen Wörter des Titels müssen im Dateinamen stehen; Artikel, Instrumente und Wörter unter drei Zeichen zählen nicht. Passen mehrere Titel, gewinnt der längere, bei Gleichstand gibt es keinen Vorschlag. · N-11, R-2

- **Recht:** wie `score-search`, auch für die Auswahl der Stücke
- **Query:** `fileName` (wiederholbar, 1–50)
- **Response 200:**

```json
{ "items": [
  { "fileName": "Boehmischer Traum - Trp 1.pdf", "score": { "id": "score-7", "title": "Böhmischer Traum", "composer": "Norbert Gälle", "arranger": null } },
  { "fileName": "scan_0042.pdf", "score": null }
] }
```

### `GET /internal/v1/uploads/occupied-voices`

Stimmen, für die ein Stück schon ein Notenblatt hat, für den Hinweis auf das Überschreiben. Stücke, die die Person nicht sehen darf, fehlen in der Antwort. · N-11, N-12, R-2

- **Recht:** `sheet.upload`
- **Query:** `scoreId` (mehrfach, höchstens so viele wie Dateien je Upload)
- **Response 200:** `{ "items": [{ "scoreId": "s-1", "voiceId": "v-tp1" }] }`

### `GET /internal/v1/uploads/score-search`

Stücksuche für Upload-Dialog und Prüfansicht. · N-11, N-12

- **Recht:** `sheet.upload` oder `sheet.approve` · Ensemble (mind. eines); Treffer: mit `score.view` oder `sheet.approve` alle Stücke, sonst nur in Mein Bereich sichtbare (R-2)
- **Query:** `q` (Pflicht), `cursor`, `limit`
- **Response 200:** `{ "items": [{ "id": "score-7", "title": "Böhmischer Traum", "composer": "Norbert Gälle", "arranger": null }], "nextCursor": null }`

### `GET /internal/v1/uploads/upload-options`

Vorgabe aus der Konfiguration, wie Scans gespeichert werden; Upload-Dialog und Prüfansicht wählen sie vor. · N-10, N-12, S-4

- **Recht:** `sheet.upload` oder `sheet.approve` · Ensemble (mind. eines)
- **Response 200:** `{ "defaultImageMode": "bw" }` – `original`, `grayscale` oder `bw`

Umgewandelt wird **im Browser**, nicht in der API (pdf.js rendert eingescannte Seiten mit 300 dpi, pdf-lib baut das PDF neu; Schwarzweiß als 1-bit-Bild mit `FlateDecode`, Graustufen als JPEG). Seiten ohne ganzseitiges Bild (Notensatz) werden unverändert übernommen. Die API speichert, was der Browser schickt.

### `POST /internal/v1/uploads/sheets/upload` 📤

Mehrfach-Upload von PDFs; je nach Recht sofort freigegeben oder „Ungeprüft“. · N-10, N-11, M-9, F-2

- **Recht:** `sheet.upload` · Ensemble (mind. eines) (F-2); `scoreId` muss für die Person sichtbar sein, siehe `score-search`
- **Content-Type:** `multipart/form-data`
  - `files`: 1–50 Dateien, je max. 50 MB (`UPLOAD_MAX_FILE_MB`), nur PDF (Magic Bytes `%PDF-` und lesbar mit pdf-lib)
  - `meta`: JSON-String, gleiche Reihenfolge wie `files`:

```json
{ "items": [
  { "fileName": "Boehmischer Traum - Trp 1.pdf", "scoreId": "score-7", "voiceId": "v-tp1" },
  { "fileName": "scan_0042.pdf", "scoreId": null, "voiceId": null }
] }
```

- **Regel (N-10, F-11):** Pro Stück und Stimme gibt es genau ein Dokument, unabhängig von der Seitenzahl. Hat die Person `sheet.approve`, sind Stück und Stimme gesetzt und gibt es noch kein Blatt, wird sofort eins erzeugt (`approved`). Sonst `pending`; über das Ersetzen entscheidet die Prüfung.
- **Response 201:**

```json
{ "items": [
  { "uploadId": "up-10", "fileName": "Boehmischer Traum - Trp 1.pdf", "status": "approved", "sheetId": "sheet-55", "pageCount": 2 },
  { "uploadId": "up-11", "fileName": "scan_0042.pdf", "status": "pending", "sheetId": null, "pageCount": 4 }
] }
```

- **Umwandeln (N-10):** Darf die Person freigeben und sind Stück und Stimme gesetzt, wandelt der Upload-Dialog Scans vorher nach der gewählten Einstellung um (Vorgabe aus `upload-options`). Ungeprüfte Uploads bleiben im Original; über sie entscheidet die Prüfung.
- **Fehler:** `400 validation-failed` (`meta` passt nicht zu `files`), `404 not-found` (Stück/Stimme), `413 payload-too-large`, `415 unsupported-media-type` (kein/kaputtes PDF; `errors[].path` = `/files/<index>`)

---

## 7. review – Prüfung

Modul `ReviewModule`, Schemas `libs/shared/src/lib/review/`. **Recht für alle Endpunkte: `sheet.approve`, Ensemble (mind. eines)** (R-4, N-12).

### `GET /internal/v1/review/queue`

Warteschlange ungeprüfter Uploads, älteste zuerst. · N-12, N-10

- **Query:** `cursor`, `limit`
- **Response 200:**

```json
{
  "items": [{ "uploadId": "up-11", "fileName": "scan_0042.pdf", "uploadedAt": "2026-11-14T17:20:00Z", "uploadedBy": { "id": "u-5", "name": "Sam Muster" }, "pageCount": 4, "score": null, "voice": null }],
  "nextCursor": null,
  "totalPending": 1
}
```

### `GET /internal/v1/review/uploads/{uploadId}/details`

Daten der Prüfansicht für einen Upload inkl. Nachbarn für „Annehmen & weiter“. · N-12, N-13

- **Path:** `uploadId`
- **Response 200:**

```json
{
  "uploadId": "up-11", "fileName": "scan_0042.pdf", "status": "pending", "uploadedAt": "2026-11-14T17:20:00Z",
  "uploadedBy": { "id": "u-5", "name": "Sam Muster" }, "pageCount": 4,
  "score": null, "voice": null, "existingSheetId": null,
  "previousUploadId": null, "nextUploadId": "up-12"
}
```

- **Fehler:** `404 not-found`

### `GET /internal/v1/review/uploads/{uploadId}/pdf` 📄

Original-PDF des Uploads für die Vorschau (Drehen/Zuschneiden zeigt das Frontend an, angewendet wird beim Annehmen). · N-12

- **Path:** `uploadId`
- **Response 200:** `application/pdf`, `Content-Disposition: inline; filename="scan_0042.pdf"`
- **Fehler:** `404 not-found`

### `POST /internal/v1/review/uploads/{uploadId}/approve`

Upload annehmen: Seiten auswählen, drehen, zuschneiden, Stück und Stimme zuordnen; erzeugt das Blatt mit pdf-lib. · N-12, N-10

- **Path:** `uploadId`
- **Body:**

```json
{
  "scoreId": "score-7",
  "voiceId": "v-tp2",
  "pages": [
    { "sourcePage": 1, "rotation": 0, "crop": null },
    { "sourcePage": 2, "rotation": 90, "crop": { "x": 0.03, "y": 0.02, "width": 0.94, "height": 0.95 } }
  ],
  "replaceExisting": false
}
```

  `crop` relativ zur (gedrehten) Seite, 0..1, Ursprung oben links. Nicht aufgeführte Seiten entfallen.
- **Response 200:** `{ "sheetId": "sheet-56", "nextUploadId": "up-12" }`
- **Ersetzen (F-11):** Existiert schon ein Blatt für Stück und Stimme, ersetzt `replaceExisting: true` es. Dafür braucht die Person zusätzlich `score.delete`.
- **Fehler:** `404 not-found` (Upload, Stück, Stimme), `409 upload-not-pending`, `409 sheet-exists` (Blatt existiert, `replaceExisting` false), `403 forbidden` (`replaceExisting` ohne `score.delete`), `400 validation-failed` (`sourcePage` > Seitenzahl)

### `POST /internal/v1/review/uploads/{uploadId}/replace-file` 📤

Ersetzt die Datei eines ungeprüften Uploads durch die im Browser umgewandelte Fassung, bevor er angenommen wird. Die alte Datei wird danach gelöscht. · N-12, N-10

- **Path:** `uploadId`
- **Content-Type:** `multipart/form-data`, Feld `files` (genau eine PDF, Grenzen wie beim Upload)
- **Response 200:** `{ "pageCount": 3, "sizeBytes": 61588 }`
- **Regel:** Die neue Datei muss dieselbe Seitenzahl haben, sonst stimmen Seitenauswahl, Drehen und Zuschneiden nicht mehr. Geprüft und geschrieben wird unter Sperre des Uploads (`SELECT … FOR UPDATE`), damit ein gleichzeitiges Annehmen oder Ablehnen nicht dazwischenkommt.
- **Fehler:** `400 validation-failed` (`/file`: `required`, `page_count_mismatch`), `404 not-found`, `409 upload-not-pending`, `413 payload-too-large`, `415 unsupported-media-type`

### `POST /internal/v1/review/uploads/{uploadId}/reject`

Upload mit Begründung ablehnen; die hochladende Person sieht den Grund. · N-12, N-14

- **Path:** `uploadId`
- **Body:** `{ "reason": "Seite 2 fehlt" }`
- **Response 200:** `{ "nextUploadId": "up-12" }`
- **Fehler:** `404 not-found`, `409 upload-not-pending`

---

## 8. scores – Stücke & eigene Felder

Modul `ScoresModule`, Schemas `libs/shared/src/lib/scores/`. Stücke haben kein Ensemble → alle `score.*`-Rechte gelten **Ensemble (mind. eines)** (R-4).

### `GET /internal/v1/scores/score-table`

Stücke-Tabelle mit festen und eigenen Feldern, Mappen, Suche, Filter, Sortierung und Vollständigkeit. · N-1, N-3, N-4, N-5

- **Recht:** `score.view` · Ensemble (mind. eines)
- **Query:** `cursor`, `limit`, `q` (Volltext über Titel, Komponist, Arrangeur, Verlag, Text-Felder), `sort` (`title` Standard | `composer` | `arranger` | `publisher` | `publisherNumber` | `durationSeconds` | `completeness` | `field:<fieldId>`), `dir` (`asc`|`desc`), `filter` (URL-kodiertes JSON-Array), `ensembleId` (Basis der Vollständigkeit, Standard: Standard-Ensemble), `tagId`, `folderId` (nur Stücke dieser Mappe)
  - Beispiel `filter`: `[{"column":"composer","op":"contains","value":"Gälle"},{"column":"field:f-diff","op":"between","value":[2,4]}]`
- **Response 200:**

```json
{
  "items": [{
    "id": "score-7", "title": "Böhmischer Traum", "composer": "Norbert Gälle", "arranger": null,
    "publisher": "Rundel", "publisherNumber": "R-1234", "durationSeconds": 210,
    "customFields": { "f-diff": 3, "f-archive": "A-117", "f-audio": "https://example.org/hoerprobe" },
    "tags": [{ "id": "tag-2", "name": "Polka" }],
    "folders": [{ "folder": { "id": "folder-1", "name": "Marschbuch" }, "number": "7a" }],
    "completeness": { "present": 18, "substituted": 2, "total": 24 }
  }],
  "nextCursor": "eyJ0IjoiQsO2aG0uLi4ifQ",
  "completenessEnsemble": { "id": "ens-1", "name": "Hauptorchester" },
  "totalCount": 412
}
```

- `folders` enthält nur Mappen aus Ensembles, in denen die Person `folder.view` hat (Admin: alle), sortiert nach Name; die Nummer mit Zusatz (`7a`). R-4
- **Fehler:** `400 validation-failed` (z. B. Filter-Operator passt nicht zum Feldtyp), `404 not-found` (`ensembleId`; `folderId` unbekannt oder ohne `folder.view` in ihrem Ensemble)

### `GET /internal/v1/scores/score-table/export` 📄

Export der gefilterten Tabelle inkl. eigener Felder. · N-3

- **Recht:** `score.view` · Ensemble (mind. eines)
- **Query:** wie `score-table` ohne `cursor`/`limit`
- **Response 200:** `text/csv; charset=utf-8` (mit BOM für Excel, Trennzeichen `;`), `Content-Disposition: attachment; filename="stuecke-2026-11-15.csv"`. Spalten: feste Felder, eigene Felder in Reihenfolge, Tags, Mappen (`folders`, „Marschbuch 7a, Jugendmappe 3“, sichtbar wie in der Tabelle), Vollständigkeit `18/24`.

### `GET /internal/v1/scores/field-definitions`

Eigene Felder in Reihenfolge – für Tabelle, Formular und Konfigurations-Tab (nicht paginiert). · N-2, N-3

- **Recht:** `score.view` · Ensemble (mind. eines), oder `config.view` · Verein
- **Response 200:**

```json
{ "items": [
  { "id": "f-diff", "name": "Schwierigkeitsgrad", "type": "select", "required": false, "position": 1, "options": [{ "id": "o-1", "label": "1" }, { "id": "o-2", "label": "2" }] },
  { "id": "f-archive", "name": "Archivnummer", "type": "text", "required": true, "position": 2, "options": [] }
] }
```

### `GET /internal/v1/scores/ensemble-options`

Ensembles mit Besetzung für die Auswahl der Vollständigkeits-Basis (nicht paginiert). · N-4

- **Recht:** `score.view` · Ensemble (mind. eines)
- **Response 200:** `{ "items": [{ "id": "ens-1", "name": "Hauptorchester", "depth": 0 }], "defaultEnsembleId": "ens-1" }` (Baum-Reihenfolge, siehe [Ensemble-Auswahl](#ensemble-auswahl))

### `GET /internal/v1/scores/tag-options`

Vereins-Tags für das Stück-Formular (nicht paginiert). · N-17

- **Recht:** `score.view` · Ensemble (mind. eines)
- **Response 200:** `{ "items": [{ "id": "tag-1", "name": "Weihnachten" }] }`

### `GET /internal/v1/scores/scores/{scoreId}/details`

Tab „Stammdaten“. · N-1, N-2

- **Recht:** `score.view` · Ensemble (mind. eines)
- **Path:** `scoreId`
- **Response 200:**

```json
{
  "id": "score-7", "title": "Böhmischer Traum", "composer": "Norbert Gälle", "arranger": null,
  "publisher": "Rundel", "publisherNumber": "R-1234", "durationSeconds": 210,
  "customFields": { "f-diff": "o-2", "f-archive": "A-117" },
  "tags": [{ "id": "tag-2", "name": "Polka" }],
  "createdAt": "2026-11-01T10:00:00Z", "updatedAt": "2026-11-10T12:30:00Z"
}
```

- **Fehler:** `404 not-found`

### `GET /internal/v1/scores/scores/{scoreId}/completeness`

Tab „Stimmen & Vollständigkeit“: Besetzung des Ensembles gegen vorhandene Blätter, Ersatz berücksichtigt. · N-4, N-9

- **Recht:** `score.view` · Ensemble (mind. eines)
- **Path:** `scoreId` · **Query:** `ensembleId` (optional, Standard-Ensemble)
- **Response 200:**

```json
{
  "ensemble": { "id": "ens-1", "name": "Hauptorchester" },
  "summary": { "present": 18, "substituted": 2, "total": 24 },
  "voices": [
    { "voice": { "id": "v-hnf1", "name": "Horn 1 in F", "instrumentId": "i-hn" }, "status": "substituted", "sheetId": null, "substitute": { "id": "v-hnes1", "name": "Horn 1 in Es", "instrumentId": "i-hn" } },
    { "voice": { "id": "v-tp2", "name": "Trompete 2 in B", "instrumentId": "i-tp" }, "status": "missing", "sheetId": null, "substitute": null }
  ]
}
```

- **Fehler:** `404 not-found`

### `GET /internal/v1/scores/scores/{scoreId}/sheets`

Alle freigegebenen Blätter eines Stücks, gruppiert nach Instrument (nicht paginiert). · N-6, N-12

- **Recht:** `score.view` · Ensemble (mind. eines)
- **Path:** `scoreId`
- **Response 200:**

```json
{ "items": [{ "sheetId": "sheet-31", "voice": { "id": "v-tp1", "name": "Trompete 1 in B", "instrumentId": "i-tp" }, "pageCount": 2, "approvedAt": "2026-11-02T09:00:00Z", "uploadedBy": { "id": "u-1", "name": "Alex Beispiel" } }], "pendingUploadCount": 1 }
```

### `GET /internal/v1/scores/scores/{scoreId}/folders`

Tab „Mappen & Nummern“ – nur Mappen in Ensembles mit `folder.view` (nicht paginiert). · N-5

- **Recht:** `score.view` · Ensemble (mind. eines)
- **Path:** `scoreId`
- **Response 200:** `{ "items": [{ "folder": { "id": "fld-1", "name": "Marschbuch" }, "ensemble": { "id": "ens-1", "name": "Hauptorchester" }, "number": "12" }] }`

### `GET /internal/v1/scores/sheets/{sheetId}/pdf` 📄

Blatt-Vorschau in der Notenverwaltung. · N-4, N-12

- **Recht:** `score.view` · Ensemble (mind. eines)
- **Path:** `sheetId` · **Query:** `disposition` (`inline` Standard | `attachment`)
- **Response 200:** `application/pdf`, Dateiname `Titel – Stimme.pdf`
- **Fehler:** `404 not-found`

### `POST /internal/v1/scores/scores/create`

Stück anlegen mit festen und eigenen Feldern, Vereins-Tags und optional direkt in Mappen. · N-1, N-2, N-5

- **Recht:** `score.create` · Ensemble (mind. eines); mit `folders` zusätzlich `folder.edit` im Ensemble jeder Mappe (ohne `folder.view` oder unbekannte Mappe → `404`, sonst `403`)
- **Body:**

```json
{
  "title": "Böhmischer Traum", "composer": "Norbert Gälle", "arranger": null,
  "publisher": "Rundel", "publisherNumber": "R-1234", "durationSeconds": 210,
  "customFields": { "f-diff": "o-2", "f-archive": "A-117" },
  "tagIds": ["tag-2"],
  "folders": [{ "folderId": "fld-1" }, { "folderId": "fld-2", "number": "12", "numberSuffix": "a" }]
}
```

- `folders` (optional, höchstens 20, jede Mappe einmal): ohne `number` bekommt das Stück die nächste freie Nummer der Mappe (höchste numerische Nummer + 1, wie `folders/…/add-scores`).
- **Alles oder nichts:** Stück, Feldwerte, Tags und Mappeneinträge werden in einer Transaktion geschrieben. Scheitert ein Mappeneintrag, gibt es auch das Stück nicht.
- **Response 201:** `{ "id": "score-7" }`
- **Fehler:** `400 validation-failed` (Pflichtfeld fehlt → `/body/customFields/f-archive` `required`; Wert passt nicht zum Typ → `invalid_type`; Nummer belegt → `/body/folders/<i>/number` `taken`; Mappe doppelt → `/body/folders/<i>/folderId` `duplicate`), `403 forbidden` (ohne `folder.edit`), `404 not-found` (Tag, Mappe), `409 name-taken` (Rückfall bei paralleler Vergabe derselben Nummer)

### `POST /internal/v1/scores/scores/{scoreId}/update-details`

Stammdaten, eigene Felder und Vereins-Tags ersetzen. · N-1, N-2, N-17

- **Recht:** `score.edit` · Ensemble (mind. eines)
- **Path:** `scoreId` · **Body:** wie `create` ohne `folders`, alle Felder Pflicht
- **Response:** `204` · **Fehler:** wie `create`, zusätzlich `404 not-found`

### `POST /internal/v1/scores/scores/import`

CSV-Import von Stücken mit Spaltenzuordnung, Vorschau und Mappen-Einträgen. · N-19, N-2, N-5

- **Recht:** `score.create` und `score.edit` · Ensemble (mind. eines); mit Mappen zusätzlich `folder.edit` in `folderEnsembleId` (ohne `folder.view` → `404`), für neue Mappen `folder.create`
- Die CSV wird im Browser gelesen und zugeordnet; der Server bekommt **rohe Zellwerte** und wandelt sie um: Leerzeichen am Rand fallen weg; Zahl `1,5`/`1.5`; Ja/Nein `true`/`ja`/`x`/`1` bzw. `false`/`nein`/`0`; Datum `TT.MM.JJJJ` oder ISO; `duration` als `m:ss`, `h:mm:ss` oder Sekunden; Auswahl über die Bezeichnung (ohne Groß-/Kleinschreibung), unbekannte Bezeichnungen werden neue Optionen; Mehrfachauswahl durch `,` oder `;` getrennt.
- **Treffer:** gleicher Titel (ohne Groß-/Kleinschreibung, Leerzeichen zusammengefasst); haben Zeile und Stück einen Komponisten, muss auch er passen. Bei mehreren Treffern gilt der älteste (Warnung `ambiguous`). Spätere Zeilen derselben Datei treffen auf Stücke früherer Zeilen (`match.inFile`).
- **Aktion je Zeile** (`action`, sonst automatisch): `create` · `link` (Standard bei Treffer: Mappen-Eintrag ergänzen, nur leere Felder füllen) · `overwrite` (alle zugeordneten, nicht leeren Werte setzen) · `skip`.
- **Mappen:** Name ohne Groß-/Kleinschreibung im Ensemble `folderEnsembleId` gesucht, fehlende werden angelegt. Steht das Stück schon in der Mappe, bleibt die Nummer (`folder-other-number`); eine belegte Nummer wird nicht vergeben (`folder-number-taken`). Beides sind Warnungen, das Stück wird trotzdem importiert.
- `dryRun: true` liefert nur die Vorschau; `false` schreibt alles in **einer** Transaktion. Zeilen mit Fehler (`level: "error"`) werden nicht importiert, die übrigen schon.
- Schreibende Importe laufen nacheinander (Sperrzeile `score_import_lock`): Der zweite plant auf dem Stand nach dem ersten. Wartet er zu lange, antwortet er mit `409 import-busy`. Die Vorschau wartet nicht. Stücke, die jemand während eines Imports von Hand anlegt oder ändert, sperrt das nicht; der Import schreibt nur die Werte, die er selbst ändert. Ändern beide denselben Wert, gilt der zuletzt geschriebene. Passt die Planung nicht mehr, weil jemand währenddessen ein Stück gelöscht, eine Mappe angelegt oder dasselbe Stück eingeordnet hat, plant der Import bis zu zweimal neu. Wer ein Feld anlegt, ändert, sortiert oder löscht, wartet ebenso auf einen laufenden Import.
- **Body** (max. 5000 Zeilen):

```json
{
  "dryRun": true,
  "newFields": [{ "key": "genre", "name": "Genre", "type": "select" }],
  "folderEnsembleId": "ens-1",
  "rows": [
    { "line": 2, "fixed": { "title": "Waldzauber", "composer": "Peter Fihn", "duration": "3:30" },
      "custom": { "new:genre": "Walzer", "f-archive": "A-117" },
      "folder": { "name": "Konzertmappe", "number": "3" } },
    { "line": 3, "fixed": { "title": "Schönfeld-Marsch" }, "custom": {}, "folder": null, "action": "overwrite" }
  ]
}
```

- **Response 200** (gleiche Form für Vorschau und Import; `scoreId` nur nach dem Import):

```json
{
  "dryRun": true,
  "rows": [
    { "line": 2, "title": "Waldzauber", "action": "create", "failed": false, "match": null,
      "folder": { "name": "Konzertmappe", "number": "3", "isNew": false }, "issues": [], "scoreId": null },
    { "line": 3, "title": "Schönfeld-Marsch", "action": "overwrite", "failed": false,
      "match": { "id": "score-9", "title": "Schönfeld-Marsch", "composer": null, "inFile": false },
      "folder": null, "issues": [], "scoreId": null }
  ],
  "summary": { "create": 1, "link": 0, "overwrite": 1, "skip": 0, "failed": 0, "newFolders": [], "newOptions": 1 }
}
```

- **Codes in `issues[]`** (`target`: `title`, `composer`, …, `duration`, `field:<id>`, `new:<key>`, `folder`): Fehler `required`, `too_big`, `invalid_number`, `invalid_boolean`, `invalid_date`, `invalid_duration`, `invalid_link`; Warnungen `ambiguous`, `folder-number-missing`, `folder-number-invalid` (über 10 Zeichen), `folder-number-taken`, `folder-other-number`.
- **Fehler:** `400 validation-failed` (unbekannte Feld-ID in `custom`, `folderEnsembleId` fehlt bei Mappen), `403 forbidden`, `404 not-found` (Ensemble), `409 name-taken` (neues Feld heißt wie ein bestehendes)

### `POST /internal/v1/scores/scores/{scoreId}/delete`

Stück löschen inkl. Blätter, Mappen-/Setlist-Einträgen, Tags; offene Uploads verlieren die Zuordnung. · N-1

- **Recht:** `score.delete` · Ensemble (mind. eines)
- **Path:** `scoreId` · **Body:** keiner
- **Response:** `204` · **Fehler:** `404 not-found`

### `POST /internal/v1/scores/sheets/{sheetId}/delete`

Ein Blatt entfernen (z. B. falsch zugeordnet). · N-4, N-12

- **Recht:** `score.edit` · Ensemble (mind. eines)
- **Path:** `sheetId` · **Body:** keiner
- **Response:** `204` · **Fehler:** `404 not-found`

### `POST /internal/v1/scores/field-definitions/create`

Eigenes Feld anlegen – aus der Konfiguration oder direkt im Stück-Formular („Feld hinzufügen“). · N-2

- **Recht:** `score.edit` · Ensemble (mind. eines), oder `config.edit` · Verein
- **Body:**

```json
{ "name": "Schwierigkeitsgrad", "type": "select", "required": false, "options": [{ "label": "1" }, { "label": "2" }, { "label": "3" }] }
```

- **Response 201:** `{ "id": "f-diff" }`
- **Fehler:** `409 name-taken`, `400 validation-failed` (`options` bei anderem Typ als `select`/`multiselect`)

### `POST /internal/v1/scores/field-definitions/{fieldId}/update-definition`

Name, Pflicht und Optionen ändern; Typ ist fest. Entfernte Optionen werden aus Werten gelöscht. · N-2

- **Recht:** wie `create`
- **Path:** `fieldId` · **Body:** `{ "name": "Schwierigkeit", "required": true, "options": [{ "id": "o-1", "label": "leicht" }, { "label": "schwer" }] }`
- **Response:** `204` · **Fehler:** `404 not-found`, `409 name-taken`

### `POST /internal/v1/scores/field-definitions/{fieldId}/delete`

Eigenes Feld samt Werten löschen. · N-2

- **Recht:** `score.delete` · Ensemble (mind. eines), oder `config.edit` · Verein
- **Path:** `fieldId` · **Response:** `204` · **Fehler:** `404 not-found`

### `GET /internal/v1/scores/field-definitions/{fieldId}/usage`

Anzahl der Stücke mit einem Wert in diesem Feld, für die Warnung vor dem Löschen. · N-2

- **Recht:** wie `delete`
- **Path:** `fieldId` · **Response 200:** `{ "scoreCount": 12 }` · **Fehler:** `404 not-found`

### `POST /internal/v1/scores/field-definitions/reorder`

Reihenfolge der eigenen Felder setzen. · N-2

- **Recht:** wie `create`
- **Body:** `{ "fieldIds": ["f-archive", "f-diff", "f-audio"] }` (jede ID genau einmal)
- **Response:** `204` · **Fehler:** `409 conflict` (Liste unvollständig/veraltet)

---

## 9. voices – Stimmen & Instrumente

Modul `VoicesModule`, Schemas `libs/shared/src/lib/voices/`. Rechte `voice.*` · Ensemble (mind. eines) (R-4).

### `GET /internal/v1/voices/voice-list`

Eine Liste aller Stimmen, gruppiert nach Instrument, mit Ersatzstimmen, in manuell festgelegter Reihenfolge (nicht paginiert). · N-6, N-9, F-16

- **Recht:** `voice.view`
- **Response 200:**

```json
{ "groups": [{
  "instrument": { "id": "i-hn", "name": "Horn", "voiceCount": 4 },
  "voices": [{ "id": "v-hnf1", "name": "Horn 1 in F", "substitutes": [{ "id": "v-hnes1", "name": "Horn 1 in Es", "instrumentId": "i-hn" }], "sheetCount": 210, "lineupCount": 1 }]
}] }
```

### `GET /internal/v1/voices/instrument-suggestions`

Autovervollständigung für das Instrument-Feld (max. 20, Präfix-Treffer zuerst). · N-7

- **Recht:** `voice.create` oder `voice.edit`
- **Query:** `q`
- **Response 200:** `{ "items": [{ "id": "i-tp", "name": "Trompete" }] }`

### `POST /internal/v1/voices/voices/create`

Stimme anlegen; unbekanntes Instrument wird automatisch angelegt. · N-6, N-7

- **Recht:** `voice.create`
- **Body:** `{ "instrumentName": "Trompete", "name": "Trompete 3 in B" }`
- **Response 201:** `{ "id": "v-tp3", "instrumentId": "i-tp", "instrumentCreated": false }`
- **Fehler:** `409 name-taken`

### `POST /internal/v1/voices/voices/{voiceId}/update-details`

Name und Instrument ändern (gleiche Instrument-Regel). · N-6, N-7

- **Recht:** `voice.edit` · **Path:** `voiceId` · **Body:** wie `create`
- **Response:** `204` · **Fehler:** `404 not-found`, `409 name-taken`

### `POST /internal/v1/voices/voices/{voiceId}/set-substitutes`

Geordnete Ersatzstimmen setzen. · N-9

- **Recht:** `voice.edit` · **Path:** `voiceId`
- **Body:** `{ "substituteVoiceIds": ["v-hnes1"] }` (max. 10, ohne die Stimme selbst, ohne Doppelte)
- **Response:** `204` · **Fehler:** `404 not-found`, `400 validation-failed`

### `POST /internal/v1/voices/voices/{voiceId}/delete`

Stimme löschen, nur wenn ungenutzt. · N-6

- **Recht:** `voice.delete` · **Path:** `voiceId`
- **Response:** `204` · **Fehler:** `404 not-found`, `409 in-use` (Blätter, Besetzungen, Profile oder offene Uploads verweisen darauf)

### `POST /internal/v1/voices/instruments/{instrumentId}/rename`

Instrument umbenennen. · N-6

- **Recht:** `voice.edit` · **Path:** `instrumentId` · **Body:** `{ "name": "Tenorhorn" }`
- **Response:** `204` · **Fehler:** `404 not-found`, `409 name-taken`

### `POST /internal/v1/voices/instruments/reorder`

Reihenfolge der Instrumente festlegen. · N-6, F-16

- **Recht:** `voice.edit`
- **Body:** `{ "instrumentIds": ["i-fl", "i-ob", "i-cl", "i-tp", "i-hn"] }` (jede ID genau einmal)
- **Response:** `204` · **Fehler:** `409 conflict` (Liste unvollständig/veraltet)

### `POST /internal/v1/voices/instruments/{instrumentId}/reorder-voices`

Reihenfolge der Stimmen eines Instruments festlegen. · N-6, F-16

- **Recht:** `voice.edit` · **Path:** `instrumentId`
- **Body:** `{ "voiceIds": ["v-tp1", "v-tp2", "v-tp3"] }` (jede Stimme des Instruments genau einmal)
- **Response:** `204` · **Fehler:** `404 not-found`, `409 conflict`

Neue Instrumente und Stimmen werden hinten angehängt. Instrumente ohne Stimmen werden beim Löschen der letzten Stimme automatisch entfernt (kein eigener Endpunkt).

---

## 10. folders – Mappen

Modul `FoldersModule`, Schemas `libs/shared/src/lib/folders/`. Rechte `folder.*` · **Ensemble der Mappe** (R-4).

### `GET /internal/v1/folders/ensemble-options`

Ensembles, in denen die Person Mappen anlegen darf (nicht paginiert). · N-15, R-4

- **Recht:** `folder.create` in mind. einem Ensemble
- **Response 200:** `{ "items": [{ "id": "ens-1", "name": "Hauptorchester", "depth": 0 }] }` (Baum-Reihenfolge, siehe [Ensemble-Auswahl](#ensemble-auswahl))

### `GET /internal/v1/folders/folder-list`

Mappen aller Ensembles mit `folder.view`, mit Schalter „in Mein Bereich anzeigen“. · N-15

- **Recht:** `folder.view` · Ensemble (Liste gefiltert auf diese Ensembles)
- **Query:** `cursor`, `limit`, `ensembleId`, `q`, `editable` (`true`: nur Mappen aus Ensembles mit `folder.edit`, für „Zu Mappe hinzufügen“)
- **Response 200:** `{ "items": [{ "id": "fld-1", "name": "Marschbuch", "ensemble": { "id": "ens-1", "name": "Hauptorchester" }, "showInMyArea": true, "scoreCount": 48 }], "nextCursor": null }`

### `GET /internal/v1/folders/folders/{folderId}/details`

Kopf „Mappe bearbeiten“. · N-15

- **Recht:** `folder.view` · Ensemble der Mappe · **Path:** `folderId`
- **Response 200:** `{ "id": "fld-1", "name": "Marschbuch", "ensemble": { "id": "ens-1", "name": "Hauptorchester" }, "showInMyArea": true, "scoreCount": 48, "updatedAt": "2026-11-10T12:00:00Z" }`
- **Fehler:** `404 not-found`

### `GET /internal/v1/folders/folders/{folderId}/entries`

Stücke der Mappe mit Nummer, natürlich sortiert (`2` < `10` < `10a`). · N-5

- **Recht:** `folder.view` · Ensemble der Mappe · **Path:** `folderId` · **Query:** `cursor`, `limit`, `q`
- **Response 200:** `{ "items": [{ "scoreId": "score-7", "number": "12", "title": "Böhmischer Traum", "composer": "Norbert Gälle" }], "nextCursor": null }`

### `GET /internal/v1/folders/folders/{folderId}/score-candidates`

Stücksuche zum Hinzufügen, mit Vorschlag für die nächste Nummer. · N-5

- **Recht:** `folder.edit` · Ensemble der Mappe · **Path:** `folderId` · **Query:** `q` (Pflicht), `cursor`, `limit`
- **Response 200:** `{ "items": [{ "id": "score-9", "title": "Alte Kameraden", "composer": "Carl Teike", "alreadyContained": false }], "nextCursor": null, "suggestedNumber": "49" }`

### `POST /internal/v1/folders/folders/create`

- **Zweck:** Mappe in einem Ensemble anlegen. · N-15
- **Recht:** `folder.create` · Ensemble aus `body.ensembleId`
- **Body:** `{ "ensembleId": "ens-1", "name": "Konzertmappe 2027", "showInMyArea": false }`
- **Response 201:** `{ "id": "fld-2" }` · **Fehler:** `404 not-found` (Ensemble), `409 name-taken` (gleicher Name im Ensemble)

### `POST /internal/v1/folders/folders/{folderId}/rename`

- **Zweck:** Mappe umbenennen. · N-15
- **Recht:** `folder.edit` · Ensemble der Mappe · **Body:** `{ "name": "Konzertmappe Frühjahr" }`
- **Response:** `204` · **Fehler:** `404 not-found`, `409 name-taken`

### `POST /internal/v1/folders/folders/{folderId}/set-visibility`

- **Zweck:** Schalter „in Mein Bereich anzeigen“. · N-15, R-2
- **Recht:** `folder.edit` · Ensemble der Mappe · **Body:** `{ "showInMyArea": true }`
- **Response:** `204` · **Fehler:** `404 not-found`

### `POST /internal/v1/folders/folders/{folderId}/add-score`

- **Zweck:** Stück mit Nummer in die Mappe aufnehmen. · N-5
- **Recht:** `folder.edit` · Ensemble der Mappe · **Body:** `{ "scoreId": "score-9", "number": "49" }`
- **Response:** `204` · **Fehler:** `404 not-found`, `409 conflict` (Stück schon enthalten), `409 name-taken` (Nummer vergeben)

### `GET /internal/v1/folders/folders/{folderId}/numbering`

- **Zweck:** Vorschau der Nummernvergabe für „Zu Mappe hinzufügen“. · N-5
- **Recht:** `folder.edit` · Ensemble der Mappe · **Query:** `scoreId` (wiederholbar, höchstens 100)
- **Response 200:** `{ "startNumber": "13", "takenNumbers": ["1", "2", "12"], "containedScoreIds": ["score-4"] }`
  - `startNumber`: höchste rein numerische Nummer + 1 (ohne Einträge `1`).
  - `takenNumbers`: Nummern ohne Zusatz; nur sie kollidieren mit automatisch vergebenen Nummern.
  - `containedScoreIds`: welche der angefragten Stücke schon in der Mappe sind.
- **Fehler:** `403 forbidden`, `404 not-found`

### `POST /internal/v1/folders/folders/{folderId}/add-scores`

- **Zweck:** Mehrere Stücke auf einmal in die Mappe aufnehmen, Nummern automatisch fortlaufend. · N-5, N-15
- **Recht:** `folder.edit` · Ensemble der Mappe
- **Body:** `{ "startNumber": "20", "entries": [{ "scoreId": "score-1" }, { "scoreId": "score-2", "number": "7", "numberSuffix": "a" }] }`
  - `entries`: 1–100 Stücke in Vergabereihenfolge (die Sortierung der Stückliste). `number` nur für von Hand gesetzte Nummern; `numberSuffix` nur zusammen mit `number`.
  - `startNumber` optional, nur Ziffern; sonst wie `numbering.startNumber`.
- **Vergabe:** In einer Transaktion mit gesperrter Mappe (`FOR UPDATE`): enthaltene Stücke werden übersprungen, von Hand gesetzte Nummern übernommen, alle übrigen bekommen ab der Startnummer die nächsten freien Nummern (an belegten und von Hand gesetzten vorbei). Dieselbe Funktion (`nextFolderNumbers`) rechnet die Vorschau im Dialog; ohne parallele Änderung stimmt das Ergebnis mit ihr überein.
- **Response 200:** `{ "added": [{ "scoreId": "score-1", "number": "20" }, { "scoreId": "score-2", "number": "7a" }], "skipped": ["score-4"] }`
- **Fehler:** `400 validation-failed` (`/body/entries/<i>/number` `taken`: Nummer schon belegt oder doppelt; `/body/entries/<i>/scoreId` `duplicate`), `403 forbidden`, `404 not-found` (Mappe oder Stück), `409 name-taken` (Rückfall, wenn eine parallele Änderung dieselbe Nummer belegt hat). Bei einem Fehler wird nichts geschrieben.

### `POST /internal/v1/folders/folders/{folderId}/set-score-number`

- **Zweck:** Nummer eines Stücks in der Mappe ändern. · N-5
- **Recht:** `folder.edit` · Ensemble der Mappe · **Body:** `{ "scoreId": "score-9", "number": "12a" }`
- **Response:** `204` · **Fehler:** `404 not-found`, `409 name-taken`

### `POST /internal/v1/folders/folders/{folderId}/remove-score`

- **Zweck:** Stück aus der Mappe nehmen. · N-5
- **Recht:** `folder.edit` · Ensemble der Mappe · **Body:** `{ "scoreId": "score-9" }`
- **Response:** `204` · **Fehler:** `404 not-found`

### `POST /internal/v1/folders/folders/{folderId}/delete`

- **Zweck:** Mappe löschen (Stücke bleiben). · N-15
- **Recht:** `folder.delete` · Ensemble der Mappe · **Body:** keiner
- **Response:** `204` · **Fehler:** `404 not-found`

---

## 11. events – Events

Modul `EventsModule`, Schemas `libs/shared/src/lib/events/`. Rechte `event.*` · **Ensemble des Events** (R-4; Vorstand und Notenwart:in).

### `GET /internal/v1/events/ensemble-options`

- **Zweck:** Ensembles, in denen die Person Events anlegen darf (nicht paginiert). · N-15
- **Recht:** `event.create` in mind. einem Ensemble
- **Response 200:** `{ "items": [{ "id": "ens-1", "name": "Hauptorchester", "depth": 0 }] }`

### `GET /internal/v1/events/event-list`

Events je Ensemble, Tab Kommende/Vergangene. · N-15, N-16

- **Recht:** `event.view` · Ensemble (gefiltert)
- **Query:** `cursor`, `limit`, `period` (`upcoming` Standard | `past`), `ensembleId`, `q`
- **Response 200:** `{ "items": [{ "id": "evt-3", "name": "Frühjahrskonzert", "date": "2027-03-20", "ensemble": { "id": "ens-1", "name": "Hauptorchester" }, "showInMyArea": true, "scoreCount": 14 }], "nextCursor": null }`

### `GET /internal/v1/events/events/{eventId}/details`

- **Zweck:** Kopf „Event bearbeiten“. · N-15, N-16
- **Recht:** `event.view` · Ensemble des Events · **Path:** `eventId`
- **Response 200:** `{ "id": "evt-3", "name": "Frühjahrskonzert", "date": "2027-03-20", "ensemble": { "id": "ens-1", "name": "Hauptorchester" }, "showInMyArea": true, "updatedAt": "2026-11-10T12:00:00Z" }`
- **Fehler:** `404 not-found`

### `GET /internal/v1/events/events/{eventId}/setlist`

- **Zweck:** Setlist in Spielreihenfolge. · N-16
- **Recht:** `event.view` · Ensemble des Events · **Query:** `cursor`, `limit`
- **Response 200:** `{ "items": [{ "position": 1, "scoreId": "score-9", "title": "Alte Kameraden", "composer": "Carl Teike" }], "nextCursor": null }`

### `GET /internal/v1/events/events/{eventId}/score-candidates`

- **Zweck:** Stücksuche zum Hinzufügen zur Setlist. · N-16
- **Recht:** `event.edit` · Ensemble des Events · **Query:** `q` (Pflicht), `cursor`, `limit`
- **Response 200:** `{ "items": [{ "id": "score-7", "title": "Böhmischer Traum", "composer": "Norbert Gälle", "alreadyContained": true }], "nextCursor": null }`

### `POST /internal/v1/events/events/create`

- **Zweck:** Event anlegen. · N-15, N-16
- **Recht:** `event.create` · Ensemble aus `body.ensembleId`
- **Body:** `{ "ensembleId": "ens-1", "name": "Frühjahrskonzert", "date": "2027-03-20", "showInMyArea": false }`
- **Response 201:** `{ "id": "evt-3" }` · **Fehler:** `404 not-found`

### `POST /internal/v1/events/events/{eventId}/update-details`

- **Zweck:** Name und Datum ändern. · N-16
- **Recht:** `event.edit` · Ensemble des Events · **Body:** `{ "name": "Frühjahrskonzert 2027", "date": "2027-03-21" }`
- **Response:** `204` · **Fehler:** `404 not-found`

### `POST /internal/v1/events/events/{eventId}/set-visibility`

- **Zweck:** Schalter „in Mein Bereich anzeigen“. · N-15
- **Recht:** `event.edit` · Ensemble des Events · **Body:** `{ "showInMyArea": true }`
- **Response:** `204` · **Fehler:** `404 not-found`

### `POST /internal/v1/events/events/{eventId}/set-setlist`

Gesamte Setlist in neuer Reihenfolge setzen (Ergebnis von Drag & Drop oder Tastatur-Alternative). · N-16

- **Recht:** `event.edit` · Ensemble des Events
- **Body:** `{ "scoreIds": ["score-9", "score-7", "score-12"] }` (max. 200, jedes Stück einmal)
- **Response:** `204` · **Fehler:** `404 not-found` (Stück), `400 validation-failed` (Doppelte)

### `POST /internal/v1/events/events/{eventId}/delete`

- **Zweck:** Event löschen. · N-15
- **Recht:** `event.delete` · Ensemble des Events
- **Response:** `204` · **Fehler:** `404 not-found`

---

## 12. tags – Vereins-Tags

Modul `TagsModule`, Schemas `libs/shared/src/lib/tags/`. Rechte `tag.*` · Ensemble (mind. eines) (R-4). Die Zuordnung zu Stücken läuft über `scores/…/update-details` (`tagIds`).

### `GET /internal/v1/tags/club-tag-list`

- **Zweck:** Vereins-Tags nach Name mit Anzahl Stücke. · N-17
- **Recht:** `tag.view` · **Query:** `cursor`, `limit`, `q`
- **Response 200:** `{ "items": [{ "id": "tag-1", "name": "Weihnachten", "scoreCount": 12 }], "nextCursor": null }`

### `POST /internal/v1/tags/club-tags/create`

- **Zweck:** Vereins-Tag anlegen. · N-17
- **Recht:** `tag.create` · **Body:** `{ "name": "Kirche" }`
- **Response 201:** `{ "id": "tag-3" }` · **Fehler:** `409 name-taken`

### `POST /internal/v1/tags/club-tags/{tagId}/rename`

- **Zweck:** Vereins-Tag umbenennen. · N-17
- **Recht:** `tag.edit` · **Body:** `{ "name": "Kirchenmusik" }`
- **Response:** `204` · **Fehler:** `404 not-found`, `409 name-taken`

### `POST /internal/v1/tags/club-tags/{tagId}/delete`

- **Zweck:** Vereins-Tag samt Zuordnungen löschen. · N-17
- **Recht:** `tag.delete`
- **Response:** `204` · **Fehler:** `404 not-found`

---

## 13. print – Drucken

Modul `PrintModule`, Schemas `libs/shared/src/lib/print/`. **Recht: Mitglied, kein eigenes Recht** (D-7). Druckbar ist alles aus Mein Bereich (R-2) und zusätzlich jedes Stück mit `score.view`, jede Mappe mit `folder.view` und jedes Event mit `event.view` in dessen Ensemble, auch wenn es nicht für Mein Bereich freigegeben ist (F-9). Der lokale Druckservice ist nicht Teil der API (D-4). Jeder Druck beginnt mit einem Druckauftrag (`POST print/print-job`); dessen Stücke holt der Browser einzeln und druckt sie selbst (D-2), oder er gibt das Token an den Druckservice auf `localhost`, der die Stücke selbst lädt (D-3).

Gemeinsame Query (`printQuerySchema`):

| Parameter | Bedeutung |
| --- | --- |
| `scope` | `score` \| `folder` \| `event` \| `selection` (Pflicht) |
| `scoreId` / `folderId` / `eventId` | Pflicht passend zu `scope`; bei `selection` optional als Kontext für Nummern/Reihenfolge |
| `scoreIds` | wiederholbar, Pflicht bei `selection` (max. 200) |
| `voiceId` | wiederholbar, Stimmen-Kontext (M-2); bei `voiceSet=lineup` ignoriert |
| `substitutes` | `fallback` (Standard) \| `all` \| `none` (M-3) |
| `layout` | `standard` (Standard) \| `march` – Marschbuch: zwei Karten je A4-Blatt (D-8) |
| `voiceSet` | `chosen` (Standard, gewählte Stimmen) \| `lineup` – kompletter Satz: alle Stimmen der Besetzung mit ihren Exemplaren (D-9) |
| `ensembleId` | nur bei `voiceSet=lineup` ohne Mappe/Event: Ensemble, dessen Besetzung und Druckregeln gelten; ohne Angabe das Standard-Ensemble, sonst das Hauptensemble |
| `copies` | wiederholbar, `<voiceId>:<n>` mit `n` 0…`MAX_PRINT_COPIES` (20): Exemplare je Stimme nur für diesen Druck, `0` lässt die Stimme aus (D-9) |

### `GET /internal/v1/print/print-plan`

Inhalt des Druckdialogs: Seitenzahl, Weg (Browser oder Druckservice), angewandte Druckregeln, Dokumente, Fehlendes. · D-1, D-2, D-3, D-6, M-7

Einseitig oder beidseitig fragt VM-Web nicht je Auftrag ab: Es gelten die Druckregeln des Ensembles der Mappe bzw. des Events, sonst die des Hauptensembles (siehe [Druckregeln](#druckregeln-s-2-d-6)). Jedes Stück wird als eigenes PDF und eigener Druckauftrag gedruckt und beginnt so von selbst auf einem neuen Blatt; Leerseiten fügt VM-Web nicht mehr ein. `sheets` ist bei `duplex` die halbe Seitenzahl (aufgerundet), sonst die Seitenzahl; `totalPages` ist die Summe der Seiten.

- **Recht:** Mitglied
- **Query:** siehe oben
- **Response 200:**

```json
{
  "totalPages": 62,
  "pageLimit": 5,
  "route": "print-service",
  "layout": "standard",
  "march": null,
  "rules": { "source": { "id": "ens-1", "name": "Hauptorchester" }, "items": [{ "fromPages": 1, "mode": "simplex", "paper": "a4" }, { "fromPages": 2, "mode": "duplex", "paper": "a4" }] },
  "lineup": null,
  "canEditSetup": true,
  "setupEnsembleId": "ens-1",
  "documents": [
    { "scoreId": "score-9", "number": "1", "title": "Alte Kameraden", "voice": { "id": "v-tp1", "name": "Trompete 1 in B", "instrumentId": "i-tp" }, "kind": "own", "pages": 1, "mode": "simplex", "paper": "a4", "sheets": 1, "cards": 1, "copies": 1 }
  ],
  "missing": [{ "scoreId": "score-12", "number": "12", "title": "Florentiner Marsch", "voice": { "id": "v-tp1", "name": "Trompete 1 in B", "instrumentId": "i-tp" } }]
}
```

`missing` nennt jede gewählte Stimme, für die zu einem Stück weder ein eigenes Blatt noch eine Ersatzstimme gedruckt wird (je Stück und Stimme, M-3).

Bei `layout=march` (D-8) ist `march` gesetzt: `{ "cards": 31, "sheets": 16, "blocks": 2, "card": { "widthMm": 175, "heightMm": 125 } }`. Jede Notenseite ist eine eigene Karte (`cards` je Dokument = Seitenzahl), gedruckt wird immer einseitig (`mode: simplex`) auf A4; die Druckregeln gelten dafür nicht. `totalPages` zählt dann die Ausgabeseiten (= Blätter); daran hängt der Weg (D-2).

Bei `voiceSet=lineup` (D-9) gilt die Besetzung des Ensembles der Mappe bzw. des Events, sonst des Ensembles aus `ensembleId`, sonst des Standard-Ensembles (unbekannt oder archiviert: `404`). Dasselbe Ensemble bestimmt die Druckregeln. Je Stück kommt jede Besetzungsstimme mit mindestens einem Exemplar in Reihenfolge der Besetzung: das eigene Blatt, sonst (außer bei `substitutes=none`) die erste vorhandene Ersatzstimme – auch wenn diese mehrere Stimmen vertritt; ohne beides steht die Stimme in `missing`. `copies` je Dokument kommt aus der Besetzung, überschrieben durch die Query. `lineup` nennt das Ensemble und die gespeicherten Exemplare je Stimme: `{ "ensemble": { "id": "ens-1", "name": "Hauptorchester" }, "voices": [{ "voice": { … }, "copies": 2 }] }`; sonst `null`. `totalPages` zählt Seiten × Exemplare. Beim Marschbuch wird jedes Exemplar zu eigenen Karten.

`setupEnsembleId` ist das Ensemble, dessen Regeln der Druckdialog zum Bearbeiten verlinkt (Ensemble der Mappe bzw. des Events, sonst das Hauptensemble). `canEditSetup` ist `true`, wenn die Person dort `ensemble.edit` oder `ensemble.print-setup` hat.

- **Fehler:** `404 not-found` (Mappe/Event/Stück unsichtbar)

### `POST /internal/v1/print/print-job`

Legt einen Druckauftrag an und gibt ein Token für das Laden der Stücke zurück. · D-1, D-2, D-3, D-6

- **Recht:** Mitglied (Sichtbarkeit wie beim Plan) · **Body:** `printJobBodySchema`, gleiche Felder wie die Query oben
- **Response 200:**

```json
{
  "token": "q3V…43 Zeichen base64url",
  "layout": "standard",
  "expiresAt": "2026-12-15T10:30:00.000Z",
  "documents": [
    { "kind": "piece", "index": 0, "scoreId": "score-9", "number": "1", "title": "Alte Kameraden", "voice": { "id": "v-tp1", "name": "Trompete 1 in B", "instrumentId": "i-tp" }, "pages": 1, "mode": "simplex", "paper": "a4", "copies": 1 }
  ]
}
```

- Bei `layout=march` ist jedes Dokument ein Schneidestapel (D-8): `{ "kind": "march-block", "index": 0, "block": 1, "firstSheet": 1, "lastSheet": 10, "cards": 20, "pages": 10, "mode": "simplex", "paper": "a4", "copies": 1 }`. Die Karten laufen fortlaufend über alle Stücke, eine Karte je Notenseite; je Stapel (höchstens `MARCH_BLOCK_SHEETS` = 10 Blätter) gilt Cut & Stack.
- Das Token sind 32 Zufallsbytes. Die API speichert nur seinen SHA-256-Hash im Cache (`print-job:<hash>`) zusammen mit Person, Dateien und Druckart je Stück. Es gilt 30 Minuten und verlängert sich mit jedem geladenen Stück.
- `copies` je Stück ist die Zahl der Exemplare (D-9). Der Druckservice gibt sie an CUPS weiter (`-n`); im Browser stellt die Person sie im Druckdialog ein, das PDF enthält jedes Stück nur einmal.
- **Fehler:** `404 not-found` (nichts zu drucken oder unsichtbar), `413 print-too-large` (mehr als `PRINT_MAX_PAGES` = 500 Seiten, Seiten × Exemplare)

### `GET /internal/v1/print/print-job/{token}/documents/{index}` 📄 🎫

Ein Stück des Druckauftrags als druckfertiges PDF auf dem Papier seiner Druckregel (A4 oder A3), jede Seite in die 5-mm-Ränder eingepasst, Querformat quer, ohne Leerseiten. · D-1, D-3, D-6

- **Recht:** `@RequirePrintToken()` – keine Sitzung, das Token im Pfad ist die Berechtigung. Der Druckservice ruft den Endpunkt ohne Cookie auf.
- **Marschbuch (D-8):** Ein Stapel als A4-Hochformat-PDF, eine Seite je Blatt, je Blatt zwei Zellen im Kartenmaß (175 × 125 mm), als Block zentriert, in der Mitte aneinanderstoßend. Jede Notenseite wird ganz in die Zelle minus 3 mm Innenrand eingepasst (`placeInBox`). Schnittmarken: 5 mm, 0,3 pt, 2 mm Abstand vom Block. Immer einseitig: `VMWeb-Print-Sides: one-sided`, `VMWeb-Print-Media: A4`, Dateiname `marschbuch-<erstes>-<letztes Blatt>.pdf`; die 200-MB-Grenze gilt für die Summe der Quelldateien des Stapels.
- **Response 200:** `application/pdf`, `Content-Disposition: inline; filename="1 – Alte Kameraden – Trompete 1 in B.pdf"`, `Cache-Control: no-store`, `VMWeb-Print-Sides: one-sided | two-sided-long-edge | two-sided-short-edge` (kurze Kante, wenn die Mehrzahl der Seiten quer ist), `VMWeb-Print-Media: A4 | A3`
- Höchstens zwei Stücke werden gleichzeitig aufbereitet; ein drittes bekommt `503 print-busy`, der Druckservice versucht es dann erneut.
- **Fehler:** `400 validation-failed` (Token-Format), `404 not-found` (Token unbekannt oder abgelaufen, Index außerhalb), `413 print-too-large` (Datei über 200 MB), `503 print-busy`

### `POST /internal/v1/print/print-job/{token}/close`

Beendet einen Druckauftrag vorzeitig, wenn der Browser alle Stücke geladen hat. · D-2

- **Recht:** Mitglied; nur die Person, die den Auftrag angelegt hat (sonst `404`). Ein unbekanntes oder abgelaufenes Token ist kein Fehler.
- **Response:** `204` · **Fehler:** `404 not-found`

### `GET /internal/v1/print/setup-ensembles`

Ensembles, deren Druckregeln die Person pflegen darf, für die Seite „Druck & Besetzung“. · D-6, S-2

- **Recht:** Mitglied; mit Admin-Kennzeichen oder `ensemble.edit` alle aktiven Ensembles, sonst die mit `ensemble.print-setup`
- **Response 200:** `{ "items": [{ "id": "ens-1", "name": "Hauptorchester" }] }`, nach Name sortiert, ohne archivierte

---

## 14. system – Systemverwaltung

Modul `SystemModule`, Schemas `libs/shared/src/lib/system/`. Systemrechte gelten **vereinsweit** (R-4).

### Benutzer (S-1, A-5, R-1, R-6)

#### `GET /internal/v1/system/user-table`

Benutzerliste mit Ensembles & Rollen, Stimmen, Status, letzter Anmeldung. · S-1

- **Recht:** `user.view` · Verein
- **Query:** `cursor`, `limit`, `q` (Name/E-Mail), `status` (`active`|`blocked`), `ensembleId`
- **Response 200:**

```json
{ "items": [{
  "id": "u-5", "name": "Sam Muster", "email": "sam@example.org", "pictureUrl": null,
  "memberships": [{ "ensemble": { "id": "ens-1", "name": "Hauptorchester" }, "role": { "id": "role-mus", "name": "Musiker:in" } }],
  "voices": [{ "id": "v-cl1", "name": "Klarinette 1 in B", "instrumentId": "i-cl" }],
  "status": "active", "isAdmin": false, "lastLoginAt": "2026-11-14T17:00:00Z"
}], "nextCursor": null }
```

#### `GET /internal/v1/system/user-assignment-options`

- **Zweck:** Auswahlwerte der Benutzerseite: Ensembles (Baum-Reihenfolge) und Rollen (nicht paginiert). Enthält nur Ensembles, in denen der Aufrufer Mitgliedschaften vergeben darf – die eigenen samt Nachfahren, beim Admin-Kennzeichen alle. Für die Elternauswahl im Ensemble-Baum dient `system/ensemble-options`. · S-1, R-1
- **Recht:** `user.edit` · Verein
- **Response 200:** `{ "ensembles": [{ "id": "ens-root", "name": "Verein", "depth": 0 }, { "id": "ens-1", "name": "Hauptorchester", "depth": 1 }], "roles": [{ "id": "role-mus", "name": "Musiker:in" }, { "id": "role-admin", "name": "Vereinsverwaltung" }] }`

#### `GET /internal/v1/system/users/{userId}/details`

- **Zweck:** Benutzerseite. · S-1, A-5
- **Recht:** `user.view` · Verein · **Path:** `userId`
- **Response 200:** wie Tabellenzeile plus `"createdAt": "2026-11-01T10:00:00Z", "canBeDemoted": true`
- **Fehler:** `404 not-found`

#### `POST /internal/v1/system/users/{userId}/set-membership`

- **Zweck:** Rolle in einem Ensemble zuweisen bzw. Mitgliedschaft anlegen. · S-1, R-1
- **Recht:** `user.edit` · Verein, und `ensembleId` muss im eigenen Bereich liegen (eigene Mitgliedschaften samt Nachfahren)
- **Body:** `{ "ensembleId": "ens-2", "roleId": "role-lib" }`
- **Response:** `204` · **Fehler:** `403 forbidden` (Ensemble außerhalb des eigenen Bereichs), `404 not-found`

#### `POST /internal/v1/system/users/{userId}/remove-membership`

- **Zweck:** Mitgliedschaft in einem Ensemble beenden. · R-1
- **Recht:** `user.edit` · Verein · **Body:** `{ "ensembleId": "ens-2" }`
- **Response:** `204` · **Fehler:** `404 not-found`

#### `POST /internal/v1/system/users/{userId}/set-voices`

- **Zweck:** Profilstimmen vorbelegen. · S-1, M-1
- **Recht:** `user.edit` · Verein · **Body:** `{ "voiceIds": ["v-cl1"] }`
- **Response:** `204` · **Fehler:** `404 not-found`

#### `POST /internal/v1/system/users/{userId}/block`

- **Zweck:** Konto sperren, laufende Sitzungen enden. · A-5
- **Recht:** `user.edit` · Verein · **Body:** keiner
- **Response:** `204` · **Fehler:** `404 not-found`, `409 last-admin` (letzter aktiver Systemadmin oder man selbst)

#### `POST /internal/v1/system/users/{userId}/unblock`

- **Zweck:** Sperre aufheben. · A-5
- **Recht:** `user.edit` · Verein
- **Response:** `204` · **Fehler:** `404 not-found`

#### `POST /internal/v1/system/users/{userId}/set-admin`

- **Zweck:** Admin-Kennzeichen setzen/entfernen. · R-6
- **Recht:** **Admin**
- **Body:** `{ "isAdmin": true }`
- **Response:** `204` · **Fehler:** `404 not-found`, `409 last-admin`

#### `POST /internal/v1/system/users/{userId}/delete`

- **Zweck:** Konto löschen inkl. persönlicher Daten (Profilstimmen, persönliche Tags). Uploads und Blätter bleiben ohne Namen: Verweise wie `uploadedBy` werden `null`, das Frontend zeigt dafür „Gelöschte:r Benutzer:in“ (i18n). · NFA Datenschutz, F-15
- **Recht:** `user.delete` · Verein
- **Response:** `204` · **Fehler:** `404 not-found`, `409 last-admin`

### Ensembles (S-2, N-4, N-8)

#### `GET /internal/v1/system/ensemble-list`

- **Zweck:** Ensemble-Baum in Vorordnung (Eltern vor Kindern, Geschwister nach Name) mit Mitglieder- und Besetzungszahl. Der Cursor ist hier die Position im Baum (die Liste ist klein und wird je Anfrage ganz berechnet). · S-2, F-3
- **Recht:** `ensemble.view` · Verein (ganzer Baum), oder `member.view` · mindestens ein Ensemble: dann nur die Ensembles, deren Mitglieder die Person sehen darf, mit `depth` und `parentId` innerhalb dieser Auswahl; sonst `403 forbidden` · **Query:** `cursor`, `limit`, `includeArchived` (`false`)
- **Response 200:** `{ "items": [
  { "id": "ens-root", "name": "Musikzug Beispielstadt", "parentId": null, "depth": 0, "isRoot": true, "archived": false, "isDefault": false, "memberCount": 2, "lineupSize": 0 },
  { "id": "ens-1", "name": "Hauptorchester", "parentId": "ens-root", "depth": 1, "isRoot": false, "archived": false, "isDefault": true, "memberCount": 54, "lineupSize": 24 }
], "nextCursor": null }`

#### `GET /internal/v1/system/ensemble-options`

- **Zweck:** Alle aktiven Ensembles in Baum-Reihenfolge, nicht paginiert – Elternauswahl beim Anlegen und Verschieben. Anders als `system/user-assignment-options` ungefiltert, weil der neue Elternteil außerhalb des eigenen Bereichs liegen darf. · S-2, F-3
- **Recht:** `ensemble.view` · Verein
- **Response 200:** `{ "items": [{ "id": "ens-root", "name": "Musikzug Beispielstadt", "depth": 0 }, { "id": "ens-1", "name": "Hauptorchester", "depth": 1 }] }`

#### `GET /internal/v1/system/ensembles/{ensembleId}/details`

- **Zweck:** Stammdaten des Ensembles. · S-2
- **Recht:** `ensemble.view` · Verein, oder `member.view` · dieses Ensemble
- **Response 200:** wie Listeneintrag plus `"createdAt": "…", "archivedAt": null`
- **Fehler:** `404 not-found`

#### `GET /internal/v1/system/ensembles/{ensembleId}/lineup`

- **Zweck:** Besetzung (Stimmenliste) in Reihenfolge mit Exemplaren je Stimme, nicht paginiert. · S-2, N-4, D-9
- **Recht:** `ensemble.view` (Verein) oder `ensemble.print-setup` im Ensemble
- **Response 200:** `{ "voices": [{ "id": "v-fl1", "name": "Flöte 1", "instrumentId": "i-fl", "copies": 2 }] }`

#### `GET /internal/v1/system/ensembles/{ensembleId}/members`

- **Zweck:** Mitglieder mit Rolle und Stimmen. · S-2, R-3, R-4
- **Recht:** `ensemble.view` · Verein, oder `member.view` · dieses Ensemble
- **Query:** `cursor`, `limit`, `q`
- **Response 200:** `{ "items": [{ "userId": "u-5", "name": "Sam Muster", "pictureUrl": null, "role": { "id": "role-mus", "name": "Musiker:in" }, "voices": [{ "id": "v-cl1", "name": "Klarinette 1 in B", "instrumentId": "i-cl" }] }], "nextCursor": null }`

#### `POST /internal/v1/system/ensembles/create`

- **Zweck:** Unter-Ensemble anlegen, optional mit Besetzung aus der Vorlage. · S-2, N-8, F-3
- **Recht:** `ensemble.create` · Verein; mit `applyLineupTemplate: true` zusätzlich `voice.create`, weil die Vorlage Stimmen anlegt · **Body:** `{ "name": "Jugendorchester", "parentId": "ens-root", "applyLineupTemplate": true }`
- **Response 201:** `{ "id": "ens-2" }` · **Fehler:** `403 forbidden` (Vorlage ohne `voice.create`), `404 not-found` (Eltern), `409 name-taken` (gleicher Name unter demselben Eltern-Ensemble)

#### `POST /internal/v1/system/ensembles/{ensembleId}/rename`

- **Zweck:** Ensemble umbenennen. · S-2
- **Recht:** `ensemble.edit` · Verein · **Body:** `{ "name": "Jugendblasorchester" }`
- **Response:** `204` · **Fehler:** `404 not-found`, `409 name-taken`

#### `POST /internal/v1/system/ensembles/{ensembleId}/set-parent`

- **Zweck:** Ensemble im Baum verschieben. · F-3
- **Recht:** `ensemble.edit` · Verein, und das **verschobene** Ensemble muss im eigenen Bereich liegen; der neue Elternteil darf außerhalb liegen
- **Body:** `{ "parentId": "ens-1" }`
- **Response:** `204` · **Fehler:** `403 forbidden` (verschobenes Ensemble außerhalb des eigenen Bereichs), `404 not-found`, `409 root-ensemble` (Wurzel), `409 invalid-hierarchy` (Ziel ist das Ensemble selbst oder ein Nachfahre)

#### `POST /internal/v1/system/ensembles/{ensembleId}/archive`

- **Zweck:** Ensemble archivieren (Inhalte verschwinden aus Mein Bereich und Auswahllisten, bleiben erhalten). · S-2
- **Recht:** `ensemble.edit` · Verein
- **Response:** `204` · **Fehler:** `404 not-found`, `409 root-ensemble`, `409 in-use` (ist Standard-Ensemble oder hat nicht archivierte Unter-Ensembles)

#### `POST /internal/v1/system/ensembles/{ensembleId}/unarchive`

- **Zweck:** Archivierung aufheben. · S-2
- **Recht:** `ensemble.edit` · Verein
- **Response:** `204` · **Fehler:** `404 not-found`

#### `POST /internal/v1/system/ensembles/{ensembleId}/set-lineup`

- **Zweck:** Besetzung setzen (geordnet), mit Exemplaren je Stimme (1…`MAX_LINEUP_COPIES` = 20). · S-2, N-4, D-9
- **Recht:** `ensemble.edit` (Verein) oder `ensemble.print-setup` im Ensemble · **Body:** `{ "voices": [{ "voiceId": "v-fl1", "copies": 2 }, { "voiceId": "v-ob", "copies": 1 }] }`
- **Response:** `204` · **Fehler:** `404 not-found`, `400 validation-failed` (Doppelte)

#### `POST /internal/v1/system/ensembles/{ensembleId}/apply-lineup-template`

- **Zweck:** Besetzungs-Vorlage erneut übernehmen: fehlende Instrumente/Stimmen anlegen, Besetzung ersetzen. · N-8
- **Recht:** `ensemble.edit` (Verein) oder `ensemble.print-setup` im Ensemble, zusätzlich immer `voice.create`, weil die Vorlage Instrumente und Stimmen vereinsweit anlegt. Ohne `voice.create` blendet das Frontend die Vorlage aus. · **Body:** keiner
- **Response 200:** `{ "createdInstruments": 0, "createdVoices": 2, "lineupSize": 24 }` · **Fehler:** `403 forbidden` (ohne `voice.create`), `404 not-found`

#### Druckregeln (S-2, D-6)

Je Ensemble eine geordnete Liste „ab `fromPages` Seiten → `simplex` (einseitig) | `duplex` (beidseitig) auf `paper` `a4` | `a3`“; eine Regel gilt bis zur nächsten. Die erste Regel beginnt bei 1 Seite. Fehlt `paper`, gilt `a4`. Die Wendekante bei `duplex` wählt die API je Stück: lange Kante für Hochformat, kurze für Querformat. Ensembles ohne eigene Regeln erben die des nächsten übergeordneten Ensembles mit Regeln (F-3), sonst gilt der mitgelieferte Standard `[{ "fromPages": 1, "mode": "simplex", "paper": "a4" }, { "fromPages": 2, "mode": "duplex", "paper": "a4" }]`. Schemas: `printRulesSchema`, `DEFAULT_PRINT_RULES`.

#### `GET /internal/v1/system/ensembles/{ensembleId}/print-rules`

- **Zweck:** Geltende Regeln, eigene oder geerbte. · S-2, D-6
- **Recht:** `ensemble.view` (Verein) oder `ensemble.print-setup` im Ensemble
- **Response 200:** `{ "rules": [{ "fromPages": 1, "mode": "simplex", "paper": "a4" }, { "fromPages": 2, "mode": "duplex", "paper": "a4" }], "own": false, "inheritedFrom": { "id": "ens-root", "name": "Verein" } }` (`inheritedFrom: null` = Standard) · **Fehler:** `404 not-found`

#### `POST /internal/v1/system/ensembles/{ensembleId}/set-print-rules`

- **Zweck:** Eigene Regeln setzen (ersetzt alle). · S-2, D-6
- **Recht:** `ensemble.edit` (Verein) oder `ensemble.print-setup` im Ensemble · **Body:** `{ "rules": [{ "fromPages": 1, "mode": "simplex", "paper": "a4" }, { "fromPages": 4, "mode": "duplex", "paper": "a3" }] }` (1–20 Regeln, Beginn bei 1, aufsteigend)
- **Response:** `204` · **Fehler:** `400 validation-failed`, `404 not-found`

#### `POST /internal/v1/system/ensembles/{ensembleId}/reset-print-rules`

- **Zweck:** Eigene Regeln entfernen; das Ensemble erbt wieder. · S-2, D-6
- **Recht:** `ensemble.edit` · Verein · **Body:** keiner
- **Response:** `204` · **Fehler:** `404 not-found`

### Rollen (S-3, R-3, R-5, R-7)

#### `GET /internal/v1/system/role-list`

- **Zweck:** Rollenliste mit Standardrollen. · S-3, R-5
- **Recht:** `role.view` · Verein · **Query:** `cursor`, `limit`
- **Response 200:** `{ "items": [{ "id": "role-lib", "defaultKey": "librarian", "name": "Notenwart:in", "hasClubPermissions": false, "modifiedFromDefault": false, "assignmentCount": 3 }], "nextCursor": null }`

#### `GET /internal/v1/system/permission-catalog`

- **Zweck:** Aufbau der Rechte-Matrix: je Modul die Zeilen, je Zeile nur die Aktionen, für die es ein Recht gibt (`PERMISSION_MODULES`), nur Codes. Jedes Recht steht genau einmal darin. · R-3, R-7
- **Recht:** `role.view` · Verein
- **Response 200:**

```json
{
  "actions": ["view", "create", "edit", "delete"],
  "modules": [
    { "module": "library", "rows": [{ "row": "sheet-approve", "scope": "any-ensemble", "cells": { "edit": "sheet.approve" } }] },
    { "module": "members", "rows": [{ "row": "member-settings", "scope": "club", "cells": { "view": "member.settings-read", "edit": "member.settings" } }] }
  ]
}
```

#### `GET /internal/v1/system/roles/{roleId}/details`

- **Zweck:** Rolle mit gesetzten Rechten für die Matrix. · S-3, R-7
- **Recht:** `role.view` · Verein
- **Response 200:** Listeneintrag plus `"permissions": ["score.view", "score.edit", "sheet.approve"]` · **Fehler:** `404 not-found`

#### `POST /internal/v1/system/roles/create`

- **Zweck:** Eigene Rolle anlegen. · R-3, S-3
- **Recht:** `role.create` · Verein
- **Body:** `{ "name": "Registerführung", "permissions": ["member.view"] }`
- **Response 201:** `{ "id": "role-5" }` · **Fehler:** `409 name-taken`

#### `POST /internal/v1/system/roles/{roleId}/rename`

- **Zweck:** Rolle umbenennen. · S-3
- **Recht:** `role.edit` · Verein · **Body:** `{ "name": "Notenarchiv" }`
- **Response:** `204` · **Fehler:** `404 not-found`, `409 name-taken`

#### `POST /internal/v1/system/roles/{roleId}/set-permissions`

- **Zweck:** Rechte der Rolle aus der Matrix setzen. · R-7, R-3
- **Recht:** `role.edit` · Verein · **Body:** `{ "permissions": ["score.view", "folder.view", "folder.edit"] }`
- **Response:** `204` · **Fehler:** `404 not-found`. Kein Aussperr-Schutz über Rollen: der Notfallzugang ist das Admin-Kennzeichen (R-6), das für die letzte aktive Person nicht entzogen werden kann.

#### `POST /internal/v1/system/roles/{roleId}/delete`

- **Zweck:** Rolle löschen, nur wenn nicht zugewiesen, nicht Standardrolle für neue Konten und nicht die Rolle `admin` (F-3). · S-3
- **Recht:** `role.delete` · Verein
- **Response:** `204` · **Fehler:** `404 not-found`, `409 in-use`

#### `POST /internal/v1/system/roles/{roleId}/reset-to-default`

- **Zweck:** Standardrolle auf Name und Rechte aus `roles.default.json` zurücksetzen. · R-5, S-3
- **Recht:** `role.edit` · Verein
- **Response:** `204` · **Fehler:** `404 not-found`, `409 not-default-role`

#### `POST /internal/v1/system/roles/reset-defaults`

- **Zweck:** Alle Standardrollen zurücksetzen und gelöschte neu anlegen; eigene Rollen bleiben. · R-5
- **Recht:** `role.edit` · Verein
- **Response 200:** `{ "reset": 4, "recreated": 0 }`

### Konfiguration (S-4, D-2, D-4)

#### `GET /internal/v1/system/config`

- **Zweck:** Alle Tabs der Konfigurationsseite außer „Eigene Felder“ (→ `scores/field-definitions`). OIDC-Daten kommen nur aus Umgebungsvariablen. · S-4
- **Recht:** `config.view` · Verein
- **Response 200:**

```json
{
  "club": { "clubName": "Musikzug Beispielstadt", "loginAutoRedirect": false, "logoUrl": "/internal/v1/auth/branding/logo", "loginBanner": null },
  "defaults": { "defaultEnsemble": { "id": "ens-1", "name": "Hauptorchester" }, "defaultRole": { "id": "role-mus", "name": "Musiker:in" } },
  "uploads": { "defaultImageMode": "original" },
  "warnings": ["default-role-has-club-permissions"]
}
```

`warnings` (B-1): `default-role-has-club-permissions`, solange die Standardrolle für neue Konten Vereinsrechte enthält (ab Werk `admin`). Das Frontend zeigt dafür einen Warn-Banner. Rollen mit Vereinsrechten sind in Rollenliste, Rollendetails und `default-options` über `hasClubPermissions` markiert.

#### `GET /internal/v1/system/config/default-options`

- **Zweck:** Auswahl für Standard-Ensemble und Standardrolle (nicht paginiert). · S-4, A-3
- **Recht:** `config.edit` · Verein
- **Response 200:** `{ "ensembles": [{ "id": "ens-1", "name": "Hauptorchester", "depth": 0 }], "roles": [{ "id": "role-mus", "name": "Musiker:in" }] }` (Ensembles in Baum-Reihenfolge)

#### `POST /internal/v1/system/config/update-club`

- **Zweck:** Tab „Verein & Anmeldung“. · S-4, A-2
- **Recht:** `config.edit` · Verein
- **Body:** `{ "clubName": "Musikzug Beispielstadt", "loginBanner": "Willkommen!", "loginAutoRedirect": true }` (Impressum und Datenschutz: `system/legal/update-settings`, S-7) (`loginBanner`: Klartext, max. 2000 Zeichen, F-12)
- **Response:** `204`

#### `POST /internal/v1/system/config/update-defaults`

- **Zweck:** Tab „Standardwerte“ für neue Konten. · S-4, A-3
- **Recht:** `config.edit` · Verein · **Body:** `{ "defaultEnsembleId": "ens-1", "defaultRoleId": "role-mus" }`
- **Response:** `204` · **Fehler:** `404 not-found`, `400 validation-failed` (archiviertes Ensemble)

#### `POST /internal/v1/system/config/update-uploads`

- **Zweck:** Tab „Uploads“: Vorgabe, wie Scans beim Hochladen und Prüfen gespeichert werden (`original`, `grayscale`, `bw`). Gilt nur für neue Uploads; vorhandene Noten werden nicht umgewandelt. · S-4, N-10, N-12
- **Recht:** `config.edit` · Verein · **Body:** `{ "defaultImageMode": "bw" }`
- **Response:** `204` · **Fehler:** `400 validation-failed`

#### `POST /internal/v1/system/config/upload-logo` 📤

- **Zweck:** Vereinslogo hochladen (ersetzt vorhandenes). · S-4, A-2
- **Recht:** `config.edit` · Verein
- **Content-Type:** `multipart/form-data`, Feld `file` (PNG, JPEG, SVG, WebP – am Inhalt erkannt, nicht an der Endung; quadratisch 1:1 in beliebiger Auflösung, 1 % Toleranz, Größe aus dem Bild-Header bzw. bei SVG aus `width`/`height` oder `viewBox`; max. 2 MB). SVG wird nicht umgeschrieben, sondern `auth/branding/logo` liefert jedes Logo mit `Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; sandbox` und `X-Content-Type-Options: nosniff` aus, damit Skripte in einem SVG nie laufen.
- **Response:** `204` · **Fehler:** `400 validation-failed` (`not_square`), `413 payload-too-large`, `415 unsupported-media-type`

#### `POST /internal/v1/system/config/remove-logo`

- **Zweck:** Vereinslogo entfernen. · S-4
- **Recht:** `config.edit` · Verein · **Body:** keiner
- **Response:** `204`

### Rechtliches: Impressum & Datenschutz (S-7)

Schemas `libs/shared/src/lib/legal/`, Routen `API_ROUTES.system.legal*` und `API_ROUTES.publicLegal`, Vorlagen unter `apps/api/defaults/legal/`.

**Ablösung der Links aus S-4:** `imprintUrl` und `privacyUrl` wandern aus `system/config` bzw. `config/update-club` in die Legal-Einstellungen (`mode: "link"`, `url`). Die Migration übernimmt vorhandene URLs als Modus `link`. `auth/login-page` liefert statt der beiden URLs die Felder `imprint` und `privacy` als `legalLinkSchema`, also `{ "kind": "external", "href": "https://…" }` oder `{ "kind": "internal", "href": "/impressum" }`. So verlinken Anmeldeseite, Footer und Benutzermenü ohne weitere Abfrage richtig.

**Gespeicherte Daten sind bewusst nachsichtig:** Jedes Feld darf `null` sein, damit Admins ein halb ausgefülltes Formular speichern können. Formatregeln (E-Mail, PLZ, kein Postfach …) greifen, sobald ein Wert da ist (`400 validation-failed`). Ob ein Dokument vollständig ist, prüft der Server getrennt. Er liefert die fehlenden Pflichtfelder als `missingFields` (Codes in `legalMissingFieldSchema`).

**Pflichtfelder für die Veröffentlichung:**

| Dokument | Pflicht |
| --- | --- |
| beide | `mode`; bei `link`: `url` |
| Impressum (`generated`) | `legalName`, mind. eine vertretungsberechtigte Person; Anschrift, `email` und `phone` **je einzeln** beim Verein oder bei mindestens einer Person (eine teilweise ausgefüllte Vereinsanschrift muss vollständig sein; bei `department`: Anschrift des Trägervereins, E-Mail/Telefon der Abteilung, Personen = Ansprechpartner der Abteilung, dazu `department.name`); bei `isRegistered`: `registerCourt`, `registerNumber`; ist `contentResponsible` gesetzt: Name und Anschrift |
| Datenschutz (`generated`) | Impressums-Pflichtfelder außer Register (Verantwortlicher); `hosting.operator` (`self` eigener Server, `rented` gemieteter Server mit eigener Software, `provider` Hoster betreibt alles), `hosting.serverCountry`; Name, Anschrift und `dpaConcluded` des Hosters sind freiwillig – ohne sie steht in der Erklärung ein allgemeiner Satz, ohne Vertrag kein Hinweis darauf, und die Warnung `hosting-without-dpa` erscheint (V-50); `identityServer.operator`, `identityServer.serverCountry`, bei `provider` Name und Anschrift; `serverLogRetentionDays`, `backupRetentionDays`, `state`; Aufsichtsbehörde des Landes ohne `TODO` in der mitgelieferten Liste; ist `dataProtectionOfficer` gesetzt: Name und Kontakt |

**Vorlagenversion:** Jede Vorlage trägt im Kopf `version` (Ganzzahl) und `date`. Beim ersten Speichern im Modus `generated` übernimmt der Server die mitgelieferte Version automatisch. Beim Übernehmen speichert er Version, Zeitpunkt **und den Vorlagentext selbst** in der Datenbank. Veröffentlicht wird immer aus diesem gespeicherten Text. Ein Update mit neuer Vorlage ändert deshalb nichts, bis Admins `accept-template-version` aufrufen.

**Aktive Module** (`LegalModule`-Registry, Reihenfolge = Reihenfolge in der Erklärung):
- `base` und `library` (Kern von VM-Web) sind immer aktiv.
- `print-service` ist immer aktiv: Ob jemand den Druckservice nutzt, entscheidet sich auf dem eigenen Rechner (D-4).
- `members` ist aktiv, sobald es mindestens ein Mitglied gibt; der Abschnitt „Mitgliederverwaltung“ beschreibt Daten, Rechtsgrundlagen, Einwilligungen, Protokoll, Auskunft und Aufbewahrung (V-26). Vorlage Version 2.
- `notifications` ist aktiv, sobald E-Mails zu Erstattungen hinausgehen können: E-Mail-Versand eingerichtet, Schalter `claimMails` an und mindestens ein Konto in der Buchhaltung (BU-19). Vorlage Version 5.

#### `GET /internal/v1/public/legal/imprint` 🌐 · `GET /internal/v1/public/legal/privacy` 🌐

- **Zweck:** Öffentliche Seiten `/impressum` und `/datenschutz`. · S-7
- **Recht:** Öffentlich. Neben dem Anmeldeablauf (`auth/*`) die einzigen Endpunkte ohne Sitzung.
- **Response 200** (Modus `generated`, vollständig):

```json
{
  "mode": "generated",
  "html": "<h1>Impressum</h1><h2>Angaben gemäß § 5 DDG</h2><p>Musikverein Harmonie Talheim e.V.<br>Hauptstraße 12<br>74388 Talheim</p>…",
  "asOf": "2026-11-24",
  "templateVersion": 1
}
```

  Modus `link`: `{ "mode": "link", "url": "https://musikverein-talheim.example/impressum" }`, das Frontend leitet sofort weiter. Nicht eingerichtet oder unvollständig: `{ "mode": "unavailable" }`, die Seite zeigt einen neutralen Hinweis.
- `asOf` („Stand“) ist das Datum der letzten Änderung von Daten oder übernommener Vorlage. `html` wird auf dem Server gerendert und bereinigt.
- **Header:** `Cache-Control: public, no-cache` und schwaches `ETag` (von Express): Browser und Proxys dürfen speichern, fragen aber jedes Mal nach und bekommen `304`, wenn sich nichts geändert hat. So ist eine Änderung sofort sichtbar.
- **Fehler:** keine; auch eine frische Installation liefert `unavailable`.

#### `GET /internal/v1/system/legal/settings`

- **Zweck:** Tab „Rechtliches“ der Konfiguration. · S-7
- **Recht:** `config.view` · Verein
- **Response 200:**

```json
{
  "imprint": {
    "mode": "generated", "url": null, "status": "published", "missingFields": [],
    "template": { "acceptedVersion": 1, "acceptedAt": "2026-11-24T10:12:00Z", "availableVersion": 1, "availableDate": "2026-11-24", "updateAvailable": false }
  },
  "privacy": {
    "mode": "generated", "url": null, "status": "incomplete",
    "missingFields": ["privacy.hosting.dpaConcluded", "privacy.backupRetentionDays"],
    "template": { "acceptedVersion": 1, "acceptedAt": "2026-11-24T10:12:00Z", "availableVersion": 2, "availableDate": "2027-03-01", "updateAvailable": true }
  },
  "imprintData": {
    "legalName": "Musikverein Harmonie Talheim e.V.",
    "address": { "street": "Hauptstraße 12", "postalCode": "74388", "city": "Talheim" },
    "representatives": [
      { "name": "Sandra Kessler", "role": "1. Vorsitzende", "address": { "street": "Lindenweg 3", "postalCode": "74388", "city": "Talheim" }, "email": "sandra.kessler@mv-talheim.example", "phone": "+49 7133 222333" },
      { "name": "Jonas Weber", "role": "2. Vorsitzender", "address": null, "email": null, "phone": null }
    ],
    "email": "vorstand@mv-talheim.example",
    "phone": "+49 7133 123456",
    "isRegistered": true,
    "registerCourt": "Amtsgericht Stuttgart",
    "registerNumber": "VR 123456",
    "vatId": null,
    "contentResponsible": null,
    "department": null
  },
  "privacyData": {
    "dataProtectionOfficer": null,
    "hosting": { "operator": "provider", "provider": { "name": "Beispiel Hosting GmbH", "address": "Serverweg 1, 90402 Nürnberg" }, "serverCountry": "DE", "dpaConcluded": null },
    "identityServer": { "operator": "self", "provider": null, "serverCountry": "DE" },
    "serverLogRetentionDays": 14,
    "backupRetentionDays": null,
    "state": "BW",
    "additionalText": null
  },
  "activeModules": ["base", "library", "print-service"],
  "warnings": [],
  "updatedAt": "2026-11-24T10:12:00Z"
}
```

`imprintData.department` ist gesetzt, wenn der Verein eine Abteilung eines Trägervereins ist; dann beschreiben `legalName`, `address`, `representatives` und der Register den Trägerverein:

```json
"department": {
  "name": "Musikzug Schloß Neuhaus",
  "email": "vorstand@musikzug.example",
  "phone": null,
  "contacts": [{ "name": "<Name>", "role": "Vorsitzender", "address": { "street": "<Straße>", "postalCode": "<PLZ>", "city": "<Ort>" }, "email": "vorstand@musikzug.example", "phone": "<Telefon>" }]
}
```

Fehlende Kontaktangaben heißen `imprint.contact.address|email|phone` bzw. `imprint.department.contact.address|email|phone`, dazu `imprint.department.name`.

`warnings` sind Hinweise, die die Veröffentlichung nicht verhindern: `hosting-without-dpa`, wenn ein externer Hoster eingetragen ist, aber kein Vertrag zur Auftragsverarbeitung besteht (`dpaConcluded: false`).

#### `GET /internal/v1/system/legal/status`

- **Zweck:** Kleiner Baustein für die Warnungen in der Konfiguration und auf der Startseite von Admins. · S-7
- **Recht:** `config.view` · Verein (ohne Recht ruft das Frontend ihn nicht auf)
- **Response 200:** `{ "imprint": "published", "privacy": "incomplete", "templateUpdateAvailable": true }` (`not-configured` | `incomplete` | `published`)

#### `POST /internal/v1/system/legal/update-settings`

- **Zweck:** Formular speichern, beide Dokumente auf einmal. · S-7
- **Recht:** `config.edit` · Verein
- **Body:** wie `settings` ohne Status- und Vorlagenfelder: `{ "imprint": { "mode": "generated", "url": null }, "privacy": { "mode": "link", "url": "https://…/datenschutz" }, "imprintData": { … }, "privacyData": { … } }`
- **Response:** `204`. Wechselt ein Dokument zum ersten Mal nach `generated`, wird die mitgelieferte Vorlagenversion automatisch übernommen.
- **Fehler:** `400 validation-failed`, z. B. `{ "path": "/body/imprintData/address/street", "code": "po_box" }`. Serverstandorte (`hosting.serverCountry`, `identityServer.serverCountry`) nur in EU/EWR, sonst `not_eea`: Für Drittländer fehlen in den Vorlagen die Angaben nach Art. 44 ff. DSGVO.

#### `POST /internal/v1/system/legal/preview`

- **Zweck:** Live-Vorschau mit noch nicht gespeicherten Daten. Mit `templateVersion: "available"` zeigt sie eine neue Vorlage vor dem Übernehmen. · S-7
- **Recht:** `config.edit` · Verein
- **Body:** `{ "document": "privacy", "templateVersion": "accepted", "imprintData": { … }, "privacyData": { … } }`
- **Response 200:** `{ "html": "<h1>Datenschutzerklärung</h1>…", "templateVersion": 1, "templateDate": "2026-11-24", "missingFields": ["privacy.backupRetentionDays"] }`. Die Vorschau rendert auch unvollständige Daten; fehlende Werte erscheinen als markierter Platzhalter „[fehlt: …]“.
- Speichert nichts und wird nicht gecacht. Das Frontend ruft sie entprellt auf (ca. 500 ms).

#### `POST /internal/v1/system/legal/accept-template-version`

- **Zweck:** „Neue Vorlage übernehmen“. · S-7
- **Recht:** `config.edit` · Verein
- **Body:** `{ "document": "privacy", "version": 2 }`; muss der mitgelieferten Version entsprechen.
- **Response:** `204`. Speichert Version, Zeitpunkt und Vorlagentext; der veröffentlichte Text ändert sich ab jetzt.
- **Fehler:** `409 conflict`, wenn die Version nicht die verfügbare ist oder schon übernommen wurde.

### Betrieb (ohne Katalog-Präfix)

`GET /health` 🌐 – Liveness/Readiness für Docker (DB erreichbar), `200 { "status": "ok" }` bzw. `503`. Kein UI-Baustein, daher außerhalb von `/internal/v1`.

---

## 14a. member-settings – Satzung & Regeln

Lesen (`GET`) braucht `member.settings-read`, alles andere `member.settings` (Verein).

### Regeln mit Zeitraum (V-46, V-5, V-6, V-7, V-10, V-18, V-49)

Satzung, Beitragsordnung und Ehrungsregeln bestehen aus einzelnen **Regeln** (Tabelle `rules`). Eine Regel hat eine Art (`kind`), einen Schlüssel (`key`) und eine oder mehrere **Fassungen** mit `validFrom` und `validTo` (`null` = offen). Die Fassungen einer Regel überschneiden sich nicht. Schema: `libs/shared/src/lib/member-settings/rules.schema.ts`.

| Art | Gruppe | Anzahl | Inhalt (`data`) |
|---|---|---|---|
| `model` | `membership` | mehrere | Mitgliedschaftsmodell ohne `key` |
| `status` | `membership` | mehrere | Mitgliedsstatus ohne `key` |
| `exit-reason` | `membership` | mehrere | `{ "name", "requiresNotice"? }` (ohne Angabe `true`, nur bei `deceased` `false`) |
| `notice` | `membership` | eine | Kündigungsfrist |
| `age-limits` | `membership` | eine | Altersgrenzen |
| `voting` | `rights` | eine | `{ "minAge" }` |
| `federation` | `rights` | eine | Verband |
| `links` | `rights` | eine | Links zu Satzung und Beitragsordnung |
| `honor-rule` | `honors` | mehrere | Ehrungsregel ohne `key` |

Bei Arten mit einer Regel ist `key` gleich der Art. Bei den übrigen entsteht `key` beim Anlegen aus dem Namen (`Fördernde` → `foerdernde`, belegt → `foerdernde-2`) und bleibt danach gleich: Mitglieder, Mitgliedschaften und Ehrungen verweisen darauf. Die mitgelieferten Regeln gelten **immer** (`validFrom` = `1900-01-01`, `RULE_SINCE_ALWAYS`) und werden beim ersten Lesen angelegt.

`StatuteService.at(Tag)` setzt den `statuteContentSchema`-Inhalt (Beispiel unten) aus den Fassungen zusammen, die an dem Tag gelten; `HonorRulesService.at(Tag)` ebenso die Ehrungsregeln. Fehlt für eine Art mit einer Regel an einem Tag jede Fassung, gilt die Voreinstellung. Jede Änderung wird abgelehnt (`409 rules-invalid`), wenn der Inhalt an einem Tag ungültig würde: kein Status `exited`, ein `successorKey` oder eine Ehrungsbedingung `honor` auf eine Regel, die an dem Tag nicht gilt, doppelte Schlüssel. Endet ein Modell, das noch Mitgliedschaften hat, ist das erlaubt; die Prüfung zum Jahreswechsel zeigt es als Satzungsverstoß (`model-removed`).

Zustand einer Fassung (zum heutigen Tag, Zeitzone `APP_TIMEZONE`): `planned` (beginnt nach heute), `current` (gilt heute), `past` (beendet). Alle Änderungen landen im Protokoll (`audit_entries`, Baustein `statute`, Feld `<kind>.<key>.<Feld>`, z. B. `voting.voting.minAge`, mit altem und neuem Wert).

**Inhalt der Satzung zu einem Tag** (`statuteContentSchema`):

```json
{
  "models": [{ "key": "family", "name": "Familie", "annualFeeCents": 9600, "feeIsMinimum": false, "dueOn": "01-01", "group": { "maxAdults": 2, "maxChildren": 3 }, "untilAge": null, "successorKey": "active" }],
  "ageLimits": { "childUntil": 18, "trainingUntil": 25, "referenceDate": "01-01", "trainingProofMonths": 12 },
  "statuses": [{ "key": "active", "name": "Aktiv", "countsAsActive": true, "canVote": true }, { "key": "exited", "name": "Ausgetreten", "countsAsActive": false, "canVote": false }],
  "notice": { "amount": 6, "unit": "weeks", "until": "quarter-end" },
  "exitReasons": [{ "key": "relocation", "name": "Umzug" }],
  "voting": { "minAge": 16 },
  "federation": { "name": "Blasmusikverband", "automaticMembership": true, "reportedFields": ["name", "birthDate", "entryDate", "status"], "ageGroups": [18, 27, 40, 60] },
  "links": { "statuteUrl": "https://example.org/satzung.pdf", "feeRulesUrl": null }
}
```

`untilAge` (optional): Wer am Stichtag so alt ist, wächst aus dem Modell heraus; `successorKey` (optional, ein anderes Modell): Vorschlag der Prüfung zum Jahreswechsel, wenn jemand herauswächst oder in einer Gruppe nur eine Person bleibt. `annualFeeCents`: `null` = keine Angabe, `0` = beitragsfrei. `dueOn` und `referenceDate` als `MM-DD`. `unit`: `weeks` | `months`; `until`: `any-day` | `month-end` | `quarter-end` | `half-year-end` | `year-end`. `reportedFields` ⊆ `name`, `birthDate`, `entryDate`, `status`, `address`, `instrument`. `ageGroups`: aufsteigende Obergrenzen der Altersgruppen für die Verbandsstatistik (höchstens 12, die letzte Gruppe ist offen). Links nur `http(s)`.

#### `GET /internal/v1/member-settings/rules`

- **Zweck:** Alle Regeln mit ihren Fassungen für die Seite „Satzung & Regeln“. · V-46
- **Response:** `{ "today": "2026-12-11", "items": [{ "kind": "model", "key": "active", "versions": [{ "id", "validFrom": "1900-01-01", "validTo": "2026-12-31", "state": "current", "data": {…} }, { "id", "validFrom": "2027-01-01", "validTo": null, "state": "planned", "data": {…} }] }], "qualificationTypes": [{ "id", "name" }], "offices": ["Vorsitz"] }`. Fassungen je Regel aufsteigend.

#### `POST /internal/v1/member-settings/rules/save`

- **Zweck:** Regel anlegen, ab einem Tag ändern oder eine Fassung korrigieren. · V-46
- **Body:** `{ "kind", "key": null | "active", "mode": "from" | "correct", "versionId": null | "…", "validFrom": "2027-01-01", "validTo": null, "data": {…} }`
  - `mode: "from"`, `key: null`: neue Regel (bei Arten mit einer Regel: neue Fassung).
  - `mode: "from"` mit `key`: neue Fassung ab `validFrom`; sie muss nach der letzten Fassung beginnen. Die letzte Fassung endet am Vortag, wenn sie bis dahin offen war.
  - `mode: "correct"`: ändert die Fassung `versionId` rückwirkend (Inhalt und Zeitraum), auch eine, die schon gilt.
- **Response:** `200` wie `GET rules` · **Fehler:** `400 validation-failed` (`data` passt nicht zur Art, `validTo` vor `validFrom`), `404` (Regel oder Fassung unbekannt), `409 name-taken` (andere Regel derselben Art heißt im selben Zeitraum so), `409 rule-version-order`, `409 rule-overlap`, `409 rules-invalid`

#### `POST /internal/v1/member-settings/rules/{versionId}/delete`

- **Zweck:** Fassung löschen, solange sie noch nicht gilt; die Fassung davor gilt wieder so lange wie die gelöschte. Fassungen, die gelten oder galten, lassen sich nur beenden (`correct` mit `validTo`). · V-46
- **Response:** `200` wie `GET rules` · **Fehler:** `404`, `409 version-not-planned`, `409 rules-invalid`

### Mitgliedsnummern (V-2)

Fortlaufend als `<prefix><Zahl mit digits Stellen>`, z. B. `M-00120`. Vergeben wird beim Anlegen unter Sperre der Zeile `member_settings.id = 1`; ist eine Nummer schon vergeben (etwa nach Änderung des Formats), nimmt VM-Web die nächste freie. Änderungen im Protokoll (Baustein `member-number`). Schema: `libs/shared/src/lib/member-settings/member-number.schema.ts`.

#### `GET /internal/v1/member-settings/member-number`

- **Response:** `{ "prefix": "M-", "digits": 5, "nextNumber": 120, "example": "M-00120" }`; ohne Einstellung `prefix: ""`, `digits: 4`, `nextNumber: 1`

#### `POST /internal/v1/member-settings/save-member-number`

- **Body:** `{ "prefix": "M-", "digits": 5, "nextNumber": 120 }` (`prefix` max. 16 Zeichen aus `A–Z a–z 0–9 . / -`, `digits` 1–10, `nextNumber` ≥ 1)
- **Response:** `200` wie GET · **Fehler:** `400 validation-failed`

### Prüfungen (V-13)

Änderungen im Protokoll (Baustein `check-settings`). Schema: `libs/shared/src/lib/member-settings/check-settings.schema.ts`.

#### `GET /internal/v1/member-settings/checks`

- **Response:** `{ "yearEndCheckFrom": "10-01" }` (`MM-DD`; ab diesem Tag vor dem nächsten Stichtag ist der Reiter Jahreswechsel aktiv)

#### `POST /internal/v1/member-settings/save-checks`

- **Body:** `{ "yearEndCheckFrom": "09-15" }` · **Response:** `200` wie GET · **Fehler:** `400 validation-failed`

### Qualifikationstypen (V-15)

Ohne Fassungen (V-46); Änderungen im Protokoll (Baustein `qualification-types`). Schema: `libs/shared/src/lib/qualifications/qualification.schema.ts`.

#### `GET /internal/v1/member-settings/qualification-types`

- **Response:** `{ "items": [{ "id", "name": "Juleica", "category": "Jugendarbeit", "expires": true, "validityMonths": 36, "reminderMonths": 3, "archived": false, "memberCount": 6 }] }` nach Kategorie und Name

#### `POST /internal/v1/member-settings/qualification-types/save`

- **Body:** `{ "id": null | "…", "name", "category", "expires", "validityMonths" | null, "reminderMonths" | null }` (mit `expires` ist `validityMonths` Pflicht; ohne werden beide `null`)
- **Response:** `200` wie GET · **Fehler:** `400`, `409 name-taken` (Name ohne Groß-/Kleinschreibung eindeutig), `404`

#### `POST /internal/v1/member-settings/qualification-types/apply-template`

- **Zweck:** Vorlage aus V-15 übernehmen (D1–D3, Juleica, Dirigentenlehrgang, Registerführung, Erste Hilfe); vorhandene Namen bleiben unverändert. · **Response:** `200` wie GET

#### `POST /internal/v1/member-settings/qualification-types/{typeId}/archive`

- **Zweck:** Typ ausblenden; vorhandene Einträge und Hinweise bleiben, neu eintragen geht nicht mehr. · **Response:** `200` wie GET

### Ehrungsregeln (V-18, V-46)

Ehrungsregeln sind Regeln der Art `honor-rule` (siehe oben). Mitgeliefert: Bronze/Silber/Gold nach 10/20/30 aktiven Jahren vom Verband, Vereinsehrung nach 25/40 Jahren Mitgliedschaft. Schema: `libs/shared/src/lib/honors/honor-rules.schema.ts`.

```json
{
  "key": "merit", "name": "Verdienstnadel", "kind": "proposal", "awardedBy": "federation",
  "consentRequired": true, "reason": "required", "combinator": "all",
  "conditions": [{ "type": "office-years", "years": 15, "offices": [] }, { "type": "honor", "ruleKey": "pin" }]
}
```

`kind`: `mandatory` | `proposal`; `awardedBy`: `federation` | `club`; `reason` (nur bei Vorschlägen): `required` | `optional`; `combinator`: `all` | `any`. Bedingungen (1–10): `active-years`, `member-years`, `office-years` (`offices` leer = alle Ämter), `qualification` (`typeId`), `age`, `honor` (`ruleKey` einer anderen Regel, die am selben Tag gilt).

#### `POST /internal/v1/member-settings/honor-rules/preview`

- **Zweck:** Wirkung einer Regel vor dem Speichern, über alle nicht ausgetretenen Mitglieder; ändert nichts.
- **Body:** `{ "rule": Regel }` · **Response:** `{ "years": [{ "year": 2026, "count": 2 }, …] }` (dieses und die zwei folgenden Jahre; Pflicht: erreicht im Jahr, Vorschlag: erreicht bis Jahresende; ohne schon Vergebene)

### Einwilligungsarten (V-21)

#### `GET /internal/v1/member-settings/consent-types`

- **Response:** `{ "items": [{ "id", "name", "effects": [Wirkung], "archived", "current": { "id", "validFrom", "text" } | null, "planned": … | null, "counts": { "granted", "revoked", "open", "olderText" } }], "today" }`. Wirkungen: `photo-list`, `birthday-list`, `federation-transfer`, `email`, `account-access`. Gezählt über nicht ausgetretene Mitglieder; `olderText` = erteilt zu einer älteren Textfassung.

#### `POST /internal/v1/member-settings/consent-types/save`

- **Body:** `{ "id" | null, "name", "effects", "archived", "text" | null }` (`text` nur beim Anlegen, Pflicht) · **Response:** `200` wie GET · **Fehler:** `409 name-taken`

#### `POST /internal/v1/member-settings/consent-types/{typeId}/new-text-version`

- **Body:** `{ "validFrom" (ab heute), "text" }` · **Response:** `200` wie GET · **Fehler:** `400` (`/body/validFrom` vor heute), `409 version-date-taken` (eine Fassung am oder nach dem Tag gibt es schon). Bisherige Zustimmungen gelten für ihre Fassung weiter (`newerText` am Mitglied).

### Aufnahmeantrag (V-31, V-32)

#### `GET /internal/v1/member-settings/join-settings` · `POST …/join-settings/save`

- **Body:** `{ "enabled", "fields": { "address" | "phone" | "gender" | "instrument": "required" | "optional" | "hidden" }, "modelKeys", "consentTypeIds", "startStatusKey" | null, "confirmDays" (1–60) }` · **Response:** `{ "settings", "mailConfigured", "publicUrl", "models", "consentTypes", "statuses" }` · **Fehler:** `409 mail-not-configured` (einschalten ohne `SMTP_HOST`/`MAIL_FROM`), `400` (unbekanntes Modell, Einwilligung, Status). Name, Geburtsdatum und E-Mail sind immer Pflicht. Gespeichert als JSON in `member_settings.join_settings`; Änderungen im Protokoll (Baustein `join-settings`).

### Eigene Felder (V-2)

Schema: `libs/shared/src/lib/member-settings/member-fields.schema.ts`. Felder in `field_definitions` mit `entity = 1`, Werte in `member_field_values`. Änderungen im Protokoll (Baustein `member-fields`). Regeln: [members.md](members.md#eigene-felder-v-2).

#### `GET /internal/v1/member-settings/member-fields`

- **Response:** `{ "items": [{ "id", "name", "type", "required", "position", "options": [{ "id", "label" }], "purpose", "valueCount" }] }`

#### `POST /internal/v1/member-settings/member-fields/create`

- **Body:** wie beim Stück-Feld plus `"purpose"` (10–500 Zeichen) · **Response:** `201 { "id" }` · **Fehler:** `400` (`name_taken`, Auswahl ohne Werte); höchstens 200 Felder

#### `POST /internal/v1/member-settings/member-fields/{fieldId}/update`

- **Body:** wie beim Stück-Feld plus `"purpose"`; Typ bleibt fest, fehlende Auswahlwerte werden mit ihren Werten gelöscht · **Response:** `204` · **Fehler:** `404`, `400` (`unknown_option`, `name_taken`)

#### `POST /internal/v1/member-settings/member-fields/{fieldId}/delete` · `POST …/member-fields/reorder`

- Löschen entfernt die Werte (Kaskade) · Reorder-Body `{ "fieldIds": [...] }` · **Response:** `204`

### Aufbewahrung (V-23, V-25)

#### `GET /internal/v1/member-settings/retention` · `POST …/retention/save`

- **Body/Response:** `{ "archiveYears" (1–30), "auditMonths" (1–120), "keepOffices", "importRollbackDays" (1–60) }`. Standard 10 Jahre, 24 Monate, Ämter nicht behalten, 7 Tage für die Rücknahme eines Imports.

---

## 14b. members – Mitglieder

Scheibe 2 der Mitgliederverwaltung (V-1 bis V-8, V-56). Schemas: `libs/shared/src/lib/members/`. Regeln zu Sichtbarkeit, Status, Austritt und Protokoll: [members.md](members.md).

**Rechte:** Liste, Auswahl, Anlegeformular, Dublettenprüfung und Anlegen tragen `@RequireMember()`; der Service verlangt `member.read` (Liste, Filter) bzw. `member.create` (Anlegen) in mindestens einem Ensemble, sonst `403`, und filtert über `MemberScopeService`. Alle Endpunkte unter `{memberId}` prüfen das Mitglied: `member.read` (Lesen), `member.write` (Ändern, Austritt, `exit-preview`), `member.delete` (Löschen); unsichtbar → `404`, sichtbar ohne Recht → `403`.

**Protokoll (V-25):** Jeder GET unter `{memberId}` schreibt einen Lesezugriff (Bausteine `header`, `master-data`, `ensembles`, `status`, `exit`). Jede Aktion schreibt je geändertem Feld alt → neu (Bausteine `master-data`, `relations`, `emergency-contacts`, `ensembles`, `status`, `exit`, `member`). Die Liste wird nicht protokolliert.

**Datum:** „heute“ ist der Kalendertag in `APP_TIMEZONE`.

#### `GET /internal/v1/members/list`

- **Zweck:** Mitgliederliste, nur sichtbare Mitglieder (`member.read`). · V-1, V-2, V-56
- **Query:** `q` (Name, E-Mail, Mitgliedsnummer; max. 100), `ensembleId` (aktive Zuordnung genau dieses Ensembles), `status` (Status-Schlüssel), `modelId` (Modell-Schlüssel der heutigen Mitgliedschaft), `hint` (`missing-required` | `qualification-expiring` | `qualification-expired` | `open-consents`; letzteres nur als Filter, nicht in `hints`), `showExited` (`true` zeigt auch Ausgetretene; ohne `status` und ohne `showExited` fehlen sie), `sort` (`name` Standard | `number`), `cursor`, `limit`
- **Response:** `{ "items": [{ "id", "memberNumber": "0012", "name": "Anna Becker", "email": "…" | null, "age": 35 | null, "entryDate": "2009-03-01" | null, "status": { "key": "active", "name": "Aktiv" } | null, "model": { "key": "family", "name": "Familie" } | null, "ensembles": [{ "id", "name" }], "hints": ["qualification-expiring"] }], "nextCursor" }`. Hinweise aus der jüngsten Qualifikation je Typ (V-16). Status, Modell und Namen aus der heute gültigen Fassung (`StatuteService.at`).

#### `GET /internal/v1/members/list-ids`

- **Zweck:** „Alle Treffer auswählen“ in der Liste. · V-47
- **Query:** wie `list` ohne `cursor` und `limit` · **Response:** `{ "ids": [höchstens 500, in Listenreihenfolge], "total" }`

#### `GET /internal/v1/members/filter-options`

- **Zweck:** Auswahl für die Filter der Liste: Ensembles mit `member.read` in Baum-Reihenfolge, alle Status der heute gültigen Fassung. · V-56
- **Response:** `{ "ensembles": [{ "id", "name", "depth" }], "statuses": [{ "key", "name" }], "models": [{ "key", "name" }] }`

#### `GET /internal/v1/members/create-form`

- **Zweck:** Optionen für „Mitglied anlegen“: eigene Ensembles mit `member.create`, wählbare Status (ohne `exited`), Vorschlag `defaultStatusKey`, nächste Mitgliedsnummer, heutiges Datum. · V-2, V-56
- **Response:** `{ "ensembles": […], "statuses": […], "defaultStatusKey": "active", "nextMemberNumber": "0013", "today": "2026-11-30", "models": [Modell], "defaultModelKey": "active" | null }`. `Modell` = `{ "key", "name", "annualFeeCents", "feeIsMinimum", "isGroup", "maxAdults", "maxChildren" }` aus der heutigen Fassung (V-10).

#### `GET /internal/v1/members/duplicate-check`

- **Zweck:** Mögliche Dubletten unter den sichtbaren Mitgliedern: gleicher Vor- und Nachname (ohne Groß-/Kleinschreibung) oder gleicher Nachname mit gleichem Geburtsdatum; höchstens 10. · V-2, V-56
- **Query:** `firstName`, `lastName`, `birthDate` (optional)
- **Response:** `{ "items": [{ "id", "name", "memberNumber", "birthDate" }] }`

#### `POST /internal/v1/members/create`

- **Zweck:** Mitglied anlegen. · V-2, V-3, V-56
- **Body:** `membership`: `{ "kind": "new", "modelKey": "active" }`, `{ "kind": "join", "membershipId" }` oder `null` (Standard; ohne Mitgliedschaft). Stammdaten (`firstName`, `lastName` Pflicht; `birthDate`, `gender` `female|male|diverse`, `email`, `phone`, `mobile` (Handy, darf fehlen), `street`, `postalCode`, `city`, `entryDate` – jeweils `null` erlaubt), `ensembleIds` (nur eigene `member.write`-Ensembles, nicht archiviert, oder leer), `statusKey` (Status der Fassung zum Eintritt, nicht `exited`), `guardians`: `[{ "kind": "member", "memberId" } | { "kind": "person", "firstName", "lastName", "phone", "email", "street"?, "postalCode"?, "city"? }]` (max. 5)
- **Ablauf:** Status, Ensembles und Mitgliedschaft gelten ab `entryDate` (ohne Eintritt ab heute). Mitgliedsnummer siehe 14a. `join` prüft die Grenzen wie `memberships/{id}/add-person` in derselben Transaktion; bei Überschreitung wird nichts angelegt (V-11).
- **Response:** `201 { "id" }` · **Fehler:** `403` (fremdes Ensemble), `400 validation-failed`: `/body/guardians` `too_small` (minderjährig ohne erziehungsberechtigte Person), `/body/guardians/<i>/memberId` `invalid_value` (Mitglied nicht sichtbar), `/body/statusKey` `invalid_value`, `/body/membership/modelKey` bzw. `/body/membership/membershipId` `invalid_value` (Modell nicht in der Fassung, Mitgliedschaft nicht sichtbar); `409 membership-limit-exceeded`

#### `GET /internal/v1/members/{memberId}/header`

- **Zweck:** Kopf der Mitgliedsseite. · V-1, V-5, V-6
- **Response:** `{ "id", "memberNumber", "name", "age", "entryDate", "status": { "key", "name" } | null, "exit": { "date": "2026-12-31", "reason": { "key", "name" } | null, "planned": true } | null, "ensembles": [{ "id", "name" }], "account": "none" | "active" | "blocked", "canWrite", "canDelete" }`. `status` ist der heute gültige; `exit.date` ist der letzte Tag der Mitgliedschaft, `planned` solange er noch nicht vorbei ist.

#### `GET /internal/v1/members/{memberId}/master-data`

- **Zweck:** Stammdaten, Erziehungsberechtigte, Mündel, Notfallkontakte. · V-2 bis V-4
- **Response:** Stammdaten wie beim Anlegen plus `id`, `memberNumber`, `isMinor`, `guardians: [{ "id" (Verknüpfung), "memberId" | null, "name", "phone", "email", "street", "postalCode", "city", "isMember" }]` (bei verknüpften Mitgliedern deren Handy, sonst Telefon, und deren Anschrift), `wards: [{ "id", "name" }]` (Mitglieder, für die diese Person erziehungsberechtigt ist), `emergencyContacts: [{ "name", "phone", "relation" }]`. `memberId` und `wards` nur, soweit das verknüpfte Mitglied sichtbar ist; der Name einer erziehungsberechtigten Person gehört zu den Daten des Mitglieds und steht immer da.

#### `POST /internal/v1/members/{memberId}/update-master-data`

- **Body:** Stammdaten wie beim Anlegen (ohne Ensembles, Status, Erziehungsberechtigte)
- **Response:** `200` wie `master-data` · **Fehler:** `409 guardian-required` (Geburtsdatum macht minderjährig, aber keine erziehungsberechtigte Person)

#### `POST /internal/v1/members/{memberId}/add-guardian`

- **Body:** `{ "kind": "member", "memberId" }` oder `{ "kind": "person", "firstName", "lastName", "phone", "email", "street"?, "postalCode"?, "city"? }` (Anschrift nur, wenn sie von der des Mitglieds abweicht)
- **Response:** `200` wie `master-data` · **Fehler:** `400` (`/body/memberId`, Mitglied nicht sichtbar), `409 conflict` (schon verknüpft oder das Mitglied selbst)

#### `POST /internal/v1/members/{memberId}/remove-guardian`

- **Body:** `{ "relationId" }` · **Response:** `200` wie `master-data` · **Fehler:** `409 guardian-required` (letzte Person eines minderjährigen Mitglieds)

#### `POST /internal/v1/members/{memberId}/update-emergency-contacts`

- **Body:** `{ "items": [{ "name", "phone", "relation" | null }] }` (max. 5; ersetzt die Liste) · **Response:** `200` wie `master-data` · V-4

#### `GET /internal/v1/members/{memberId}/ensembles`

- **Zweck:** Aktive Ensemble-Zuordnungen (auch künftige) und die eigenen `member.write`-Ensembles als Auswahl. · V-56
- **Response:** `{ "items": [{ "id", "ensemble": { "id", "name" }, "validFrom", "validTo" | null, "own": true }], "options": [{ "id", "name", "depth" }] }`

#### `POST /internal/v1/members/{memberId}/change-ensembles`

- **Zweck:** Eigene Ensembles hinzufügen oder entfernen; fremde Zuordnungen bleiben unverändert. · V-56
- **Body:** `{ "date": "2026-12-01", "add": [ensembleId], "remove": [ensembleId] }` (mindestens eines)
- **Ablauf:** Hinzufügen beginnt am `date` (schon aktiv → nichts). Entfernen beendet die Zuordnung am Vortag von `date`; beginnt sie erst am `date` oder später, wird sie gelöscht.
- **Response:** `200` wie `ensembles` · **Fehler:** `403` (Ensemble außerhalb der eigenen `member.write`-Ensembles oder archiviert)

#### `GET /internal/v1/members/{memberId}/status-history`

- **Response:** `{ "items": [{ "id", "status": { "key", "name" }, "validFrom", "validTo" | null, "exitReason": { "key", "name" } | null, "noticeDate", "deviationReason" }] (neueste zuerst), "statuses": [wählbare Status ohne exited], "minValidFrom": "<Beginn des jüngsten Eintrags + 1 Tag>" }` · V-5

#### `POST /internal/v1/members/{memberId}/change-status`

- **Body:** `{ "statusKey": "passive", "validFrom": "2027-01-01" }`; nicht `exited` (dafür `exit`), Status muss in der Fassung zu `validFrom` stehen
- **Ablauf:** Der bisher letzte Eintrag endet am Vortag; `validFrom` muss nach dessen Beginn liegen. Auch die Rückkehr nach einem Austritt geht so.
- **Response:** `200` wie `status-history` · **Fehler:** `400` (`/body/validFrom` `too_small`, `/body/statusKey` `invalid_value`)

#### `GET /internal/v1/members/{memberId}/exit-preview`

- **Zweck:** Vorschlag für den Austritt. · V-6, V-8
- **Query:** `noticeDate` (Eingang der Kündigung, Standard heute), `exitDate` (Standard `earliestExitDate`)
- **Response:** `{ "noticeDate", "earliestExitDate", "minExitDate", "notice": { "amount", "unit", "until" }, "reasons": [{ "key", "name", "requiresNotice" }], "account": { "status": "none|active|blocked", "name" }, "alreadyExited" }`. Die Frist kommt aus der Fassung zum `noticeDate`, die Gründe wie bei `exit` aus der Fassung zum `exitDate`. `earliestExitDate`: `noticeDate` plus Frist, dann bis zum Ende des Zeitraums (`month-end`, `quarter-end`, `half-year-end`, `year-end`; `any-day` ohne Aufrunden), siehe `earliestExitDate()` in `libs/shared/src/lib/members/member-dates.ts`.

#### `POST /internal/v1/members/{memberId}/exit`

- **Body:** `{ "noticeDate": "…" | null, "exitDate", "reasonKey", "deviationReason": "…" | null, "lockAccount": true }`
- **Ablauf:** `exitDate` ist der letzte Tag der Mitgliedschaft; der vorige Status endet dort, `exited` gilt ab dem Folgetag (mit Grund, Kündigungsdatum, Begründung). Liegt `exitDate` vor `earliestExitDate`, ist `deviationReason` Pflicht und wird protokolliert. Braucht der Grund keine Kündigung (`requiresNotice: false`), werden `noticeDate` und `deviationReason` nicht gespeichert und keine Frist geprüft; sonst ist `noticeDate` Pflicht. `lockAccount` sperrt ein verknüpftes Konto in VM-Web (`users.status = blocked`); beim Identity-Server deaktivieren folgt in Scheibe 5. Ensemble-Zuordnungen bleiben.
- **Response:** `200` wie `status-history` · **Fehler:** `409 notice-period-violated`, `409 already-exited`, `409 last-admin` (Konto des letzten aktiven Systemadmins), `400` (`/body/noticeDate`, `/body/reasonKey`, `/body/exitDate` vor dem letzten Status)

#### `POST /internal/v1/members/{memberId}/delete`

- **Zweck:** Endgültig löschen. · V-56, V-25
- **Body:** `{ "confirmName": "Anna Becker" }` (Vor- und Nachname; Leerraum und Groß-/Kleinschreibung egal)
- **Ablauf:** Verknüpfungen, in denen das Mitglied erziehungsberechtigt ist, werden zu einer Person ohne Mitgliedschaft mit Name, Telefon und E-Mail. Der Protokolleintrag (`member`, alter Name) bleibt, weil `audit_entries.member_id` keinen Fremdschlüssel hat.
- **Response:** `204` · **Fehler:** `400` (`/body/confirmName` `invalid_value`)

#### `GET /internal/v1/members/nav-counts`

- **Zweck:** Zahl an „Aufgaben“ in der Seitenleiste. · V-13
- **Rechte:** `@RequireMember()`; ohne `member.write` in einem Ensemble `{ "checks": null }`.
- **Response:** `{ "tasks": 7 }` = Summe aller Kacheln von `checks/summary`, die man sehen darf, berechnet beim Aufruf (siehe [members.md](members.md#seite-aufgaben-v-13-v-42-v-46)); `null` ohne `member.write` und `member.applications`.

#### `GET /internal/v1/members/{memberId}/membership`

- **Zweck:** Reiter „Mitgliedschaft“ am Mitglied. · V-9, V-12, V-56
- **Response:** `{ "membership": Mitgliedschaft (wie 14c `detail`) | null, "trainingProof": { "provedOn", "until" } | null, "proofMonths": 12, "today", "canWrite", "models": [Modell] }`. `membership` ist die heute gültige oder, falls keine, die nächste künftige.
- **Protokoll:** Lesezugriff für das Mitglied und jede lesbare Person der Mitgliedschaft (Baustein `membership`).

#### `POST /internal/v1/members/{memberId}/create-membership`

- **Zweck:** Mitgliedschaft für ein Mitglied ohne Mitgliedschaft anlegen (etwa aus Scheibe 2). · V-9
- **Body:** `{ "modelKey": "active", "from": "2026-12-01" }` (Modell aus der Fassung zu `from`)
- **Response:** `200` wie `membership` · **Fehler:** `400` (`/body/modelKey`), `409 membership-overlap` (das Mitglied gehört ab `from` schon zu einer Mitgliedschaft)

#### `POST /internal/v1/members/{memberId}/record-training-proof`

- **Zweck:** Nachweis „in Ausbildung“. · V-12
- **Body:** `{ "provedOn": "2026-12-01", "until": "2027-11-30" }` (`until` ≥ `provedOn`; Vorschlag der Oberfläche: `provedOn` + `trainingProofMonths` − 1 Tag)
- **Response:** `200` wie `membership` · **Protokoll:** `trainingProof.provedOn`, `trainingProof.until`

#### `GET /internal/v1/members/{memberId}/qualifications`

- **Response:** `{ "items": [{ "id", "type": { "id", "name", "category" }, "acquiredOn", "validUntil" | null, "state": "valid" | "expiring" | "expired" }], "types": [aktive Typen fürs Eintragen], "today" }` · V-16. `expiring`: `validUntil` liegt innerhalb der Erinnerung des Typs.

#### `POST /internal/v1/members/{memberId}/add-qualification` · `…/qualifications/{qualificationId}/update` · `…/qualifications/{qualificationId}/remove`

- **Body:** `{ "typeId", "acquiredOn", "validUntil" | null }` bzw. `{ "acquiredOn", "validUntil" }` bzw. `{}` · **Response:** `200` wie GET · **Fehler:** `400` (`/body/typeId` unbekannt oder ausgeblendet, `/body/validUntil` vor dem Erwerb), `404`
- **Protokoll:** Baustein `qualifications`, Feld `qualification.<Typ>.<Feld>`

#### `GET /internal/v1/members/{memberId}/criminal-record-notes`

- **Response:** `{ "allowed": false, "items": [], "today" }` ohne `member.criminal-record-read`; sonst `{ "allowed": true, "items": [{ "id", "inspectedOn", "inspectedBy", "issuedOn", "resubmitOn", "recordedBy" }] }` · V-17. Nur Vermerke, kein Dokument.

#### `POST /internal/v1/members/{memberId}/add-criminal-record-note`

- **Recht:** `member.criminal-record` und das Mitglied sichtbar · **Body:** `{ "inspectedOn", "inspectedBy", "issuedOn" (≤ inspectedOn), "resubmitOn" (> issuedOn; Vorschlag der Oberfläche: Ausstellung + 5 Jahre) }` · **Response:** `200` wie GET

#### `GET /internal/v1/members/{memberId}/offices`

- **Response:** `{ "items": [{ "id", "name", "validFrom", "validTo" | null, "current" }], "suggestions": ["Vorsitz"], "today" }` · V-20 (Ämter vergeben keine Rechte)

#### `POST /internal/v1/members/{memberId}/add-office` · `…/offices/{officeId}/end` · `…/offices/{officeId}/remove`

- **Body:** `{ "name", "validFrom", "validTo" | null }` bzw. `{ "validTo" }` (nicht vor dem Beginn) bzw. `{}` · **Response:** `200` wie GET · `remove` löscht ein falsch eingetragenes Amt samt Protokolleintrag; ein Amt, das nur endet, wird beendet, nicht gelöscht.

#### `GET /internal/v1/members/{memberId}/honors`

- **Response:** `{ "received": [{ "id", "name", "ruleKey" | null, "awardedBy", "awardedOn", "occasion" }], "upcoming": [{ "ruleKey", "name", "kind", "awardedBy", "reachedOn", "due" }], "proposals": [{ "ruleKey", "name", "year", "state": "agm" | "approved" }], "rules": [{ "key", "name", "awardedBy" }], "today" }` · V-19. `upcoming` nach den heute gültigen Regeln, auch künftige Daten („voraussichtlich“).

#### `POST /internal/v1/members/{memberId}/add-honor` · `…/honors/{honorId}/remove`

- **Body:** `{ "ruleKey" | null, "name" | null (ohne Regel Pflicht), "awardedBy", "awardedOn", "occasion" | null }` · **Response:** `200` wie GET · **Fehler:** `409 conflict` (Regel schon vergeben)

### Einwilligungen, Zugang, Anträge (Scheibe 5)

Lesen braucht `member.read`, Ändern `member.write` für das Mitglied; das Protokoll für ein Mitglied nur das Admin-Kennzeichen. Regeln: [members.md](members.md#datenschutz--zugang-scheibe-5-v-21-bis-v-30-v-50).

#### `GET /internal/v1/members/{memberId}/consents` · `POST …/record-consent`

- **Response:** `{ "items": [{ "type": { "id", "name", "effects" }, "state": "granted" | "revoked" | "open", "decidedOn", "form", "grantedBy", "recordedBy", "textValidFrom", "newerText", "history": [{ "decision", "decidedOn", "form", "grantedBy", "recordedBy" }] }], "needsGuardian", "guardians": [Name], "today" }`
- **Body (record):** `{ "consentTypeId", "decision": "granted" | "revoked", "form": "online" | "paper", "decidedOn", "grantedBy" | null }` · **Fehler:** `400` (`/body/grantedBy` bei Mitgliedern unter 16 am Entscheidungstag, V-22; unbekannter Typ). Ein Widerruf von `account-access` sperrt ein verknüpftes Konto. Protokoll: Baustein `consents`, Feld `consent.<Name>`.

#### `GET /internal/v1/members/{memberId}/account`

- **Response:** `{ "state": "none" | "pending" | "active" | "blocked", "permission": { "granted", "decidedOn", "form" }, "account": { "userId", "name", "email", "lastLoginAt", "linkedAt" } | null, "pending": { "since", "username" } | null, "idp": { "kind", "managed", "invites": ["email" | "link"], "adminUrl", "host" }, "proposal": { "firstName", "lastName", "email", "username" }, "canWrite" }` · V-27, V-28

#### `POST /internal/v1/members/{memberId}/confirm-account-permission`

- **Body:** `{ "form", "decidedOn" }` · **Response:** wie `account`. Erfasst die Einwilligung mit Wirkung `account-access` (die Art wird beim ersten Mal angelegt).

#### `POST /internal/v1/members/{memberId}/start-idp-account`

- **Zweck:** legt mit `IDP_KIND=keycloak` oder `authentik` ein Konto an. · A-1, V-27, V-28
- **Body:** `{ "username" (`[a-z0-9._-]`), "invite": "email" | "link" }` · **Response:** `{ "redirect" }`, die Adresse beim Identity-Server. Setzt das Cookie des Login-States.
- **Fehler:** `400` (`/body/invite`: der Server kann diesen Weg nicht, oder es fehlt die E-Mail-Adresse), `409 account-permission-missing`, `409 already-linked`, `409 conflict` (Server ohne Admin-API), `502 idp-unavailable`
- Der Browser geht zu `redirect`; danach legt [`auth/callback`](#get-internalv1authcallback-) das Konto mit dem frischen **Access-Token der angemeldeten Person** an (Admin-REST-API; die Person braucht dort die Rechte dazu). VM-Web speichert das Token nicht, siehe [security.md](security.md#token-des-identity-servers). Keycloak schickt die Einladung per E-Mail (`execute-actions-email`, 72 h); fehlt in der Antwort der `Location`-Header, sucht VM-Web das Konto über den Benutzernamen. Authentik liefert einen Wiederherstellungs-Link.
- Zurück geht es nach `/members/{memberId}?tab=privacy&account=<ergebnis>`: `created`, `invite-failed` (Konto angelegt, Einladung nicht), `not-saved` (Konto angelegt, aber in VM-Web nicht gespeichert), `cancelled`, `expired` (Sitzung hat gewechselt), `other-person` (beim Identity-Server ist jemand anderes angemeldet), `rejected` (z. B. Name vergeben oder keine Rechte), `unavailable`, `not-possible` (Recht, Erlaubnis oder Zustand haben sich geändert).

#### `POST /internal/v1/members/{memberId}/take-idp-invite`

- **Response:** `{ "inviteLink" | null }`. Gibt den Link nach dem Anlegen genau einmal heraus, nur an die Person, die das Konto angelegt hat, höchstens 10 Minuten lang.

#### `POST /internal/v1/members/{memberId}/create-idp-account`

- **Body:** wie `start-idp-account` · **Response:** wie `account` · **Fehler:** `409 account-permission-missing`, `409 already-linked`, `409 conflict` (Server mit Admin-API)
- Nur für `pocket-id` und `other`: markiert das Mitglied als eingeladen; die Oberfläche zeigt Kopierfelder und `IDP_ADMIN_URL`.
- Verknüpft wird bei der ersten Anmeldung: über das Subjekt des angelegten Kontos oder über die bestätigte E-Mail-Adresse, wenn genau ein eingeladenes Mitglied passt.

#### `GET …/{memberId}/linkable-accounts` · `POST …/link-account` · `…/unlink-account` · `…/lock-account`

- **linkable-accounts:** aktive Konten ohne verknüpftes Mitglied, nur aus Ensembles, in denen die aufrufende Person `member.write` hat (Admins: alle), höchstens 200.
- **link:** `{ "userId" }` · **Fehler:** `400` (`/body/userId`, Konto nicht in dieser Auswahl), `409 already-linked`. **lock** sperrt das Konto (`users.status = blocked`); das letzte aktive Admin-Konto nicht (`409 last-admin`). Alle antworten wie `account`; Protokoll Baustein `account`.

#### `GET /internal/v1/members/{memberId}/change-requests`

- **Response:** `{ "items": [Antrag] }` mit Antrag `{ "id", "member": { "id", "name" }, "changes": [{ "field", "before", "after" }], "validFrom", "message", "state", "reason", "createdAt", "decidedBy", "decidedAt", "canWrite" }`

#### `GET /internal/v1/members/{memberId}/audit` (nur Admin)

- **Query/Response:** wie `audit/entries`, auf das Mitglied beschränkt.

#### `GET /internal/v1/members/{memberId}/data-export?format=pdf|json` 📄

- **Zweck:** Datenauskunft (V-24): Stammdaten, Ensembles, Status, Mitgliedschaft, Angehörige, Notfallkontakte, Qualifikationen, Ehrungen, Ämter, Einwilligungen mit Verlauf, Anträge, Konto, eigene Erstattungen mit Ausgaben; Führungszeugnis-Vermerke nur mit `member.criminal-record-read`; von einer IBAN, auch in den Erstattungen, steht hier nur, dass sie gespeichert ist (BU-20). Protokoll Art `export`, Baustein `data-export`.

---

## 14c. memberships – Mitgliedschaften

Scheibe 3 (V-9 bis V-11, V-14, V-56). Schema: `libs/shared/src/lib/memberships/membership.schema.ts`, Regeln in `membership-rules.ts`; Belegung, Sperren und Sichtbarkeit in [members.md](members.md#mitgliedschaften-scheibe-3-v-9-bis-v-14).

**Rechte:** Alle Endpunkte tragen `@RequireMember()`. Der Service verlangt `member.read` (Detail) bzw. `member.write` (Gruppensuche, Aktionen) in einem Ensemble, sonst `403`. Eine Mitgliedschaft ohne lesbare Person ist `404`. Aktionen an der Mitgliedschaft (Modell, Zahler, Grenze) brauchen `member.write` für mindestens eine aktuelle Person (`403`); Hinzufügen und Austragen zusätzlich für die betroffene Person (nicht lesbar → `400` auf `/body/memberId`, nicht schreibbar → `403`).

**Protokoll:** `detail` schreibt einen Lesezugriff je lesbarer Person; Aktionen schreiben alt → neu je betroffener lesbarer Person (Baustein `membership`).

#### `GET /internal/v1/memberships/{membershipId}/detail`

- **Zweck:** Seite der Mitgliedschaft. · V-9, V-13, V-56
- **Response:**

```json
{
  "id": "…",
  "model": { "key": "family", "name": "Familie", "annualFeeCents": 9600, "feeIsMinimum": false, "isGroup": true, "maxAdults": 2, "maxChildren": 3 },
  "modelSince": "2015-01-01",
  "payer": { "kind": "member", "id": "…", "name": "Anna Becker" },
  "persons": [
    { "visible": true, "entryId": "…", "memberId": "…", "name": "Tom Becker", "age": 17, "role": "child", "nextRole": "adult", "nextAge": 18, "status": { "key": "active", "name": "Aktiv" }, "validFrom": "2016-09-01", "validTo": null, "isPayer": false, "canWrite": true, "trainingProofUntil": null },
    { "visible": false, "entryId": "…", "validFrom": "2015-01-01", "validTo": null }
  ],
  "occupancy": { "referenceDay": "2026-01-01", "adults": 2, "children": 1, "maxAdults": 2, "maxChildren": 3, "breaches": [] },
  "nextOccupancy": { "referenceDay": "2027-01-01", "adults": 3, "children": 0, "maxAdults": 2, "maxChildren": 3, "breaches": ["adults"] },
  "limitOverride": { "reason": "Beschluss Vorstand", "at": "2026-12-01T09:00:00.000Z", "by": "Sandra Kessler" } | null,
  "ageLimits": { "childUntil": 18, "trainingUntil": 25, "referenceDate": "01-01" },
  "history": [{ "date": "2016-09-01", "kind": "person-added", "name": "Tom Becker", "model": null }],
  "hints": [Fall wie 14d],
  "canWrite": true,
  "today": "2026-12-01",
  "models": [Modell],
  "payerOptions": [{ "kind": "member" | "guardian", "id", "name" }]
}
```

`role`: `adult` | `child` | `training`, zum letzten (`occupancy`) bzw. nächsten Stichtag (`nextOccupancy`, mit der dann gültigen Fassung). `breaches`: `adults` | `children` | `persons` (Einzelmodell mit mehr als einer Person); leer, solange `limitOverride` gesetzt ist. `persons`: aktuelle und künftige Zugehörigkeiten. `hints` nur, wenn der Reiter Jahreswechsel aktiv ist. `history.kind`: `person-added` | `person-removed` | `model-changed`; `name` ist `null` bei nicht lesbaren Personen.

#### `GET /internal/v1/memberships/group-search`

- **Zweck:** „Zu bestehender Mitgliedschaft hinzufügen“: Gruppenmodelle mit Belegung. · V-11, V-56
- **Query:** `q` (Name einer lesbaren Person, max. 100), `memberId` (Person, die hinzukommt; muss lesbar sein) oder `birthDate` (beim Anlegen), `date` (Standard heute)
- **Response:** `{ "role": "child", "date": "2026-12-01", "items": [{ "membershipId", "model": { "key", "name" }, "names": ["Petra Hofmann"], "hiddenCount": 0, "adults": 2, "children": 1, "maxAdults": 2, "maxChildren": 3, "fits": true }] }` (max. 20, nach Nachname). `fits`: Grenze nach dem Hinzufügen eingehalten oder überschrieben.

#### `POST /internal/v1/memberships/{membershipId}/add-person`

- **Body:** `{ "memberId", "from": "2027-01-01" }`
- **Ablauf:** Unter Sperre der Mitgliedschaft und der Person: Grenzen zum Datum prüfen; die bisherige Zugehörigkeit der Person endet am Vortag.
- **Response:** `200` wie `detail` · **Fehler:** `409 membership-limit-exceeded` mit `errors: [{ "path": "/occupancy/adults", "code": "too_big" }]` (die Oberfläche schlägt eine eigene Mitgliedschaft vor), `409 membership-overlap` (schon in dieser Mitgliedschaft oder eine andere beginnt erst nach `from`)

#### `POST /internal/v1/memberships/{membershipId}/remove-person`

- **Body:** `{ "memberId", "to": "2026-12-31", "ownModelKey": "active" | null }` (`to` = letzter Tag)
- **Ablauf:** Zugehörigkeit endet an `to`; mit `ownModelKey` beginnt am Folgetag eine Einzelmitgliedschaft (Modell aus der Fassung zu diesem Tag). War die Person beitragszahlend, ist danach niemand eingetragen.
- **Response:** `200` wie `detail` · **Fehler:** `400` (`/body/to` vor dem Beginn, `/body/ownModelKey`)

#### `POST /internal/v1/memberships/{membershipId}/change-model`

- **Body:** `{ "modelKey": "family", "from": "2027-01-01" }` (Modell aus der Fassung zu `from`; `from` nicht vor dem Beginn des aktuellen Modells, gleiches Datum ersetzt es)
- **Ablauf:** Grenzen des neuen Modells ohne Ausnahme prüfen; eine Grenz-Ausnahme endet. · V-9, V-10
- **Response:** `200` wie `detail` · **Fehler:** `400` (`/body/modelKey`, `/body/from` `too_small`), `409 membership-limit-exceeded`

#### `POST /internal/v1/memberships/{membershipId}/set-payer`

- **Body:** `{ "kind": "member" | "guardian", "id" }` (eine Option aus `payerOptions`) · V-14
- **Response:** `200` wie `detail` · **Fehler:** `400` (`/body/id`)

#### `POST /internal/v1/memberships/{membershipId}/override-limit`

- **Body:** `{ "reason": "…" }` (max. 500) · V-11; `member.write`, nicht das Admin-Kennzeichen
- **Response:** `200` wie `detail`

---

## 14d. checks – Prüfungen

Seite „Aufgaben“ und ihre Unterseiten (V-13, V-42, V-46). Schema: `libs/shared/src/lib/checks/checks.schema.ts`. Alle Endpunkte tragen `@RequireMember()`, verlangen `member.write` in einem Ensemble (`403`; `summary` auch mit `member.applications`) und berücksichtigen nur Mitglieder, die man schreiben darf. Sie rechnen beim Aufruf; Regeln in [members.md](members.md#seite-aufgaben-v-13-v-42-v-46).

#### `GET /internal/v1/checks/summary`

- **Zweck:** Kacheln der Seite Aufgaben. Jeder Block ist `null` ohne das Recht dafür; `applications` braucht `member.applications`, `changes` und die anderen Blöcke `member.write`. `403` ohne beide Rechte.
- **Response:**

```json
{
  "requests": { "applications": 3, "changes": 2 },
  "violations": { "active": true, "activeFrom": "2026-10-01", "referenceDay": "2027-01-01", "limit": { "current": 2, "upcoming": 0 }, "model": { "current": 0, "upcoming": 4 }, "proof": { "current": 0, "upcoming": 1 } },
  "dataQuality": { "missing-fields": 14, "invalid-email": 3, "minor-without-guardian": 2, "no-membership": 1, "open-consents": 3 },
  "deadlines": { "expired": 3, "expiring": 5 },
  "honors": { "year": 2026, "due": 4, "withoutConsent": 1, "proposals": 2 },
  "forms": { "open": 3, "expired": 1 }
}
```

`limit` = `limit-exceeded`, `proof` = `proof-expiring`, `model` = die übrigen Arten; `current` = Verstöße von heute, `upcoming` = Fälle zum Stichtag (0, solange nicht aktiv). `honors` zählt fürs laufende Jahr fällige Ehrungen und offene Vorschläge bei schreibbaren Mitgliedern; `withoutConsent` ist die Teilmenge der fälligen ohne nötige Einwilligung.

#### `GET /internal/v1/checks/year-end`

- **Response:** `{ "active", "activeFrom", "referenceDay", "today", "items": [Fall] }`: zuerst die Verstöße von heute (`current: true`, `referenceDay` = heute), dann die Fälle zum Stichtag (erst, wenn aktiv)

```json
{
  "id": "limit-exceeded.<membershipId>.<entryId>.2027-01-01",
  "kind": "limit-exceeded",
  "referenceDay": "2027-01-01",
  "current": false,
  "membership": { "id": "…", "isGroup": true, "names": ["Anna Becker", "Tom Becker"], "hiddenCount": 0 },
  "person": { "id": "…", "name": "Tom Becker" },
  "values": { "adults": 3, "maxAdults": 2, "children": 0, "maxChildren": 3, "age": 18 },
  "feeBeforeCents": 9600,
  "feeAfterCents": null,
  "actions": [{ "action": "training-exception", "modelKey": null, "modelName": null, "feeCents": null }, { "action": "own-membership", "modelKey": "active", "modelName": "Aktiv", "feeCents": 6000 }]
}
```

`kind`: `limit-exceeded` | `proof-expiring` (`values.until`, `age`) | `model-outgrown` (`model`, `age`, `successor`) | `single-remaining` (`model`) | `model-removed` (`model`). `person` ist `null` für Fälle ohne Person und bei nicht lesbaren Personen. `feeAfterCents` beim Modellwechsel, `actions[].feeCents` beim eigenen Modell.

#### `POST /internal/v1/checks/year-end/{caseId}/resolve`

- **Body:** `{ "action": "switch-model" | "own-membership" | "training-exception" | "proof-recorded" }` (eine Aktion des Falls)
- **Ablauf:** Fall neu rechnen, Aktion ausführen (Modellwechsel ab Stichtag; Austragen zum Vortag und Einzelmitgliedschaft ab Stichtag; Nachweis ab heute). Bei Verstößen von heute ist der Stichtag heute. Protokoll wie 14c.
- **Response:** `200` wie `year-end` · **Fehler:** `404` (Fall erledigt, Stichtag vorbei oder Reiter nicht aktiv), `400` (`/body/action`), `403`

#### `GET /internal/v1/checks/data-quality`

- **Response:** `{ "items": [{ "id": "missing-fields.<memberId>", "kind": "missing-fields" | "invalid-email" | "minor-without-guardian" | "no-membership", "member": { "id", "name" }, "fields": ["birthDate", "city"], "target": "master-data" | "membership" }] }`. `target` ist der Reiter am Mitglied (`?tab=`). Offene Einwilligungen folgen mit Scheibe 5.

#### `GET /internal/v1/checks/deadlines`

- **Response:** `{ "items": [{ "id", "kind": "training-proof" | "qualification" | "criminal-record", "member": { "id", "name" }, "label": "Juleica" | null, "dueOn": "2026-12-31", "state": "expired" | "expiring", "target": "membership" | "honors" }] }` nach Datum. Ausbildungsnachweise und Wiedervorlagen (nur mit `member.criminal-record`, jüngster Vermerk) abgelaufen oder in den nächsten 60 Tagen; Qualifikationen: jüngste je Typ, abgelaufen oder innerhalb der Erinnerung des Typs (ohne Angabe 2 Monate).

---

## 14e. honors – Ehrungen

Seite „Ehrungen“ (V-18, V-19). Schema: `libs/shared/src/lib/honors/`. Alle Endpunkte tragen `@RequireMember()`. Lesen braucht `member.read` in einem Ensemble und zeigt nur lesbare Mitglieder; Entscheiden und Vergeben brauchen `member.write` für das Mitglied; der Export `member.reports`. Gerechnet wird beim Aufruf mit der Regelfassung, die am 01.01. des Jahres gilt; Regeln in [members.md](members.md#ehrungen-v-18-v-19).

#### `GET /internal/v1/honors/due?year=2027`

- **Response:** `{ "year", "items": [{ "id": "<ruleKey>.<memberId>", "member": { "id", "name" }, "rule": { "key", "name", "awardedBy" }, "basis": [{ "condition", "reachedOn" }], "reachedOn", "consent": "granted" | "missing" | "not-needed", "fromProposal", "canWrite" }], "names": { "rules": { "<key>": "<Name>" }, "types": { "<id>": "<Name>" } } }`. Pflicht-Ehrungen, die im Jahr erreicht werden, plus zugestimmte Vorschläge des Jahres; ohne schon vergebene.

#### `GET /internal/v1/honors/proposals?year=2027`

- **Response:** wie `due`, Einträge `{ "id": "<ruleKey>.<memberId>.<year>", …, "rule": { …, "reason" }, "state": "open" | "agm", "reason" }`. Vorschlagsregeln, die bis Jahresende erreicht sind; „Nicht jetzt“ blendet sie für das Jahr aus, zugestimmte stehen unter `due`.

#### `POST /internal/v1/honors/proposals/{proposalId}/decide`

- **Body:** `{ "decision": "approve" | "later" | "agm", "reason" | null }` (Pflicht, wenn die Regel es verlangt) · **Response:** `200` wie `proposals` · **Fehler:** `400` (`/body/reason`), `403`, `404` (kein offener Vorschlag)
- **Protokoll:** Baustein `honors`, Feld `proposal.<ruleKey>.<year>` alt → neu, Begründung als `….reason`

#### `POST /internal/v1/honors/award`

- **Body:** `{ "items": [{ "memberId", "ruleKey" }] (1–200), "awardedOn", "occasion" | null }` · **Response:** `200` wie `awarded` für das Jahr von `awardedOn` · **Fehler:** `400` (Mitglied nicht lesbar, Regel unbekannt), `403`, `409 conflict` (schon vergeben; dann wird nichts eingetragen)

#### `GET /internal/v1/honors/awarded?year=2027`

- **Response:** `{ "year", "items": [{ "id", "member", "name", "ruleKey", "awardedBy", "awardedOn", "occasion", "consent" }] }`

#### `GET /internal/v1/honors/export?year=2027&format=pdf|xlsx&target=all|association` 📄

- **Zweck:** Ehrungsliste (fällig und vergeben) als PDF oder XLSX. `association` enthält nur Verbandsehrungen und lässt fehlende Einwilligungen weg (V-19, V-40). Jeder Export steht je Mitglied im Protokoll (Art `export`).

## 14f. requests – Anträge

Seite „Anträge“ (V-30, V-57). Änderungsanträge brauchen `member.write` für das Mitglied, Aufnahmeanträge `member.applications` (Verein). Die Liste trägt `@RequireMember()` und zeigt je Recht nur die eine oder andere Art; ohne beide Rechte `403`. Code der Aufnahmeanträge: `apps/api/src/join/`.

#### `GET /internal/v1/requests/inbox?type=all|application|change&state=open|done`

- **Response:** `{ "items": [{ "id", "type": "change" | "application", "name", "memberId", "fields", "state", "createdAt", "validFrom", "application": { "modelName", "age" } | null }], "counts": { "open" } }`, neueste zuerst. Änderungen nur für Mitglieder, die die Person ändern darf; `open` umfasst `open` und `scheduled`. Aufnahmeanträge: `open` = `unconfirmed` und `confirmed`, `done` = `accepted` und `rejected`.

#### `GET /internal/v1/requests/applications/{applicationId}` (`member.applications`)

- **Response:** `{ "id", "state", "createdAt", "confirmedAt", "decidedAt", "decidedBy", "reason", "memberId", "person": { …, "age", "instrument" }, "model", "guardian", "consents": [{ "id", "name", "granted" }], "statuteFrom", "startStatus", "statuses", "ensembles" (eigene mit `member.write`), "accountPermission" }`

#### `POST …/applications/{applicationId}/accept` · `…/reject` · `…/resend-confirmation` (`member.applications`)

- **accept:** `{ "ensembleIds", "statusKey" }` → `{ "memberId", "canCreateAccount" }`. Nur bestätigte Anträge (`409 conflict` sonst). Legt das Mitglied an wie `members/create` (Herkunft `application`, Eintritt heute, Modell aus dem Antrag, unter 18 die erziehungsberechtigte Person als verknüpfte Person); Ensembles nur aus den eigenen `member.write`-Ensembles (`403`). Danach die Einwilligungen mit Form `online`, der Textfassung des Antrags und dem Bestätigungsdatum, unter 16 mit der erziehungsberechtigten Person. Ein Konto entsteht nicht (V-34, V-27).
- **reject:** `{ "reason" }` → `204`, Mail mit Grund an die antragstellende Person · `409 conflict` (schon entschieden).
- **resend-confirmation:** neuer Link, solange unbestätigt · `409 conflict`, `409 mail-not-configured`.

#### `GET /internal/v1/requests/changes/{requestId}` · `POST …/apply` · `POST …/reject`

- **reject-Body:** `{ "reason" }` · **Response:** Antrag · **Fehler:** `404` (nicht sichtbar), `403` (ohne `member.write`), `409 conflict` (schon entschieden)
- **apply:** Liegt `validFrom` nach heute, wird der Antrag `scheduled`; der tägliche Wartungsjob übernimmt ihn am Stichtag (Protokoll mit Person „VM-Web“). Sonst werden die Felder sofort geschrieben, je Feld alt → neu im Protokoll.

## 14g. member-archive – Archiv

#### `GET /internal/v1/member-archive/list?reducesWithinDays=90`

- **Rechte:** `@RequireMember()`, Service verlangt `member.read`. · **Response:** `{ "items": [{ "id", "name", "entryDate", "exitDate", "reason", "ensembles", "reducesOn", "reducedOn", "canDelete" }], "archiveYears", "keepOffices", "today" }` · V-23

#### `POST /internal/v1/member-archive/{memberId}/reduce-now`

- **Rechte:** `member.delete` für das Mitglied · **Response:** `204` · **Fehler:** `409 conflict` (noch nicht ausgetreten, auch bei geplantem Austritt, oder schon reduziert)

## 14h. audit – Protokoll

Nur das Admin-Kennzeichen (`@RequireAdmin()`, V-25).

#### `GET /internal/v1/audit/entries?cursor&limit&memberId&userId&kind&reads&from&to`

- **Response:** `{ "items": [{ "id", "at", "kind", "user": { "id" | null, "name" }, "member": { "id", "name" | null } | null, "block", "field", "oldValue", "newValue", "validFrom", "reads" }], "nextCursor", "labels" }`, neueste zuerst.
- **Lesezugriffe:** ohne `kind` nur mit `reads=include` (Standard `exclude`); `kind=read` gilt immer. Lesezugriffe derselben Person auf dasselbe Mitglied erscheinen als ein Eintrag, bis mehr als fünf Minuten Pause ist: `reads` = `{ "count", "blocks": [Baustein], "from", "to" }`, sonst `null`.
- **`validFrom`:** Beginn des neuen Status bei `status.status` und `exit.status`, sonst `null`.
- **`labels`:** Namen zu Schlüsseln und Ids: `{ "statuses", "exitReasons", "models", "honors", "qualifications", "consents" }`. Daraus macht `describeAudit()` (`libs/shared/src/lib/privacy/audit-description.ts`) in Oberfläche und Export den lesbaren Text.

#### `GET /internal/v1/audit/filter-options` · `GET /internal/v1/audit/export` 📄

- **filter-options:** `{ "users": [{ "id", "name" }], "retentionMonths" }`. **export:** XLSX mit denselben Filtern (höchstens 20 000 Zeilen), Lesezugriffe einzeln, mit denselben lesbaren Texten wie die Oberfläche.

## 14i. forms – Formulare & Rücklauf

Seite „Formulare“ (V-47, V-48). Alle Endpunkte `@RequireMember()`; der Service verlangt `member.write` in einem Ensemble und zeigt nur Mitglieder, die die Person ändern darf (sonst `404`). Code: `apps/api/src/forms/`, Schemas `libs/shared/src/lib/forms/`. Regeln: [members.md](members.md#formulare--qr-code-scheibe-6-v-47-v-48).

#### `GET /internal/v1/forms/overview`

- **Response:** `{ "batches": [{ "id", "createdAt", "kind": "open-consents" | "ensemble" | "members", "ensembleName", "createdBy", "count", "returned", "expired", "pdfAvailable" }], "recent": [{ "memberId", "name", "via": "paper" | "online", "granted": [Name], "grantedBy", "recordedBy", "at" }], "openConsents", "ensembles": [{ "id", "name" }], "today" }`. `openConsents` = nicht ausgetretene Mitglieder mit mindestens einer offenen Einwilligung und ohne offenes Formular.

#### `POST /internal/v1/forms/issue-batch`

- **Body:** `{ "kind": "open-consents" }` · `{ "kind": "ensemble", "ensembleId" }` · `{ "kind": "members", "memberIds": [1–500], "replaceOpen"?: true }` · **Response:** `{ "batchId", "count" }` · **Fehler:** `400` (niemand oder mehr als 500), `403` (Ensemble ohne `member.write`), `404` (Mitglied nicht änderbar)
- Erzeugt je Mitglied einen Code (90 Tage) und das Serien-PDF (Einwilligungserklärung mit QR-Code, dahinter die Datenschutzhinweise, wenn die erzeugte Datenschutzerklärung vollständig ist), sortiert nach Ensemble und Name. Das PDF liegt im Dateispeicher und wird nach 90 Tagen gelöscht. Protokoll: Art `export`, Baustein `forms`, je Mitglied. Mit `replaceOpen` werden offene Formulare der Mitglieder in derselben Transaktion ungültig.

#### `POST /internal/v1/forms/check-batch`

- **Body:** `{ "memberIds": [1–500] }` · **Response:** `{ "eligible": [ids], "withOpenForm": [ids] }`. `eligible` sind die Mitglieder, für die man ein Formular ausstellen darf (änderbar, nicht ausgetreten, nicht reduziert); `withOpenForm` die davon mit offenem Formular. Grundlage für die Rückfrage „überspringen oder neu ausstellen“.

#### `GET /internal/v1/forms/batches/{batchId}/pdf` 📄 · `GET …/forms/privacy-notice` 📄 · `GET …/forms/blank-application` 📄

- **privacy-notice:** Datenschutzhinweise aus der erzeugten Datenschutzerklärung · **Fehler:** `409 privacy-notice-unavailable`. **blank-application:** leerer Aufnahmeantrag mit Modellen und Beiträgen der heutigen Satzung und den Einwilligungsarten.

#### `GET /internal/v1/forms/lookup?code=EW-7K3Q-9M2D`

- **Response:** `{ "code", "state": "open" | "used" | "expired" | "locked" | "invalidated", "issuedOn", "validUntil", "textsFrom", "member": { "id", "name", "memberNumber", "age", "needsGuardian" }, "guardians", "types": [{ "id", "name", "current" }], "today" }`. Der Code darf klein, ohne `EW` und mit Leerzeichen kommen.

#### `POST /internal/v1/forms/{code}/record-paper`

- **Body:** `{ "decisions": [{ "consentTypeId", "decision": "yes" | "no" | null }], "receivedOn", "grantedBy" | null }` · **Response:** wie `lookup` · **Fehler:** `400` (`/body/grantedBy` unter 16), `409 form-code-invalid`. Gespeichert mit Form `paper`, der Textfassung des Formulars und der erfassenden Person; der Code ist danach verbraucht.

#### `POST /internal/v1/forms/{code}/invalidate`

- **Body:** `{ "reissue": boolean }` · **Response:** `{ "batchId" | null }` (neues Formular für das Mitglied) · **Fehler:** `409 form-code-invalid`

## 14j. consent-code – Einwilligung per Formular-Code (öffentlich)

`@Public()`; eine Sitzung wird mitgelesen, wenn es eine gibt (V-48). Unbekannte Codes zählen je IP-Adresse; nach 20 in einer Stunde antworten alle drei Endpunkte `429 rate-limited`.

#### `GET /internal/v1/consent-code/{code}`

- **Response** je Fall: `{ "state": "anonymous", "code", "clubName", "initials", "validUntil", "types": [{ "id", "name", "text" }] }` · `{ "state": "self", …, "name", "needsGuardian", "types": [{ …, "current" }] }` (angemeldet als das Mitglied) · `{ "state": "quick-entry", "code" }` (angemeldet mit `member.write` für das Mitglied) · `{ "state": "foreign" }` · `{ "state": "expired" | "used" | "locked" | "invalid" }`. Texte sind die Fassung, die auf dem Formular steht.

#### `POST /internal/v1/consent-code/{code}/verify`

- **Body:** `{ "birthDate" }` · **Response:** `{ "token", "name", "needsGuardian", "types": [{ "id", "current" }] }` (Token 30 Minuten) · **Fehler:** `400 form-code-mismatch`, nach dem 5. Fehlversuch `423 form-code-locked`, `409 form-code-invalid`

#### `POST /internal/v1/consent-code/{code}/submit`

- **Body:** `{ "token" | null, "decisions": [{ "consentTypeId", "decision": "granted" | "revoked" }], "grantedBy" | null }` · **Response:** `204` · **Fehler:** `401` (Token fehlt oder abgelaufen; ohne Token nur angemeldet als das Mitglied), `403 csrf-invalid` (angemeldet ohne CSRF-Header), `400` (`/body/grantedBy` unter 16), `409 form-code-invalid`. Gespeichert mit Form `form-code`; Protokoll mit Person „Formular-Code“ bzw. dem Mitglied.

## 14k. join – Online-Aufnahmeantrag (öffentlich)

`@Public()`; ausgeschaltet oder ohne E-Mail-Versand antworten alle mit `404` (V-31, V-32).

#### `GET /internal/v1/join/form`

- **Response:** `{ "clubName", "fields", "models": [{ "key", "name", "annualFeeCents", "feeIsMinimum" }], "consents": [{ "id", "name", "text" }], "links": { "statuteUrl", "feeRulesUrl" }, "guardianAge": 18, "today" }`

#### `POST /internal/v1/join/submit`

- **Body:** `{ "firstName", "lastName", "birthDate", "email", "gender", "phone", "street", "postalCode", "city", "instrument", "modelKey", "consents": [{ "consentTypeId", "granted" }], "guardian": { "firstName", "lastName", "phone", "email", "agrees": true } | null, "statuteAccepted": true, "website": "" }` · **Response:** `204`
- **Fehler:** `400` (Pflichtfelder nach Einstellung, Modell nicht wählbar, Einwilligung nicht abgefragt, unter 18 ohne `guardian`), `429 rate-limited` (mehr als 5 Anträge je IP und Stunde).
- Legt den Antrag als `unconfirmed` an (mit den aktuellen Textfassungen der Einwilligungen und der gültigen Satzungsfassung) und schickt die Mail mit dem Link `<PUBLIC_BASE_URL>/aufnahme/bestaetigen/<Token>`. Ist `website` (Honeypot) gefüllt, antwortet der Endpunkt `204`, ohne etwas zu speichern.

#### `POST /internal/v1/join/confirm`

- **Body:** `{ "token" }` · **Response:** `{ "state": "confirmed" | "already-confirmed" }` · **Fehler:** `404`. Die Frontend-Seite ruft das erst auf, nachdem sie geöffnet wurde; ein Link-Scanner bestätigt nichts.

## 14l. member-import – Import

Seite „Import“ (V-51 bis V-55). Alle Endpunkte `@RequireMember()`; der Service verlangt je nach Art des Laufs `member.create` (neue Mitglieder) oder `member.write` (Aktualisieren) in einem Ensemble. Ein Lauf gehört der Person, die ihn hochgeladen hat (Admins sehen alle; sonst `404`). Code: `apps/api/src/member-import/`, Schemas `libs/shared/src/lib/member-import/`. Regeln: [members.md](members.md#import-scheibe-8-v-51-bis-v-55).

#### `POST /internal/v1/member-import/upload`

- **Body:** `{ "mode": "create" | "update", "fileName", "columns": ["Vorname", …], "rows": [["Anna", …], …] }`. Die CSV liest der Browser selbst (wie beim Stück-Import) und schickt nur Kopfzeile und Zellen; höchstens 2000 Zeilen, 500 Spalten und 500 Zeichen je Zelle (`IMPORT_LIMITS`). Spalten ohne Namen und ohne Daten lässt der Browser schon beim Lesen weg (Alt-Systeme und Excel hängen oft leere Spalten an); Zellen mit mehr als 500 Zeichen schickt er leer und nennt sie mit Zeile und Spalte. Die Anfrage darf wie beim Stück-Import bis 10 MB groß sein. Die API trimmt Zellen, benennt leere Spaltennamen „Spalte n“ und lässt leere Zeilen weg.
- **Response:** `{ "runId", "columns", "rowCount" }` · **Fehler:** `400 validation-failed` (Grenzen überschritten), `400 import-invalid-file` (keine Zeile mit Daten), `413` (über 10 MB).

#### `GET /internal/v1/member-import/{runId}/mapping`

- **Response:** `{ "runId", "mode", "state", "fileName", "rowCount", "columns": [{ "index", "header", "target", "samples", "distinct", "suggestedType" }], "targets": [{ "key", "kind": "text" | "date" | "value" | "consent" | "custom", "required", "label", "fieldType" | null }], "values": { "gender" | "status" | "model" | "ensembles" | "consent": [{ "value", "label" }], "fields": { "field:<id>": [{ "value", "label" }] } }, "defaultStatus": { "key", "name" } | null, "canCreateFields", "valueMapping" }`. `target` ist die gespeicherte Zuordnung oder ein Vorschlag aus dem Spaltennamen; Ensembles nur die eigenen mit `member.write`. Eigene Felder (V-2) haben den Schlüssel `field:<id>`; `suggestedType` ist der vorgeschlagene Feldtyp für eine neue Spalte, `canCreateFields` = Recht `member.settings`.

#### `POST /internal/v1/member-import/{runId}/set-mapping`

- **Body:** `{ "columns": [{ "index", "target" | null }], "valueMapping": { "<Feld>": { "<Wert>": "<Schlüssel>" | null } }, "saveMapping" }` · **Response:** wie `preview` · **Fehler:** `400` (`missing_firstName`, `missing_lastName`, im Modus `update` `missing_match`; Feld doppelt), `409 import-not-ready` (schon übernommen)

#### `POST /internal/v1/member-import/{runId}/create-fields`

- **Recht:** `member.settings` (V-2, V-52). Legt eigene Mitgliederfelder für Spalten an; Auswahlwerte aus den Werten der Spalte.
- **Body:** `{ "fields": [{ "index", "name", "type", "purpose" }] }` · **Response:** `200 { "mapping": wie GET mapping, "created": [{ "index", "target": "field:<id>", "valueMapping": { "<Wert>": "<Auswahl-ID>" } }] }` · **Fehler:** `400` je Feld unter `/body/fields/<i>/…`: `name_taken`, `too_many_options` (über 100 Werte), `no_options`, `invalid_value` (Spalte doppelt oder unbekannt); `409 import-not-ready`. Die Zuordnung selbst speichert erst `set-mapping`. Protokoll im Baustein `member-fields`.

#### `GET /internal/v1/member-import/{runId}/preview?filter=all|error|duplicate|family|unmatched|ok`

- **Response:** `{ "runId", "mode", "state", "counts": { "ok", "error", "duplicate", "unmatched", "unchanged", "skipped", "families" }, "families": [{ "key", "kind": "family" | "same-address", "address", "names", "accepted" }], "familyModel", "guardians": [{ "childRowId", "childName", "candidates": [{ "rowId", "name", "accepted" }] }], "gaps": { "membership", "ensemble", "entryDate", "status" }, "defaults", "defaultOptions": { "models", "ensembles", "statuses" }, "defaultStatus", "rows": [{ "id", "rowNumber", "state", "name", "values", "errors": [{ "field", "code", "otherRow"? }], "warnings": [{ "field", "code" }], "duplicateOf", "matched", "changes": [{ "field", "before", "after" }], "familyKey" }] }`. Wird bei jedem Aufruf aus den Rohdaten neu berechnet. Das Feld `person` steht für die ganze Zeile (Person doppelt in der Datei), `otherRow` nennt die Zeile, in der sie zuerst vorkommt. `gaps` zählt die nicht übersprungenen Zeilen ohne die Angabe.

#### `POST …/{runId}/resolve-row` · `accept-family` · `accept-guardian` · `set-defaults`

- **resolve-row:** `{ "action": "skip" | "include", "rowId" }` oder `{ "action": "edit", "rowId", "values": { "<Feld>": "<Wert>" | null } }` · **accept-family:** `{ "familyKey", "accept" }`
- **accept-guardian:** `{ "childRowId", "guardianRowId", "accept" }`, nur Vorschläge aus `guardians` (sonst `400`)
- **set-defaults:** `{ "modelKey" | null, "ensembleIds", "statusKey" | null, "entryDate" | null }`, gilt für alle Zeilen ohne die Angabe. `400` bei Gruppenmodell, fremdem Ensemble, unbekanntem Status oder Datum in der Zukunft
- Alle antworten wie `preview`. Die letzten drei gibt es nur im Modus `create` (`409 import-not-ready`).

#### `POST /internal/v1/member-import/{runId}/commit`

- **Response:** `{ "created", "updated", "skipped", "memberIds", "rollbackUntil" }` · **Fehler:** `409 import-not-ready` (Fehler oder Doppelte offen, schon übernommen; bei einem Fehler beim Anlegen mit der Zeilennummer, bereits angelegte werden wieder entfernt). Protokoll: Baustein `member-import`.

#### `POST /internal/v1/member-import/{runId}/rollback`

- **Response:** `204` · **Fehler:** `409 import-rollback-expired` (Frist vorbei), `409 import-rollback-blocked` (Mitglieder danach bearbeitet oder anderswo als erziehungsberechtigt verknüpft: `errors` mit `/members/<id>`, Code `edited`).

#### `GET /internal/v1/member-import/{runId}/rollback-blockers`

- **Response:** `{ "items": [{ "memberId", "name", "memberNumber", "reason": "edited" | "guardian" }], "hiddenCount" }`. Namen nur von Mitgliedern, die die Person sehen darf (V-56); der Rest steht in `hiddenCount`.

#### `GET /internal/v1/member-import/{runId}/result`

- **Response:** `{ "runId", "mode", "state", "fileName", "counts": { "created", "updated", "skipped" }, "committedAt", "rollback", "batch": { "id", "createdAt", "pdfAvailable" } | null }`. `batch` ist die jüngste Serie aus `forms/issue-batch` zu diesem Lauf.

#### `GET /internal/v1/member-import/history`

- **Response:** `{ "items": [{ "id", "mode", "fileName", "state", "createdAt", "createdBy", "committedAt", "counts": { "created", "updated" }, "rollback": { "state": "possible" | "expired" | "edited" | "none", "blockedCount", "until" } }] }` (die letzten 30).

`POST forms/issue-batch` nimmt zusätzlich `{ "kind": "import", "importRunId" }` und erzeugt das Serien-PDF für alle Mitglieder eines übernommenen Erstimports (V-55).

---

## 14m. reports – Berichte

`@RequireMember()`; der Service verlangt `member.reports` in mindestens einem Ensemble (`403`). Alle Antworten tragen `complete` (siehe [members.md › Berichte](members.md#berichte--kommunikation-scheibe-9-v-35-bis-v-45)). V-35 bis V-43.

| Endpunkt | Query | Response |
|---|---|---|
| `GET reports/catalog` | – | `{ "items": [{ "key", "group": "agm" \| "federation" \| "admin" }], "complete", "canHonors" }` |
| `GET reports/association-stats` | `date` | `{ "date", "groups": [{ "group": { "min", "max" \| null }, "active", "passive", "total" }], "withoutBirthDate", "totals" }`, Geschlechter `{ "female", "male", "diverse", "unknown" }` |
| `GET reports/development` | `year` | `{ "year", "startCount", "endCount", "entries", "withoutEntryDate", "exits", "deaths", "net", "exitReasons": [{ "key", "name", "count" }] }` |
| `GET reports/age-structure` | `date` | `{ "date", "groups": [{ "group", "counts", "total" }], "withoutBirthDate", "averageAge", "youngest", "oldest" }` |
| `GET reports/birthdays-anniversaries` | `year` | `{ "year", "items": [{ "member", "kind": "birthday" \| "anniversary", "on", "years" }], "withoutConsent" }` |
| `GET reports/voting-list` | `date` | `{ "date", "minAge", "items": [{ "member" ("Nachname, Vorname"), "status", "birthDate" }], "notListed": [{ "reason": "status" \| "age" \| "no-birth-date", "count" }] }` |
| `GET reports/qualifications` | `date` | `{ "date", "items": [{ "member", "qualification", "acquiredOn", "validUntil", "state" }], "criminalRecords": [...] \| null }` (nur mit `member.criminal-record-read`) |
| `GET reports/data-quality` | – | `{ "quality": [wie checks/data-quality], "expired": [Fristen mit Stand abgelaufen] }` |
| `GET reports/{report}/export` 📄 | `format=pdf\|xlsx`, `year`, `date` | Datei; Protokoll `export`, Baustein `reports` |

## 14n. mailing – Verteiler & E-Mail

`@RequireMember()`; alle Endpunkte brauchen `member.reports` in einem Ensemble (`403`). V-44, V-45.

Filter (`RecipientFilter`): `{ "ensembleIds", "statusKeys", "modelKeys", "minAge" | null, "maxAge" | null, "votingOnly", "qualificationTypeId" | null, "target": "members" | "guardians" | "both" }`.

| Endpunkt | Body | Response / Fehler |
|---|---|---|
| `GET mailing/filter-options` | – | `{ "ensembles", "statuses", "models", "qualificationTypes", "mailConfigured" }` |
| `POST mailing/recipients/resolve` | `{ "filter", "necessary" }` | `{ "complete", "recipients": [{ "email", "name", "via": "member" \| "guardian", "forNames" }], "excluded": [{ "member", "reason": "no-email" \| "no-consent" }] }`; Protokoll `read` je Person |
| `POST mailing/recipients/export` 📄 | wie resolve | XLSX (Empfänger, Ausgenommen); Protokoll `export` |
| `GET mailing/lists` · `POST lists/save` · `POST lists/{listId}/delete` | `{ "name", "filter" }` | `{ "items": [{ "id", "name", "filter", "updatedAt", "updatedBy" }] }`; gleicher Name überschreibt |
| `GET mailing/templates` · `POST templates/save` · `POST templates/{templateId}/delete` | `{ "id" \| null, "name", "subject", "body", "necessary" }` | `{ "items": [...] }` · `409 name-taken`, `400 unknown_placeholder` |
| `POST mailing/send` | `{ "filter", "listId" \| null, "subject", "body", "necessary" }` | `{ "sendId", "recipients" }` · `409 mail-not-configured`, `400` (`/body/filter` `too_small`: keine Empfänger); Protokoll `mail` je Mitglied |
| `POST mailing/test` | `{ "subject", "body", "necessary" }` | `{ "sentTo" }` · `409 mail-no-address`, `409`/`502 mail-not-configured` |
| `GET mailing/history` | – | `{ "items": [{ "id", "createdAt", "by", "listName", "subject", "necessary", "recipients", "sent", "failed", "state": "queued" \| "sending" \| "done" }] }` |
| `POST mailing/unsubscribe` 🌐 | `{ "token" }` | `{ "unsubscribedOn" }` · `404` (unbekanntes Token), `429 rate-limited`. Ein zweiter Aufruf mit demselben Token antwortet wieder `200` |

## 14o. accounting – Buchhaltung

Regeln: [accounting.md](accounting.md). Schemas: `libs/shared/src/lib/accounting/accounting.schema.ts`, `claims.schema.ts` und `donations.schema.ts`. Beträge sind ganze Cent mit Vorzeichen. Alle Pfade unter `/internal/v1/accounting`. „Mitglied“ heißt: Der Service liefert nur, was die Person nach BU-2 sehen darf, und ohne jedes `accounting.*`-Recht 403. Ausgenommen sind `nav-counts`, `receipts/{receiptId}/file` und die mit „jedes Mitglied“ markierten Erstattungen: Sie liefern jeder angemeldeten Person nur Eigenes.

| Endpunkt | Recht | Zweck |
| --- | --- | --- |
| `GET nav-counts` · `GET overview` · `GET options` | Mitglied | Zähler der Seitenleiste, Übersicht, Auswahllisten für Formulare |
| `GET entries?view&sort&q&accountId&from&to&cursor` | Mitglied | Journal mit Summe |
| `GET entries/{entryId}/details` | Mitglied | Buchung mit Teilen, Belegen und Verlauf |
| `POST entries/create` | `accounting.book` | Entwurf für Buchung oder Umbuchung, 201 mit `id` |
| `POST entries/{entryId}/update-details` · `/delete` | `accounting.book` | nur Entwürfe, sonst `entry-posted` |
| `POST entries/{entryId}/post` | `accounting.book` | festschreiben (BU-5, BU-9) |
| `POST entries/{entryId}/reverse` | `accounting.book` | Storno, 201 mit `id` der Gegenbuchung (BU-6) |
| `POST entries/{entryId}/link-receipt` · `/unlink-receipt` | `accounting.book` | Beleg verknüpfen; lösen nur, solange nicht festgeschrieben |
| `GET receipts?view&q&cursor` · `GET receipts/{receiptId}/file` 📄 | Mitglied | Belege |
| `POST receipts/upload?ensembleId` 📤 | `accounting.receipts` | mehrere Dateien, XML nur als XRechnung |
| `POST receipts/create-own` | `accounting.receipts` | Eigenbeleg als PDF |
| `POST receipts/{receiptId}/delete` | Mitglied | braucht `accounting.receipts` im Ensemble des Belegs; nur unverknüpft |
| `POST receipts/{receiptId}/create-entry` | `accounting.book` | Entwurf aus dem Beleg |
| `GET claims/options` · `GET claims/mine?cursor` | jedes Mitglied | Kassen, Projekte, Kilometerpauschale, IBAN aus dem eigenen Profil (`profileIban`, BU-20) und aus der letzten Erstattung (`lastIban`); eigene Erstattungen (BU-13) |
| `POST claims/create` 📤 | jedes Mitglied | Feld `meta` als JSON, `files` in der Reihenfolge der Ausgaben mit `kind` = `receipt`; `travel` und `missing` (mit `reason`) haben keine Datei; 201 mit `id` (BU-13, BU-16, BU-21) |
| `GET claims?view&cursor` | Mitglied | Erstattungen der sichtbaren Ensembles, `view` = `open`, `approved`, `all` |
| `GET claims/{claimId}/details` | jedes Mitglied | eigene oder sichtbare Erstattung, sonst 404 (BU-14); `missingReason` je Ausgabe ohne Beleg (BU-21); `ibanMissing`, wenn vor der Auszahlung die IBAN fehlt (BU-17) |
| `POST claims/{claimId}/approve` | `accounting.book` | Entwurf mit Belegen, 201 mit `id` der Buchung (BU-15) |
| `POST claims/{claimId}/reject` · `/withdraw-decision` | `accounting.book` | ablehnen mit Grund; Annahme zurückziehen (BU-15); `create`, `approve`, `reject` und `entries/{entryId}/post` verschicken danach E-Mails (BU-19) |
| `POST claims/{claimId}/delete` | jedes Mitglied | nur die eigene, solange nicht angenommen (BU-14) |
| `GET claims/{claimId}/donation-certificates/draft` | `accounting.book` | Vorbelegung: Anschrift, Betrag, Tag, was fehlt, welche Bestätigung ersetzt würde (BU-18) |
| `POST claims/{claimId}/donation-certificates/create` | `accounting.book` | Zuwendungsbestätigung als PDF, 201 mit `id` des Belegs; `replacesId` nennt die bisherige, sonst `donation-certificate-exists` (BU-18) |
| `GET accounts` · `GET accounts/{accountId}/history` | Mitglied | Konten mit Stand, Verlauf des Stands |
| `POST accounts/create` · `accounts/{accountId}/update-details` · `/archive` · `/restore` | `accounting.book` | Konten (BU-1) |
| `GET closing?year` | `accounting.close` oder `accounting.audit` | Monate, Prüfpunkte, Prüfkette |
| `POST closing/close-month` · `closing/close-year` | `accounting.close` | Abschluss (BU-10) |
| `GET report?year&ensembleId` · `GET report/export` 📄 · `GET journal/export` 📄 | Mitglied | Berichte als JSON, PDF, XLSX; Journal als CSV (BU-11) |
| `GET audit?year` | Mitglied | Kassenprüfung |
| `POST audit/set-balance` · `audit/questions/create` · `audit/questions/{questionId}/resolve` · `audit/finish` | `accounting.audit` | Bestände, Rückfragen, Abschluss (BU-12) |
| `POST audit/questions/{questionId}/answer` | Mitglied | wer prüft oder auf dem Konto buchen darf |
| `GET audit/export?year` 📄 | `accounting.audit` | ZIP mit Bericht, Journal und Belegen |
| `GET settings` · `POST settings/update-tax` · `POST {categories,areas,projects}/create` · `…/{id}/update-details` | `accounting.settings` | Stammdaten (BU-3); `update-tax` setzt auch `claimIbanDays` (BU-17); `claimMails` in `update-tax` schaltet die E-Mails zu Erstattungen (BU-19) |
| `POST settings/update-donations` | `accounting.settings` | Angaben zur Gemeinnützigkeit, auch unvollständig (BU-18) |

---

## 15. Übersicht

| Feature | GET | POST | gesamt | davon 📄 / 📤 |
| --- | --- | --- | --- | --- |
| `auth` | 5 | 1 | 6 | 1 / 0 |
| `me` | 23 | 11 | 34 | 5 / 0 |
| `uploads` | 2 | 1 | 3 | 0 / 1 |
| `review` | 3 | 2 | 5 | 1 / 0 |
| `scores` | 10 | 9 | 19 | 2 / 0 |
| `voices` | 2 | 7 | 9 | 0 / 0 |
| `folders` | 5 | 7 | 12 | 0 / 0 |
| `events` | 5 | 5 | 10 | 0 / 0 |
| `tags` | 1 | 3 | 4 | 0 / 0 |
| `print` | 2 | 0 | 2 | 1 / 0 |
| `system` | 14 | 28 | 42 | 0 / 1 |
| `public/legal` | 2 | 0 | 2 | 0 / 0 |
| `member-settings` | 9 | 17 | 26 | 0 / 0 |
| `members` | 21 | 25 | 46 | 1 / 0 |
| `memberships` | 2 | 5 | 7 | 0 / 0 |
| `checks` | 4 | 1 | 5 | 0 / 0 |
| `honors` | 4 | 2 | 6 | 1 / 0 |
| `requests` | 3 | 5 | 8 | 0 / 0 |
| `member-archive` | 1 | 1 | 2 | 0 / 0 |
| `audit` | 3 | 0 | 3 | 1 / 0 |
| `forms` | 5 | 3 | 8 | 3 / 0 |
| `consent-code` | 1 | 2 | 3 | 0 / 0 |
| `join` | 1 | 2 | 3 | 0 / 0 |
| `member-import` | 4 | 7 | 11 | 1 / 1 |
| `accounting` | 21 | 36 | 57 | 4 / 2 |
| **Summe** | **153** | **180** | **333** | **21 / 5** |

Plus `GET /health`. `POST me/downloads/selection-zip` zählt als POST und als 📄.

Abdeckung der Muss-Anforderungen: R-1 bis R-7, A-1 bis A-6, M-1 bis M-9, N-1 bis N-12, N-14 bis N-17, N-19, D-1 bis D-3, D-7, S-1 bis S-5, S-7. Ohne API-Anteil: D-4, D-5 (lokaler Druckservice), N-13 (Tastenkürzel, nur Frontend, nutzt `previousUploadId`/`nextUploadId`), N-18 (Sammel-PDF wird im Browser aufgeteilt und über `uploads/sheets/upload` gesendet). D-6 (Druckregeln) ist inzwischen enthalten. Bewusst nicht enthalten: A-7, M-10, S-6.

---

## 16. Offene Fragen & Annahmen

### Entschieden (2026-11-15)

| # | Frage | Entscheidung |
| --- | --- | --- |
| F-1 | Wie bekommt jemand Systemrechte? | Rollen haben keinen Geltungsbereich. Enthält eine Rolle ein Vereinsrecht, gilt es vereinsweit, egal in welchem Ensemble die Rolle vergeben ist. Keine separaten Vereinsrollen. |
| F-2 | Hochladen und persönliche Tags | Hochladen nur mit Recht `sheet.upload` (weicht von N-10 „alle Mitglieder“ ab). Persönliche Tags darf jede:r. |
| F-3 | Erster Start / Standard-Ensemble | Ensembles bilden eine Hierarchie, Rechte ergänzen sich nach unten. Die oberste Ebene (Wurzel) und die Rolle `admin` werden beim ersten Start automatisch angelegt. Standard-Ensemble und Standardrolle für neue Konten sind ab Werk Wurzel-Ensemble und `admin` und werden in der Konfiguration geändert. |
| F-4 | Geltung von `sheet.approve` | Ensemble (mind. eines). |
| F-5 | Basis der Vollständigkeit | Wählbares Ensemble, Ersatz zählt separat. |
| F-7 | Ersatz bei ZIP/Druck | `substitutes`, Standard `fallback`. |
| F-8 | Druck-PDF-Format | Marschbuch: zwei Karten 175 × 125 mm je A4-Blatt, nur einseitig, Cut & Stack in Stapeln zu 10 Blättern (D-8). Sonst A4 oder A3 nach Druckregel, 5 mm Rand, einpassen, ein PDF je Stück, keine Leerseiten; Druckseiten per `VMWeb-Print-Sides`. |
| H-1 | Mein Bereich und Hierarchie | Mitglieder sehen freigegebene Mappen/Events ihrer Ensembles **und aller Unter-Ensembles**. |
| H-2 | Erste Person | Rolle `admin` im Wurzel-Ensemble **und** Admin-Kennzeichen. |
| H-3 | Standardwerte für neue Konten | Ab Werk Wurzel-Ensemble + Rolle `admin`; in der Konfiguration änderbar. |
| H-4 | Wurzel-Ensemble | Name anfangs „Verein“, umbenennbar. Zu Beginn ohne Besetzung; eine Besetzung kann wie bei jedem Ensemble gesetzt werden (`set-lineup`, `apply-lineup-template`). |
| F-6 | Vereins-Tags in Mein Bereich | Tags sind nur zusätzliche Filter; sichtbar sind nur Stücke aus freigegebenen Mappen/Events. |
| F-9 | Drucken aus der Notenverwaltung | Auch beliebige Stücke, Mappen und Events mit dem jeweiligen Sehen-Recht. |
| F-10 | Export-Format | CSV (UTF-8 mit BOM, `;`). |
| F-11 | Doppelte Blätter | Pro Stück und Stimme genau ein Dokument, egal wie viele Seiten. Ersetzen in der Prüfung braucht zusätzlich `score.delete`. |
| F-12 | Anmelde-Banner | Text. |
| F-13 | Eigene Felder verwalten | `score.edit` oder `config.edit`; Löschen `score.delete` oder `config.edit`. |
| F-14 | Sitzungsdauer | Gleitend 14 Tage, absolut 90 Tage, per Umgebungsvariable. |
| F-15 | Kontolöschung | Im MVP; Uploads/Blätter bleiben ohne Namen („Gelöschte:r Benutzer:in“). |
| F-16 | Reihenfolge Instrumente/Stimmen | Manuell umsortierbar (`instruments/reorder`, `instruments/{id}/reorder-voices`). |
| B-1 | Standardrolle `admin` ab Werk | Warn-Banner, solange die Standardrolle Vereinsrechte hat; Rollen mit Vereinsrechten sind markiert (`hasClubPermissions`). |
| B-2 | Vollständigkeit „0/0“ bei Wurzel ohne Besetzung | So lassen. |
| D-a/b/c | Datenbank | siehe [db-schema.md](db-schema.md#entscheidungen-zum-schema) |

### Offen

Keine offenen Fragen. Laut Anforderungen bleibt nur die Feinabstimmung der Standardrollen (R-5).

### Annahmen

1. **Begriffe/Code:** Stück = `score`, Notenblatt (PDF einer Stimme) = `sheet`, Mappe = `folder`, Stimme = `voice`, Besetzung = `lineup`, Ersatzstimme = `substitute`, Vereins-Tag = `club tag`, persönlicher Tag = `personal tag`, Ensemble-Hierarchie = Baum über `parentId`.
2. **Stimmen-Name:** Eine Stimme speichert den vollen Anzeigenamen („Trompete 1 in B“) und verweist auf ihr Instrument; der Name wird nicht zusammengesetzt (Schwachstelle 3).
3. **Mappen-Nummern** sind Text (`12`, `12a`, `A3`), eindeutig je Mappe, natürlich sortiert.
4. **Event-Datum** ist ein reines Datum ohne Uhrzeit; „vergangen“ ab dem Folgetag (Zeitzone des Servers, `TZ`, Standard `Europe/Berlin`).
5. **Setlist:** jedes Stück höchstens einmal pro Event; Reihenfolge wird immer komplett gesetzt (`set-setlist`).
6. **Sichtbarkeit ohne Recht → 404**, sichtbar aber ohne Schreibrecht → 403.
7. **Uploads:** max. 50 Dateien, je 50 MB (Umgebungsvariable), nur PDF; alle Dateien werden vor dem Speichern geprüft (ein 415 für alle Fehler). Der angezeigte Dateiname kommt aus `meta.items[].fileName` (UTF-8), nicht aus dem Multipart-Header. Originale bleiben gespeichert; das Aufräumen 30 Tage nach der Entscheidung ist **noch nicht umgesetzt** (geplant mit einem Wartungsjob, `uploads.file_key` wird dann `null`, die Vorschau antwortet 404).
8. **Blatt-Erzeugung:** Annehmen schreibt ein neues PDF (pdf-lib: Seiten auswählen, `setRotation`, Crop-/Media-Box); das Original wird nicht verändert.
9. **Mitglieder ohne Ensemble** (alle Mitgliedschaften entfernt) sind angemeldet, sehen aber leere Listen (kein 403), damit Profil und Stimmenwahl funktionieren.
10. **Archivierte Ensembles** tauchen nicht in Mein Bereich, Auswahllisten und Druck auf; Mappen/Events bleiben in der Verwaltung mit `ensembleId`-Filter sichtbar.
11. **Gesperrte Konten** behalten ihre Daten; Sperren beendet alle Sitzungen (Sitzungsindex pro Benutzer im `ICacheService`).
12. **Seitenzahlen** werden beim Erzeugen eines Blatts gespeichert, nicht bei jedem Aufruf gelesen.
13. **RP-initiated Logout** (A-6, Soll) ist umgesetzt: Das ID-Token bleibt in der Sitzung und geht beim Abmelden als `id_token_hint` an den Identity-Server.
14. Workspace-Hinweis für Scheibe 1: `nx build shared` scheitert derzeit am Nx-Sync-Generator, weil im Root kein `tsconfig.json` liegt. Das wird im Grundgerüst behoben.
