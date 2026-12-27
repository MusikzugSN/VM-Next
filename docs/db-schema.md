# VM-Web Datenbankschema (Entwurf)

Stand: 2026-11-15 · Status: **Entwurf zur Freigabe** · MySQL 8 mit Drizzle · Grundlage: [api.md](api.md), [requirements.md](requirements.md)

Wird in Scheibe 1 bzw. in den Scheiben, die die Tabellen brauchen, als Drizzle-Schema unter `apps/api/src/db/schema/` umgesetzt.

## Konventionen

- Tabellen und Spalten in `snake_case`, Tabellennamen im Plural. Drizzle-Objekte in `camelCase`.
- Primärschlüssel `id varchar(36)` (UUID v7, in der Anwendung erzeugt). Verbindungstabellen haben zusammengesetzte Primärschlüssel.
- Zeitpunkte `timestamp`, reine Daten `date`. `created_at`/`updated_at` überall, wo Daten bearbeitet werden.
- Namen, die eindeutig sein müssen, haben einen Unique-Index auf `lower(name)` (Groß-/Kleinschreibung egal).
- Dateien (PDFs, Logo) liegen im `IFileStorage`; in der Datenbank steht nur der `file_key`.
- Sitzungen liegen **nicht** in der Datenbank, sondern im `ICacheService` (vorerst In-Memory).
- Fremdschlüssel: `CASCADE` bei reinen Zuordnungen, `RESTRICT` wo Löschen fachlich verhindert wird (Stimme mit Blättern), `SET NULL` für Personenbezug (Datenschutz-Löschung).

## UML-Klassendiagramm

Legende: `PK` Primärschlüssel, `FK` Fremdschlüssel, `UK` eindeutig, `null` = darf leer sein.

### 1. Benutzer, Ensembles, Rollen, Konfiguration

```mermaid
classDiagram
  direction LR

  class users {
    varchar(36) id PK
    text oidc_sub UK
    text name
    text email null
    text picture_url null
    bool is_admin
    user_status status
    timestamp last_login_at null
    timestamp created_at
    timestamp updated_at
  }

  class ensembles {
    varchar(36) id PK
    varchar(36) parent_id FK null
    text name
    bool is_root
    timestamp archived_at null
    timestamp created_at
    timestamp updated_at
  }

  class memberships {
    varchar(36) user_id PK,FK
    varchar(36) ensemble_id PK,FK
    varchar(36) role_id FK
    timestamp created_at
  }

  class roles {
    varchar(36) id PK
    text default_key UK null
    text name UK
    timestamp created_at
    timestamp updated_at
  }

  class role_permissions {
    varchar(36) role_id PK,FK
    text permission PK
  }

  class user_voices {
    varchar(36) user_id PK,FK
    varchar(36) voice_id PK,FK
    int position
  }

  class club_settings {
    int id PK = 1
    text club_name
    bool login_auto_redirect
    text logo_file_key null
    text logo_mime null
    text login_banner null
    varchar(36) default_ensemble_id FK null
    varchar(36) default_role_id FK null
    enum upload_image_mode
    timestamp updated_at
  }

  class legal_documents {
    varchar(16) document PK
    varchar(16) mode null
    text url null
    json accepted_template null
    timestamp accepted_at null
    varchar(64) published_hash null
    date as_of null
    timestamp updated_at
  }

  class legal_data {
    int id PK = 1
    json imprint_data
    json privacy_data
    timestamp updated_at
  }

  class system_state {
    text key PK
    json value
    timestamp updated_at
  }

  class voices {
    varchar(36) id PK
  }

  ensembles "0..1 parent" <-- "0..* children" ensembles : parent_id
  users "1" -- "0..*" memberships
  ensembles "1" -- "0..*" memberships
  roles "1" -- "0..*" memberships
  roles "1" *-- "0..*" role_permissions
  users "1" *-- "0..*" user_voices
  voices "1" -- "0..*" user_voices
  club_settings "0..*" --> "0..1" ensembles : default_ensemble_id
  club_settings "0..*" --> "0..1" roles : default_role_id
```

### 2. Stimmen, Stücke, Blätter, Uploads, Felder, Tags

```mermaid
classDiagram
  direction LR

  class instruments {
    varchar(36) id PK
    text name UK
    int position
    timestamp created_at
  }

  class voices {
    varchar(36) id PK
    varchar(36) instrument_id FK
    text name UK
    int position
    timestamp created_at
    timestamp updated_at
  }

  class voice_substitutes {
    varchar(36) voice_id PK,FK
    varchar(36) substitute_voice_id PK,FK
    int position
  }

  class ensemble_lineup_voices {
    varchar(36) ensemble_id PK,FK
    varchar(36) voice_id PK,FK
    int position
    int copies
  }

  class scores {
    varchar(36) id PK
    text title
    text composer null
    text arranger null
    text publisher null
    text publisher_number null
    int duration_seconds null
    timestamp created_at
    timestamp updated_at
  }

  class field_definitions {
    varchar(36) id PK
    int entity
    text name UK
    varchar(500) purpose null
    field_type type
    bool required
    int position
    timestamp created_at
  }

  class field_options {
    varchar(36) id PK
    varchar(36) field_id FK
    text label
    int position
  }

  class score_field_values {
    varchar(36) score_id PK,FK
    varchar(36) field_id PK,FK
    json value
  }

  class sheets {
    varchar(36) id PK
    varchar(36) score_id FK
    varchar(36) voice_id FK
    text file_key
    int page_count
    bigint size_bytes
    varchar(36) upload_id FK null
    varchar(36) approved_by FK null
    timestamp approved_at
  }

  class uploads {
    varchar(36) id PK
    varchar(36) uploaded_by FK null
    text file_name
    text file_key null
    int page_count
    bigint size_bytes
    varchar(36) score_id FK null
    varchar(36) voice_id FK null
    upload_status status
    text rejection_reason null
    varchar(36) decided_by FK null
    timestamp decided_at null
    timestamp created_at
  }

  class club_tags {
    varchar(36) id PK
    text name UK
    timestamp created_at
  }

  class score_club_tags {
    varchar(36) score_id PK,FK
    varchar(36) tag_id PK,FK
  }

  class personal_tags {
    varchar(36) id PK
    varchar(36) user_id FK
    text name
    timestamp created_at
  }

  class score_personal_tags {
    varchar(36) personal_tag_id PK,FK
    varchar(36) score_id PK,FK
  }

  class ensembles {
    varchar(36) id PK
  }
  class users {
    varchar(36) id PK
  }

  instruments "1" -- "0..*" voices
  voices "1" *-- "0..*" voice_substitutes : voice_id
  voices "1" -- "0..*" voice_substitutes : substitute_voice_id
  ensembles "1" *-- "0..*" ensemble_lineup_voices
  voices "1" -- "0..*" ensemble_lineup_voices
  field_definitions "1" *-- "0..*" field_options
  scores "1" *-- "0..*" sheets
  voices "1" -- "0..*" sheets
  uploads "0..1" -- "0..1" sheets : upload_id
  scores "0..1" -- "0..*" uploads
  voices "0..1" -- "0..*" uploads
  users "0..1" -- "0..*" uploads : uploaded_by / decided_by
  scores "1" *-- "0..*" score_club_tags
  club_tags "1" *-- "0..*" score_club_tags
  users "1" *-- "0..*" personal_tags
  personal_tags "1" *-- "0..*" score_personal_tags
  scores "1" *-- "0..*" score_personal_tags
```

### 3. Mappen und Events

```mermaid
classDiagram
  direction LR

  class folders {
    varchar(36) id PK
    varchar(36) ensemble_id FK
    text name
    bool show_in_my_area
    timestamp created_at
    timestamp updated_at
  }

  class folder_entries {
    varchar(36) folder_id PK,FK
    varchar(36) score_id PK,FK
    text number
    text number_sort_key
  }

  class events {
    varchar(36) id PK
    varchar(36) ensemble_id FK
    text name
    date date
    bool show_in_my_area
    timestamp created_at
    timestamp updated_at
  }

  class setlist_entries {
    varchar(36) event_id PK,FK
    varchar(36) score_id PK,FK
    int position
  }

  class ensembles {
    varchar(36) id PK
  }
  class scores {
    varchar(36) id PK
  }

  ensembles "1" -- "0..*" folders
  ensembles "1" -- "0..*" events
  folders "1" *-- "0..*" folder_entries
  scores "1" -- "0..*" folder_entries
  events "1" *-- "0..*" setlist_entries
  scores "1" -- "0..*" setlist_entries
```

### Enums

| Enum | Werte |
| --- | --- |
| `user_status` | `active`, `blocked` |
| `upload_status` | `pending`, `approved`, `rejected` |
| `field_type` | `text`, `number`, `date`, `select`, `multiselect`, `link`, `boolean` |

## Tabellen im Detail

### Benutzer, Ensembles, Rollen

| Tabelle | Zweck | Schlüssel, Indizes, Regeln | Anforderungen |
| --- | --- | --- | --- |
| `users` | Konten; Name, E-Mail, Bild kommen bei jedem Login aus den Claims | `oidc_sub` UK; Index `lower(name)`, `lower(email)` für Suche | A-3, A-4, A-5, R-6, S-1 |
| `ensembles` | Ensemble-Baum | `parent_id` → `ensembles.id` `RESTRICT`; genau eine Wurzel: Unique-Partial-Index auf `is_root WHERE is_root`; Check `is_root = (parent_id IS NULL)`; UK `(parent_id, lower(name))`. Zyklen verhindert der Service (Prüfung auf Nachfahren vor `set-parent`) | F-3, S-2 |
| `memberships` | Person in Ensemble mit genau einer Rolle | PK `(user_id, ensemble_id)`; `user_id` `CASCADE`, `ensemble_id` `RESTRICT`, `role_id` `RESTRICT` (Rolle in Benutzung → `409 in-use`) | R-1, F-1 |
| `roles` | benannte Rechtebündel | `default_key` UK (z. B. `admin`, `musician`) für Standardrollen; UK `lower(name)` | R-3, R-5, S-3 |
| `role_permissions` | Rechte einer Rolle | PK `(role_id, permission)`; Check `permission` ∈ Rechte-Codes aus `@vm-web/shared` (bei neuen Codes per Migration erweitert); `CASCADE` | R-3, R-7 |
| `user_voices` | Profilstimmen | PK `(user_id, voice_id)`; `position` für Anzeige; `user_id` `CASCADE`, `voice_id` `RESTRICT` | M-1, S-1 |
| `club_settings` | Konfiguration, genau eine Zeile; `login_banner` ist Klartext (F-12). Impressum und Datenschutz: `legal_*` (S-7, Migration übernimmt die alten Links als Modus `link`) | Check `id = 1`; `default_ensemble_id` `SET NULL`, `default_role_id` `SET NULL` | S-4, A-2, A-3, D-2, D-4 |
| `legal_documents` | Impressum und Datenschutzerklärung, eine Zeile je Dokument: Modus, Link, übernommene Vorlage (Version, Datum **und Text**, damit ein Update den veröffentlichten Text nicht ändert), „Stand“ | PK `document` ∈ `imprint`, `privacy`; Check `mode` ∈ `link`, `generated` oder `null`; `published_hash` ist der Hash aller Eingaben des veröffentlichten Texts, ändert er sich, rückt `as_of` auf heute. Zeilen entstehen beim ersten Speichern | S-7 |
| `legal_data` | Vereinsdaten für die erzeugten Dokumente, genau eine Zeile | Check `id = 1`; JSON, beim Lesen und Schreiben mit `imprintDataSchema` / `privacyDataSchema` geprüft | S-7 |
| `system_state` | Ablaufdaten wie „Standardrollen importiert“, „Vorlage importiert“ (Version) | Schlüssel z. B. `seed.roles`, `seed.lineup-template`, `seed.root` | R-5, N-8, S-5 |
| `cache_entries` | Schlüssel-Wert-Speicher mit Ablaufzeit hinter `ICacheService`: Sitzungen, Sitzungsindex je Benutzer, Login-Zustand zwischen `auth/login` und `auth/callback` | Schlüssel nur als Hash (`session:<sha256>`), Wert JSON, `expires_at` mit Index; abgelaufene Einträge werden beim Lesen ignoriert und alle 10 Minuten gelöscht. Sitzungen überstehen so API-Neustarts und mehrere API-Instanzen. | A-1, A-5 |

Sichtbarkeit in Mein Bereich (H-1): Mappen und Events der Ensembles mit Mitgliedschaft und aller Unter-Ensembles (rekursives CTE nach unten).

Effektive Rechte werden nicht gespeichert, sondern **bei jeder Anfrage** aus drei kleinen Abfragen berechnet (Benutzer, Mitgliedschaften mit Rollenrechten, Ensemble-Baum; `AccessContext` in `apps/api/src/access/`): Rechte pro Ensemble = Vereinigung der Rollen aller Mitgliedschaften in diesem Ensemble und seinen Vorfahren; Vereinsrechte = alle `club`-Rechte aus allen Mitgliedschaften (F-1). Änderungen an Rollen, Mitgliedschaften, Sperren oder am Baum wirken dadurch sofort, ohne Cache-Invalidierung. Falls das bei großen Vereinen zu langsam wird, kann ein Cache im `ICacheService` nachgezogen werden.

### Stimmen, Stücke, Blätter

| Tabelle | Zweck | Schlüssel, Indizes, Regeln | Anforderungen |
| --- | --- | --- | --- |
| `instruments` | Instrumente | UK `lower(name)`; `position` manuell sortierbar, anfangs aus der Besetzungs-Vorlage, neue hinten angehängt | N-6, N-7, F-16 |
| `voices` | Stimmen mit vollem Anzeigenamen | UK `lower(name)`; `instrument_id` `RESTRICT`; `position` innerhalb des Instruments, manuell sortierbar | N-6, N-7, F-16 |
| `voice_substitutes` | geordnete Ersatzstimmen | PK `(voice_id, substitute_voice_id)`; Check `voice_id <> substitute_voice_id`; UK `(voice_id, position)`; beide `CASCADE` | N-9, M-3 |
| `ensemble_lineup_voices` | Besetzung je Ensemble mit Exemplaren je Stimme für den kompletten Satz | PK `(ensemble_id, voice_id)`; UK `(ensemble_id, position)`; Check `copies` 1–20 (Standard 1); Ensemble `CASCADE`, Stimme `RESTRICT` | N-4, S-2, N-8, D-9 |
| `scores` | Stücke mit festen Feldern | Eigene Feldwerte in `score_field_values` (eine Zeile je gesetztem Feld); Suche über `LIKE` auf `title`, `composer` und die Textwerte dort | N-1, N-2, N-3 |
| `score_import_lock` | eine feste Zeile (`id = 1`, legt die Migration an); schreibende Notenimporte sperren sie mit `SELECT … FOR UPDATE` als erste Anweisung und laufen so nacheinander | – | N-19 |
| `field_definitions` | eigene Felder für Stücke und Mitglieder; `entity` sagt wofür (`0` Stück, `1` Mitglied, `FIELD_ENTITY`); `purpose` Pflicht bei Mitgliedern (Zweck für die Datenschutzerklärung) | Virtuelle Spalte `name_key = lower(name)`, UK `(entity, name_key)`; `position` je Entität | N-2, N-3, V-2, V-26 |
| `field_options` | Auswahlwerte für `select`/`multiselect` | UK `(field_id, lower(label))`; `CASCADE` | N-2 |
| `sheets` | freigegebenes Notenblatt (ein PDF-Dokument einer Stimme eines Stücks, beliebig viele Seiten) | UK `(score_id, voice_id)` (genau ein Dokument, F-11); Ersetzen tauscht `file_key`/`page_count` in derselben Zeile; `score_id` `CASCADE`, `voice_id` `RESTRICT`, `approved_by` `SET NULL`; `page_count` beim Erzeugen gespeichert | M-2, M-6, N-4, N-12 |
| `uploads` | hochgeladene Dateien bis zur Entscheidung, danach Verlauf | Index `(status, created_at)` für die Warteschlange, `(uploaded_by, created_at)` für „Meine Uploads“; `uploaded_by`/`decided_by` `SET NULL`; `score_id`/`voice_id` `SET NULL`; `file_key` wird 30 Tage nach Entscheidung geleert | N-10 bis N-14, F-2 |
| `club_tags` | Vereins-Tags | UK `lower(name)` | N-17, M-8 |
| `score_club_tags` | Stück ↔ Vereins-Tag | PK `(score_id, tag_id)`; beide `CASCADE` | N-17, M-8 |
| `personal_tags` | persönliche Tags | UK `(user_id, lower(name))`; `user_id` `CASCADE` | M-8 |
| `score_personal_tags` | Stück ↔ persönlicher Tag | PK `(personal_tag_id, score_id)`; beide `CASCADE` | M-8 |

Eigene Felder als Wertetabelle `score_field_values` (eine Zeile je Stück und gesetztem Feld, `value json` für den typabhängigen Wert): Werte werden im Service gegen `field_definitions` validiert (Typ, Pflicht, Option existiert). Sortieren/Filtern läuft über eine korrelierte Unterabfrage auf diese Tabelle statt über einen Spaltenausdruck. Beim Löschen eines Felds entfernt eine Fremdschlüssel-Kaskade seine Werte automatisch; beim Löschen einer Option entfernt der Service die betroffenen Zeilen gezielt.

### Mappen und Events

| Tabelle | Zweck | Schlüssel, Indizes, Regeln | Anforderungen |
| --- | --- | --- | --- |
| `folders` | Mappen eines Ensembles | `ensemble_id` `RESTRICT`; UK `(ensemble_id, lower(name))`; Index `(ensemble_id, show_in_my_area)` | N-15, R-2 |
| `folder_entries` | Stück in Mappe mit eigener Nummer | PK `(folder_id, score_id)`; UK `(folder_id, number)`; `number_sort_key` = natürliche Sortierung (Zahlen links mit Nullen aufgefüllt), vom Service gesetzt | N-5, M-4 |
| `events` | Events eines Ensembles | `ensemble_id` `RESTRICT`; Index `(ensemble_id, date)` | N-15, N-16, M-5 |
| `setlist_entries` | Setlist | PK `(event_id, score_id)` (jedes Stück einmal); UK `(event_id, position)` `DEFERRABLE INITIALLY DEFERRED` für Umsortieren in einer Transaktion | N-16, M-5 |
| `ensemble_print_rules` | Druckregeln eines Ensembles: „ab `from_pages` Seiten → `mode` auf `paper`“ | PK `(ensemble_id, from_pages)`; `ensemble_id` `CASCADE`; `paper` `varchar(2)` Standard `a4`; Checks `from_pages >= 1`, `mode in (simplex, duplex)` und `paper in (a4, a3)`; Ensembles ohne Zeilen erben vom übergeordneten, sonst gilt `DEFAULT_PRINT_RULES` | S-2, D-6 |

### Mitgliederverwaltung (Migrationen `0003_members_foundation`, `0004_members_core`, `0005_memberships`, `0006_qualifications_honors`, `0007_privacy_access`, `0008_consent_forms`, `0009_applications`, `0010_member_import`)

Schema in `apps/api/src/db/schema/members/`. Weitere Tabellen der Mitgliederverwaltung kommen mit ihren Scheiben dazu. Historien sind Zeilen mit `valid_from`/`valid_to`, nie Überschreiben.

| Tabelle | Zweck | Schlüssel, Indizes, Regeln | Anforderungen |
| --- | --- | --- | --- |
| `members` | Mitglied, unabhängig vom Konto; Telefon und Handy getrennt (`phone`, `mobile`); Nachweis „in Ausbildung“ (`training_proof_on`, `training_proof_until`, V-12); eigene IBAN für Erstattungen (`iban`), nur für die Person selbst und nur mit verknüpftem Konto | `member_number` UK; `account_user_id` UK → `users.id` `SET NULL`; Index `(lower(last_name), lower(first_name))`; Check `gender` ∈ `female`, `male`, `diverse`; `origin` = `manual`, `application` oder `import:<runId>`; `archived_at`, `reduced_at` für das Archiv; Konto beim Identity-Server: `idp_subject` UK (Subjekt eines angelegten, noch nicht verknüpften Kontos), `idp_username`, `idp_invited_at`, `account_linked_at` | V-1, V-2, V-23, V-27, V-28, BU-20 |
| `member_ensembles` | Zuordnung zu Ensembles mit Von/Bis; Grundlage der Sichtbarkeit | `member_id` `CASCADE`, `ensemble_id` `RESTRICT`; Index `(member_id, valid_to)`, `(ensemble_id, valid_to)`; Check `valid_to >= valid_from`. Aktiv = `valid_to IS NULL OR valid_to >= heute` | V-56 |
| `rules` | Regeln mit Zeitraum (Satzung, Beitragsordnung, Ehrungsregeln): je Fassung `kind`, `rule_key`, `valid_from`, `valid_to` (`NULL` = offen), `data` JSON (Schema je Art aus `RULE_DATA_SCHEMAS`) | UK (`kind`, `rule_key`, `valid_from`); Überschneidungen prüft der Service unter `FOR UPDATE` über alle Regeln der Gruppe; `created_by` `SET NULL` | V-5 bis V-7, V-10, V-18, V-46, V-49 |
| `consent_types` | Einwilligungstypen und ihre Wirkung | UK `lower(name)`; `effects` JSON-Liste aus `consentEffectSchema`; `archived_at` | V-21 |
| `consent_text_versions` | Texte je Einwilligungstyp mit `valid_from` | UK `(consent_type_id, valid_from)`; `RESTRICT` | V-21, V-46 |
| `member_consents` | Ereignisse „erteilt“/„widerrufen“ mit Textfassung, Form, Datum, erfassender Person; `form_id` → `consent_forms` `SET NULL` bei Eingang über ein Formular | `member_id` `CASCADE`; Typ und Textfassung `RESTRICT`; Index `(member_id, consent_type_id, recorded_at)`; maßgeblich ist das jüngste Ereignis je Typ | V-21, V-22, V-27 |
| `audit_entries` | Protokoll: Art (`read`, `change`, `export`, `mail`), Person, Mitglied, Baustein, Feld, alt, neu | `user_id` `SET NULL` plus `user_name` als Kopie; `member_id` ohne Fremdschlüssel, damit Einträge das Löschen überdauern; Index `(member_id, at)`, `(at)`, `(user_id, member_id, kind, at)` | V-25 |
| `member_relations` | Erziehungsberechtigte eines Mitglieds: verknüpftes Mitglied (`guardian_member_id`) oder Person ohne Mitgliedschaft (Name, Telefon, E-Mail, Anschrift falls abweichend) | `member_id` `CASCADE`; `guardian_member_id` `RESTRICT` (beim Löschen eines Mitglieds wandelt der Service die Verknüpfung vorher in eine Person um); Check: Mitglied oder Nachname gesetzt; Index `(member_id)`, `(guardian_member_id)` | V-3 |
| `member_emergency_contacts` | Notfallkontakte: Name, Telefon, Beziehung, Reihenfolge | `member_id` `CASCADE`; Index `(member_id, position)` | V-4 |
| `member_status_history` | Status je Mitglied mit `valid_from`/`valid_to`; beim Austritt Grund (`exit_reason_key`), Eingang der Kündigung, Begründung einer unterschrittenen Frist | `member_id` `CASCADE`, `created_by` `SET NULL`; Index `(member_id, valid_from)`, `(status_key, valid_from)`; Check `valid_to >= valid_from`. `status_key` und `exit_reason_key` verweisen auf Schlüssel der Fassungen (kein Fremdschlüssel). Aktuell = jüngster Eintrag mit `valid_from <= heute` | V-5, V-6 |
| `member_field_values` | Werte eigener Felder je Mitglied (`value json`, typabhängig wie bei Stücken) | PK `(member_id, field_id)`; beide `CASCADE`; Index `(field_id)`. Validiert im Service gegen `field_definitions`; die Reduktion im Archiv löscht die Zeilen | V-2, V-23 |
| `member_settings` | Einstellungen der Mitgliederverwaltung, eine Zeile (`id = 1`): Vorsatz, Stellen und nächster Wert der Mitgliedsnummer; `year_end_check_from` (`MM-DD`, Standard `10-01`); Aufbewahrung `archive_years` (Standard 10), `audit_months` (24), `keep_offices`; Aufnahmeantrag `join_settings` (JSON, `joinSettingsSchema`); Import `import_rollback_days` (Standard 7) und `import_mapping` (zuletzt gemerkte Zuordnung nach Spaltennamen) | Zeile wird beim ersten Zugriff angelegt; die Vergabe sperrt sie mit `SELECT … FOR UPDATE`, `members.member_number` UK sichert zusätzlich | V-2, V-13 |
| `change_requests` | Änderungsantrag eines Mitglieds: gewünschte Werte (`changes` JSON, nur Kontaktfelder und Nachname), Werte beim Antrag (`previous`), `valid_from`, Nachricht, Zustand `open`, `scheduled`, `applied`, `rejected`, `withdrawn`, Grund, wer und wann entschieden | `member_id` `CASCADE`, `created_by`/`decided_by` `SET NULL` plus `decided_by_name`; Check Zustand; Index `(member_id, created_at)`, `(state, valid_from)`. Lesen, Entscheiden und Übernehmen in einer Transaktion mit `FOR UPDATE` | V-30 |
| `form_batches` | Serie ausgegebener Formulare: Art (`open-consents`, `ensemble`, `members`, `reissue`, `import`), Ensemble, wer, Anzahl, Schlüssel des Serien-PDFs im Dateispeicher (nach 90 Tagen geleert), Importlauf | `import_run_id`, `ensemble_id`, `created_by` `SET NULL`; Index `(created_at)` | V-47 |
| `consent_forms` | Einwilligungsformular je Mitglied: Code nur als SHA-256 (`code_hash` UK), gedruckte Textfassungen (`text_versions` JSON Typ → Fassung), ausgestellt, gültig bis, verwendet am und wie (`paper`, `online`), ungültig gemacht am, Fehlversuche, Token nach geprüftem Geburtsdatum (Hash, 30 Minuten) | `member_id` `CASCADE`, `batch_id` `SET NULL`; Index `(member_id, created_at)`, `(batch_id)`, `(used_at)`. Verbrauchen sperrt die Zeile (`FOR UPDATE`) und schreibt die Einwilligungen in derselben Transaktion | V-47, V-48 |
| `applications` | Online-Aufnahmeantrag: Name und E-Mail als Spalten, alle Angaben als JSON (`data`), gewählte Textfassungen der Einwilligungen, gültige Satzungsfassung, Zustand `unconfirmed` → `confirmed` → `accepting` → `accepted` oder `rejected`, Token-Hash für die Bestätigung, wer und wann entschieden, Grund, angelegtes Mitglied | `member_id`, `decided_by` `SET NULL`; Index `(state, created_at)`, `(token_hash)`. Annehmen setzt erst atomar `confirmed` → `accepting`, damit zwei Klicks kein zweites Mitglied anlegen. Unbestätigte werden nach `confirmDays` gelöscht | V-31 bis V-34 |
| `import_runs` | Importlauf: Modus `create`/`update`, Zustand `uploaded` → `validated` → `committing` → `committed` → `rolled-back`, Dateiname, Spaltennamen, Zuordnung (JSON: Spalte → Feld, Wert → Schlüssel), angenommene Familien, ausgewählte Erziehungsberechtigte (Zeile → Zeilen), Vorgaben für fehlende Angaben, wer, übernommen am, Rücknahme bis, Zahlen | `created_by` `SET NULL`; Index `(created_at)`. Übernehmen setzt atomar `validated` → `committing` | V-51 bis V-54 |
| `import_rows` | Zeile eines Laufs: Rohwerte, Korrekturen, übersprungen, trotzdem anlegen, angelegtes bzw. ergänztes Mitglied, bisherige Werte für die Rücknahme | `run_id` `CASCADE`, `member_id` `SET NULL`; Index `(run_id, row_number)`. Fehler, Doppelte und Familien werden nicht gespeichert, sondern bei jeder Vorschau berechnet | V-53, V-54 |
| `recipient_lists` | Gespeicherter Empfänger-Filter (JSON) mit Name | `name` UK; `updated_by` `SET NULL` | V-44 |
| `mail_templates` | Vorlage: Name, Betreff, Text, notwendig | `name` UK; `updated_by` `SET NULL` | V-45 |
| `mail_sends` | Sendung: wer (Name gespeichert), Liste, Betreff, Text, notwendig, Anzahl | `user_id` `SET NULL`; Index `(created_at)` | V-45 |
| `mail_send_recipients` | Empfänger:in einer Sendung: Adresse, Mitglieder (JSON), Platzhalterwerte, Abmelde-Token als SHA-256 (`token_hash` UK) und Klartext nur bis zum Versand (`pending_token`), Zustand `pending`/`sending`/`sent`/`failed`, Versuche, abgemeldet am | `send_id` `CASCADE`; Index `(send_id, state)`, `(state)`. Die Warteschlange holt Zeilen mit `SELECT … FOR UPDATE SKIP LOCKED` | V-45 |
| `club_memberships` | Mitgliedschaft (Vereinsmitgliedschaft; `memberships` ist die Ensemble-Zuordnung der Konten): beitragszahlende Person (`payer_member_id` oder `payer_relation_id`), Grenz-Ausnahme mit Grund, Zeitpunkt und Person | `payer_member_id` → `members` `SET NULL`, `payer_relation_id` → `member_relations` `SET NULL`, `limit_override_by`/`created_by` → `users` `SET NULL` | V-9, V-11, V-14 |
| `club_membership_models` | Modell je Zeitraum (`model_key` aus der Fassung, `valid_from`/`valid_to`) | `membership_id` `CASCADE`; UK `(membership_id, valid_from)`; Index `(model_key, valid_to)`; Check `valid_to >= valid_from` | V-9, V-10 |
| `club_membership_members` | Person in einer Mitgliedschaft mit `valid_from`/`valid_to` | `membership_id` und `member_id` `CASCADE`; Index `(membership_id, valid_to)`, `(member_id, valid_from)`; UK `(member_id, (case when valid_to is null then 1 end))`: höchstens eine offene Zugehörigkeit je Person; Check `valid_to >= valid_from`. Überschneidungen verhindert die Sperre auf `members` (siehe [members.md](members.md#gleichzeitige-änderungen-v-9-v-11)) | V-9 |
| `qualification_types` | Qualifikationstypen: Name, Kategorie, läuft ab, Gültigkeit und Erinnerung in Monaten, `archived_at` | UK `lower(name)`; Check: wer abläuft, hat eine Gültigkeit | V-15 |
| `member_qualifications` | Qualifikation eines Mitglieds mit Erwerb und `valid_until` | `member_id` `CASCADE`, `type_id` `RESTRICT`; Index `(member_id, type_id)`, `(valid_until)`; Check `valid_until >= acquired_on`. Maßgeblich ist je Typ die jüngste (spätestes `valid_until`, unbegrenzt zuerst) | V-16 |
| `criminal_record_notes` | Einsicht ins erweiterte Führungszeugnis: eingesehen am und von, ausgestellt am, Wiedervorlage, erfasst von (Kopie des Namens) | `member_id` `CASCADE`, `recorded_by` `SET NULL`; Index `(member_id, inspected_on)`, `(resubmit_on)`. Kein Dokument, kein Inhalt | V-17 |
| `member_offices` | Amt mit `valid_from`/`valid_to` (Freitext, Vorschläge aus vorhandenen Namen) | `member_id` `CASCADE`; Index `(member_id, valid_from)`, `(name)`; Check `valid_to >= valid_from` | V-20 |
| `honor_proposals` | Entscheidung zu einem Vorschlag je Mitglied, Regel und Jahr: `approve`, `later`, `agm`, Begründung, wer und wann | `member_id` `CASCADE`, `decided_by` `SET NULL`; UK `(member_id, rule_key, year)`; Index `(year)`. Offene Vorschläge werden berechnet, nicht gespeichert | V-19 |
| `member_honors` | Vergebene Ehrung: Regel (oder ohne Regel nur Name), Vergeber, Datum, Anlass | `member_id` `CASCADE`, `created_by` `SET NULL`; UK `(member_id, rule_key)` (jede Regel einmal; Einträge ohne Regel beliebig); Index `(member_id, awarded_on)`, `(awarded_on)` | V-19 |

### Buchhaltung (Migrationen `0027` bis `0030`)

Schema in `apps/api/src/db/schema/accounting.ts`, Regeln in [accounting.md](accounting.md). Beträge sind `bigint` in Cent mit Vorzeichen. Namen von Personen stehen zusätzlich als Text (`*_name`), damit das Journal nach dem Löschen eines Kontos lesbar bleibt.

| Tabelle | Zweck | Schlüssel, Indizes, Regeln | Anforderungen |
| --- | --- | --- | --- |
| `accounting_settings` | Steuereinstellungen, Kilometerpauschale, Löschfrist der IBAN (`claim_iban_days`), Schalter für E-Mails zu Erstattungen (`claim_mails`, BU-19) und Stand der Prüfkette; eine Zeile (Migration `0028`), dient als Sperre | Check `id = 1`; `donation_settings` als JSON nach `donationSettingsSchema` | BU-3, BU-5, BU-17, BU-18 |
| `accounting_accounts` | Bankkonten und Barkassen | `ensemble_id` `RESTRICT`; UK `(ensemble_id, lower(name))`, UK `number_prefix` | BU-1 |
| `accounting_categories`, `accounting_areas`, `accounting_projects` | Stammdaten | UK auf `lower(name)`, bei Kategorien je `direction` | BU-3 |
| `accounting_entries` | Buchungen, Umbuchungen, Stornos | UK `number`, `chain_index`, `reverses_id`; Checks: festgeschrieben genau dann, wenn Nummer und Kette gesetzt sind; Storno genau dann, wenn `reverses_id` gesetzt ist | BU-4 bis BU-7, BU-9 |
| `accounting_splits` | Teile einer Buchung | `entry_id` `CASCADE`; UK `(entry_id, position)`; Stammdaten `RESTRICT` | BU-4 |
| `accounting_receipts`, `accounting_entry_receipts` | Belege und ihre Verknüpfung; `sealed` = beim Festschreiben verknüpft | beide Fremdschlüssel `RESTRICT`, damit ein verwendeter Beleg nicht gelöscht wird | BU-8, BU-9 |
| `accounting_log` | Verlauf einer Buchung | `entry_id` `CASCADE` (Entwürfe dürfen verschwinden) | BU-4 |
| `accounting_month_closings`, `accounting_year_closings` | Abschlüsse | PK `(year, month)` bzw. `year` | BU-10 |
| `accounting_claims`, `accounting_claim_items` | Erstattungen und ihre Ausgaben (Migration `0029`); „Ausgezahlt“ ergibt sich aus der Buchung; `iban` wird nach der Frist geleert (BU-17) | Person `SET NULL`, Name bleibt; Buchung, PDF, Beleg `RESTRICT`; Checks: angenommen genau dann, wenn Buchung und PDF gesetzt sind; abgelehnt genau dann, wenn ein Grund da ist; Ausgabe hat genau eins von Beleg, Kilometer mit Satz oder Begründung (`missing_reason`) | BU-13 bis BU-16, BU-21 |
| `accounting_donation_certificates` | Zuwendungsbestätigungen zu einer Erstattung und ihrer Buchung; das PDF ist ein Beleg, `voided_at` macht sie ungültig | Erstattung, Buchung, Beleg `RESTRICT`; UK `receipt_id`; UK auf `entry_id`, solange `voided_at` leer ist (höchstens eine gültige je Spende) | BU-18 |
| `accounting_audits`, `accounting_audit_balances`, `accounting_questions`, `accounting_question_messages` | Kassenprüfung | `year` bzw. `(year, account_id)`; Buchung und Nachweis `RESTRICT` | BU-12 |
