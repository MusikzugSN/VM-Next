# Mitgliederverwaltung – Grundlagen

Stand: 2026-12-01 · Scheiben 1 bis 4 des Implementierungsplans (Anforderungen V-1 bis V-57 im Anforderungsdokument „VM-Web Mitgliederverwaltung“).

Dieses Dokument beschreibt die Regeln, auf denen alle weiteren Scheiben aufbauen. Endpunkte stehen in [api.md](api.md#14a-member-settings--einstellungen-mitglieder), Tabellen in [db-schema.md](db-schema.md).

## Bausteine im Code

| Baustein | Ort | Aufgabe |
| --- | --- | --- |
| Rechte `member.*` | `libs/shared/src/lib/common/permissions.schema.ts` | `member.create` und `member.write` schließen `member.read` ein, `member.delete` schließt `member.write` ein, `member.criminal-record` und `member.settings` ihr jeweiliges `…-read` (`IMPLIED_PERMISSIONS`); `AccessContext` rechnet das je Ensemble aus |
| `MemberScopeService` | `apps/api/src/members-core/` | Sichtbarkeit nach Ensemble als SQL-Bedingung für Repositories (V-56) |
| `@RequirePermission(p, { memberFrom })` | `apps/api/src/access/` | Prüfung am einzelnen Mitglied; unsichtbar → 404, sichtbar ohne Recht → 403 |
| `@Audit(kind, block)`, `AuditRecorder` | `apps/api/src/members-core/audit/` | Protokoll jedes Lesezugriffs, jeder Änderung, jedes Exports und Versands (V-25) |
| `VersionResolver` | `apps/api/src/members-core/versions.ts` | Fassung zu einem Datum und Zustand einer Fassung (V-46) |
| `ConsentGate` | `apps/api/src/members-core/consents/` | Darf eine Wirkung (z. B. `photo-list`) für ein Mitglied genutzt werden? (V-21) |
| `DocumentService` | `apps/api/src/members-core/documents/` | PDF mit Kopf (Logo, Vereinsname), Fuß („Stand“, Seitenzahl) und Tabellen; XLSX mit fester Kopfzeile |

## Sichtbarkeit (V-56)

- Ein Mitglied gehört zu den Ensembles seiner **aktiven** Zuordnungen: `valid_to` leer oder heute bzw. später. Eine Zuordnung, die erst künftig beginnt, zählt schon.
- Sichtbar ist es für jede Person, die das Recht in einem dieser Ensembles hat; Rechte gelten wie überall auch in Unter-Ensembles.
- Ohne aktive Zuordnung sieht es jede Person, die das Recht in irgendeinem Ensemble hat.
- Repositories filtern nie selbst, sondern hängen `MemberScopeService.condition(access, recht, members.id)` an ihre Abfrage.
- Ausgetretene behalten ihre letzte Zuordnung, indem der Austritt sie nicht beendet.
- Anlegen nimmt nur eigene `member.create`-Ensembles an, `change-ensembles` nur eigene `member.write`-Ensembles (sonst `403`). Beim Ändern bleiben fremde Zuordnungen unverändert; wer ein eigenes Ensemble entfernt, beendet nur diese Zuordnung (Ende am Vortag des gewählten Datums).
- Die Dublettenprüfung sucht nur unter sichtbaren Mitgliedern, damit sie keine fremden Mitglieder verrät.

## Protokoll (V-25)

- Ein Endpunkt mit `@Audit('read' | 'change' | 'export' | 'mail', '<baustein>')` schreibt nach erfolgreicher Antwort Einträge in `audit_entries`. Das Mitglied kommt aus dem Pfadparameter `id` (oder `memberParam`).
- Lesen, Export und Versand: ein Eintrag pro Aufruf. Zusammengefasst wird erst in der [Ansicht](#protokoll-ansicht-v-25).
- Änderungen: Der Service meldet die geänderten Felder über `AuditRecorder.change(...)` oder `AuditRecorder.diff(vorher, nachher)`; jeder Eintrag trägt Feld, alten und neuen Wert. Meldet der Service nichts, entsteht ein Eintrag ohne Feld.
- Fehlgeschlagene Aufrufe (4xx, 5xx) erzeugen keinen Eintrag.

## Satzung & Regeln (V-46)

- Satzung, Beitragsordnung und Ehrungsregeln sind einzelne **Regeln** (Modell, Status, Austrittsgrund, Kündigungsfrist, Altersgrenzen, Stimmrecht, Verband, Links, Ehrungsregel). Jede Regel hat eine oder mehrere **Fassungen** mit „gültig von“ und „gültig bis“ (offen = ohne Ende), Kalendertage in `APP_TIMEZONE`.
- Dieselbe Regel behält ihren Schlüssel (`key`) über alle Fassungen: Ändert sich nur der Beitrag von „Aktiv“ ab 01.01., ist das eine neue Fassung derselben Regel, und alle Mitgliedschaften bleiben bei „Aktiv“.
- **Ab Datum ändern** legt eine neue Fassung an; die bisherige endet am Vortag. **Korrigieren** ändert eine Fassung rückwirkend und steht im Protokoll.
- **Löschen** geht nur, solange eine Fassung noch nicht gilt; was gilt oder galt, lässt sich nur beenden. Gibt es von einer Art nur eine Regel (Kündigungsfrist, Altersgrenzen, Stimmrecht, Verband, Links), beendet eine neue Fassung die alte, und die Seite weist darauf hin.
- Endet ein Modell, das noch Mitgliedschaften hat, zeigt die Prüfung die betroffenen Mitgliedschaften als Satzungsverstoß (`model-removed`).
- Die mitgelieferten Regeln (`statute-defaults.ts`, `honor-defaults.ts`; Standardvorlage aus V-5, V-6, V-10, V-18) gelten immer, bis sie geändert werden.
- Berechnungen fragen `StatuteService.at(datum)` bzw. `HonorRulesService.at(datum)`; beide setzen den Inhalt aus den Fassungen zusammen, die an dem Tag gelten. Eine Änderung wird abgelehnt, wenn der Inhalt an irgendeinem Tag ungültig würde, z. B. ohne Status `exited`.

## Einwilligungen (V-21)

- Maßgeblich ist je Mitglied und Einwilligungstyp das jüngste Ereignis (nach `decided_on`, dann `recorded_at`).
- Eine Wirkung ist erlaubt, wenn **jeder** nicht archivierte Typ mit dieser Wirkung erteilt ist. Fehlt eine Entscheidung, zählt sie wie „Nein“; gibt es keinen Typ mit der Wirkung, ist sie für niemanden erlaubt.
- Eine neue Textfassung hebt eine erteilte Einwilligung nicht auf (V-46).

## Mitglieder-Kern (Scheibe 2: V-1 bis V-8, V-56)

Endpunkte: [api.md › 14b](api.md#14b-members--mitglieder). Code: `apps/api/src/members/`, Schemas in `libs/shared/src/lib/members/`.

### Mitgliedsnummer (V-2)

- Format: Vorsatz plus Zahl mit fester Stellenzahl (`M-00120`), einstellbar unter „Satzung & Regeln“.
- Vergabe beim Anlegen in derselben Transaktion: Die Zeile `member_settings` wird mit `FOR UPDATE` gesperrt, die nächste freie Nummer genommen und der Zähler erhöht. Parallele Anlagen warten aufeinander; der Unique-Index auf `members.member_number` ist die zweite Sicherung.
- Die Nummer ist nach dem Anlegen fest. Ändern (etwa für Importe mit alten Nummern) kommt mit dem Import (Scheibe 8).

### Status (V-5)

- Jede Änderung ist eine neue Zeile in `member_status_history`; die vorige endet am Vortag. Ein neuer Status muss nach dem Beginn des jüngsten liegen, damit die Historie lückenlos und ohne Überschneidung bleibt.
- Der aktuelle Status ist der jüngste mit Beginn bis heute. Ein Status ab einem späteren Datum ist geplant und erscheint schon in der Historie.
- Namen kommen aus der heute gültigen Fassung über den Schlüssel; fehlt ein Schlüssel in ihr, steht der Schlüssel selbst da.
- Beim Anlegen gilt der Startstatus ab dem Eintrittsdatum (ohne Eintritt ab heute).

### Austritt (V-6, V-8)

- Das **Austrittsdatum ist der letzte Tag der Mitgliedschaft** („Austritt zum 31.12.“), so wie Satzungen die Frist formulieren. Der Status `exited` gilt ab dem Folgetag.
- Frühestes Datum: Eingang der Kündigung plus Frist (Wochen oder Monate, Monatsende wird gekürzt), dann aufgerundet auf das Ende des Zeitraums der Fassung zum Kündigungsdatum (`earliestExitDate()` in `libs/shared/src/lib/members/member-dates.ts`). Beispiel „6 Wochen zum Quartalsende“: Kündigung am 19.11. → 31.12.; am 20.11. → 31.03. des Folgejahres.
- Ob ein Grund eine Kündigung braucht, legt die Satzung je Austrittsgrund fest (`requiresNotice`). Ohne Kündigung entfallen Kündigungseingang, Frist und Begründung. Mitgeliefert ohne Kündigung sind „Verstorben“ und „Ausschluss“; gespeicherte Gründe ohne Angabe brauchen eine, außer `deceased`.
- Ein früheres Datum braucht eine Begründung (`deviationReason`); sie steht in der Historie und im Protokoll. Ohne Begründung antwortet die API `409 notice-period-violated`.
- Ensemble-Zuordnungen bleiben offen, damit Ausgetretene sichtbar bleiben (V-56). Die Liste blendet Ausgetretene standardmäßig aus.
- „Konto sperren“ setzt ein verknüpftes Konto in VM-Web auf gesperrt, nicht aber das Konto des letzten aktiven Systemadmins (`409 last-admin`). Deaktivieren beim Identity-Server folgt mit Scheibe 5.
- Eine Rückkehr ist ein neuer Status über `change-status`.

### Erziehungsberechtigte und Notfallkontakte (V-3, V-4)

- Minderjährig heißt jünger als 18 am heutigen Tag (`MINOR_AGE`). Minderjährige brauchen mindestens eine erziehungsberechtigte Person: beim Anlegen (`400`), beim Entfernen der letzten (`409 guardian-required`) und wenn ein geändertes Geburtsdatum die Person minderjährig macht und niemand verknüpft ist.
- Eine erziehungsberechtigte Person ist entweder ein Mitglied (nur sichtbare lassen sich verknüpfen) oder eine Person mit Name, Telefon, E-Mail und – falls abweichend vom Mitglied – Anschrift.
- Wird ein Mitglied gelöscht, das erziehungsberechtigt ist, bleibt die Verknüpfung als Person mit seinen Kontaktdaten erhalten.
- Notfallkontakte sind freiwillig und für alle sichtbar, die das Mitglied lesen dürfen.

### Löschen

- Nur mit `member.delete` und Eingabe des vollen Namens. Alle Daten des Mitglieds verschwinden per `CASCADE`; der Protokolleintrag bleibt.

### Protokoll

- Lesend protokolliert: Kopf, Stammdaten, Ensembles, Status-Historie und die Austrittsvorschau, jeder Aufruf einzeln. Die Liste nicht.
- Ändernd: je Feld alt → neu. Ensembles als Feld `ensembles.<Name>`, Status als `status.status`/`status.validFrom`, Austritt als `exit.*`, Löschen als `member`. Beim Anlegen trägt jeder Eintrag schon die neue Mitglieds-ID.

### Eigene Felder (V-2)

Eigene Felder für Mitglieder teilen sich mit den Stücken (N-2) die Tabelle `field_definitions`; die Spalte `entity` sagt, wofür ein Feld gilt (`0` Stück, `1` Mitglied, `FIELD_ENTITY`). Namen sind je Entität eindeutig, ohne Groß- und Kleinschreibung. Die Werte stehen in `member_field_values` (eine Zeile je Mitglied und gesetztem Feld, `value` JSON wie bei Stücken).

- **Zweck ist Pflicht** (10 bis 500 Zeichen). Er steht im Formular unter dem Feld und in der Datenschutzerklärung im Abschnitt Mitgliederverwaltung als Liste „Name: Zweck“ (V-26, V-47). Ein neues, umbenanntes oder gelöschtes Feld ändert den Stand der Datenschutzerklärung.
- **Verwaltung** unter Konfiguration → „Eigene Felder“, Abschnitt „Mitglieder“, mit `member.settings`. Derselbe Tab zeigt im Abschnitt „Stücke“ die Felder der Stücke für alle mit `score.edit` oder `config.edit`; jede Person sieht nur die Abschnitte, für die sie das Recht hat. Möglich sind: anlegen, bearbeiten, verschieben, löschen. Der Typ bleibt nach dem Anlegen fest. Beim Löschen eines Felds oder einer Auswahl verschwinden die zugehörigen Werte; der Dialog nennt, wie viele Mitglieder einen Wert haben.
- **Pflichtfelder** gelten nur in den Formularen Anlegen und Stammdaten. Import und Online-Aufnahmeantrag legen Mitglieder auch ohne Wert an, damit ein neues Pflichtfeld keinen laufenden Import oder offenen Antrag blockiert. Ebenso legt der Import Minderjährige ohne erziehungsberechtigte Person an. Die Stammdaten markieren fehlende Pflichtangaben (Geburtsdatum, Eintritt, Anschrift, Pflichtfelder, erziehungsberechtigte Person), solange das Mitglied nicht ausgetreten ist.
- **Protokoll:** Werte als Feld `custom.<Name>` im Baustein der Stammdaten; Änderungen an den Feldern selbst im Baustein `member-fields`.
- **Datenauskunft und Archiv:** Die Auskunft (V-27) enthält „Weitere Angaben“ mit Name, Wert und Zweck. Die Reduktion im Archiv (V-23) löscht die Werte.
- Der Online-Aufnahmeantrag fragt eigene Felder nicht ab.

## Mitgliedschaften (Scheibe 3: V-9 bis V-14)

Endpunkte: [api.md › 14c](api.md#14c-memberships--mitgliedschaften) und [14d](api.md#14d-checks--prüfungen). Code: `apps/api/src/memberships/`, `apps/api/src/checks/`, Regeln als reine Funktionen in `libs/shared/src/lib/memberships/membership-rules.ts`.

### Aufbau

- Eine Mitgliedschaft (`club_memberships`) hat eine Modell-Historie (`club_membership_models`, Von/Bis) und Personen mit Von/Bis (`club_membership_members`). Die Tabelle `memberships` war schon für die Ensemble-Zuordnung der Konten vergeben, daher der Vorsatz `club_`.
- **Modell** mit Von/Bis, weil es den Beitrag bestimmt und „ab Datum“ wechselt. **Beitragszahlende Person** und **Grenz-Ausnahme** stehen direkt an der Mitgliedschaft; ihre Änderungen stehen mit alt/neu im Protokoll. Die Historie auf der Seite setzt sich aus Modell- und Personen-Zeiträumen zusammen.
- Der Nachweis „in Ausbildung“ gehört zur Person (`members.training_proof_on`, `training_proof_until`), damit er einen Wechsel der Mitgliedschaft überdauert (V-12).
- Bestehende Mitglieder aus Scheibe 2 haben keine Mitgliedschaft. VM-Web legt keine automatisch an; die Datenqualität meldet „Keine Mitgliedschaft“, am Mitglied gibt es „Mitgliedschaft anlegen“ (`members/{id}/create-membership`).

### Belegung und Stichtag (V-10)

- Das Alter gilt zum Stichtag `referenceDate` der Fassung (Standard 01.01.). Für ein Datum ist das der letzte Stichtag bis zu diesem Datum (`referenceDayFor`), für den Jahreswechsel der nächste nach heute (`nextReferenceDay`). Ein Stichtag 29.02. fällt in anderen Jahren auf den 28.02. und zählt dort schon als erreicht.
- **Kind** ist, wer am Stichtag jünger als `childUntil` ist. Genau 18 am Stichtag heißt erwachsen.
- **In Ausbildung** ist, wer am Stichtag mindestens `childUntil`, aber jünger als `trainingUntil` ist und einen Nachweis hat, der den Stichtag einschließt (`provedOn` ≤ Stichtag ≤ `until`). Ein Nachweis, der genau am Stichtag abläuft, zählt noch. In Ausbildung zählt als Kind.
- Ohne Geburtsdatum zählt eine Person als erwachsen.
- Gruppenmodelle prüfen `maxAdults` und `maxChildren`; ein Einzelmodell erlaubt genau eine Person. Ausgetretene (Status `exited` am Datum) zählen nicht.
- Beim Hinzufügen zählen alle Personen, deren Zugehörigkeit am Datum noch nicht beendet ist, auch künftige.

### Einzelmodelle (V-9)

Einzelmitgliedschaften erscheinen in der Oberfläche nur als „Aktuelles Modell“ am Mitglied; es gibt keinen Link auf ihre Seite. Wechselt eine Einzelmitgliedschaft zu einem Gruppenmodell, ist sie ab dann eine Gruppe mit einer Person: Der Reiter zeigt Belegung und Personen, verlinkt die Seite und bietet „Person hinzufügen“. Umgekehrt lehnt die API einen Wechsel zu einem Einzelmodell ab, solange mehr als eine Person dabei ist (`409 membership-limit-exceeded`, `/occupancy/persons`).

### Gleichzeitige Änderungen (V-9, V-11)

- Hinzufügen, Austragen und Modellwechsel lesen und schreiben in je einer Repository-Methode: Die Zeile der Mitgliedschaft wird mit `SELECT … FOR UPDATE` gesperrt, danach die betroffene Person in `members`. Zwei parallele „Hinzufügen“ in dieselbe Gruppe warten aufeinander; der zweite sieht die erste Person und scheitert an der Grenze. Die Grenzprüfung selbst ist eine reine Funktion, die der Service der Repository-Methode mitgibt und die innerhalb der Sperre läuft.
- **Eine Person gehört zu jedem Zeitpunkt zu genau einer Mitgliedschaft:** Jede Änderung an den Zeiträumen einer Person sperrt ihre Zeile in `members`; innerhalb der Sperre beendet „Hinzufügen“ die bisherige Zugehörigkeit am Vortag oder lehnt ab (`409 membership-overlap`), wenn eine andere erst später beginnt. Als zweite Sicherung lässt ein eindeutiger funktionaler Index `(member_id, case when valid_to is null then 1 end)` höchstens eine offene Zugehörigkeit je Person zu.
- Anlegen mit „Zu bestehender Mitgliedschaft hinzufügen“ läuft in derselben Transaktion wie das Mitglied; überschreitet es die Grenze, wird alles zurückgerollt.

### Grenzen überschreiben (V-11)

`override-limit` braucht `member.write` (nicht das Admin-Kennzeichen, siehe „Entscheidungen“ im Plan) und einen Grund. Die Ausnahme gilt für die ganze Mitgliedschaft, bis das Modell wechselt – also auch für weitere Personen, die danach hinzukommen; die Gruppensuche meldet solche Gruppen deshalb als „passt“. Ein Modellwechsel prüft die neuen Grenzen ohne Ausnahme und hebt sie auf.

Hinzufügen verlangt `member.write` für mindestens eine aktive Person der Gruppe (wie Modellwechsel und Zahlende) und für die hinzukommende Person. Die zahlende Person gilt nur, solange sie der Mitgliedschaft angehört: Wechselt oder scheidet sie aus, zeigt die Mitgliedschaft ab diesem Tag keine Zahlende mehr (auch bei einem Austritt in der Zukunft erst ab dann).

### Beitragszahlende Person (V-14)

Wählbar sind die aktuellen, lesbaren Personen der Gruppe und erziehungsberechtigte Personen ohne Mitgliedschaft (`member_relations` ohne `guardian_member_id`) dieser Personen. Wer ausgetragen wird, ist danach nicht mehr beitragszahlend. Beim Anlegen ist die erste Person beitragszahlend.

### Sichtbarkeit (V-56)

- Eine Mitgliedschaft ist sichtbar, wenn man mindestens eine ihrer Personen lesen darf (irgendein Zeitraum), sonst `404`. Nicht lesbare Personen erscheinen nur mit Zeitraum, ohne Name und ID („1 weitere Person“); ist die beitragszahlende Person nicht lesbar, fehlen auch dort Name und ID.
- Ändern (Modell, Zahler, Grenze) braucht `member.write` für mindestens eine aktuelle Person, sonst `403`. Hinzufügen und Austragen brauchen zusätzlich `member.write` für die Person selbst; eine nicht lesbare Person ist ein `400` auf `/body/memberId`.
- Die Gruppensuche liefert nur Gruppenmodelle mit mindestens einer lesbaren, noch nicht ausgetragenen Person; gesucht wird nur in lesbaren Namen.

### Seite Aufgaben (V-13, V-42, V-46)

- Menüpunkt **Aufgaben** (`/members/tasks`) steht als erster Eintrag der Gruppe Mitglieder und ersetzt die früheren Menüpunkte „Prüfungen“ und „Anträge“. Die Seite zeigt fünf Kacheln mit Zahl und bis zu drei Teilzahlen (größte zuerst, der Rest als „N weitere“): **Anträge** (Aufnahme-, Änderungsanträge), **Satzungsverstöße**, **Datenqualität**, **Fristen & Nachweise**, **Ehrungen**, **Formulare**. Jede Kachel führt auf ihre Unterseite (`/members/tasks/requests`, `…/violations`, `…/data-quality`, `…/deadlines`) mit Brotkrumen zurück. Rot sind Satzungsverstöße, die heute gelten, abgelaufene Fristen und Minderjährige ohne erziehungsberechtigte Person; gelb bald ablaufende Fristen. Kacheln ohne offene Fälle bleiben stehen und zeigen „Alles erledigt“. Die Kachel Ehrungen führt auf die Seite Ehrungen (`/members/tasks/honors`, kein eigener Menüpunkt mehr; mit `member.read` weiter über die Adresse erreichbar); sie zählt für das laufende Jahr fällige, noch nicht verliehene Ehrungen und offene Vorschläge (ohne „Zur JHV vorgemerkt“) bei Mitgliedern, die man schreiben darf, und nennt fällige ohne nötige Einwilligung gelb als Teilzahl. Die Kachel Formulare führt auf „Formulare & Rücklauf“ (`/members/tasks/forms`, kein eigener Menüpunkt) und zählt je Mitglied das jüngste Formular: offen ohne Rücklauf, oder rot abgelaufen bzw. gesperrt ohne Rücklauf, solange dem Mitglied noch eine Einwilligung fehlt. Ein neues Formular, ein Austritt oder das Erfassen aller Einwilligungen auf anderem Weg nimmt es heraus; ein ohne Ersatz ungültig gemachtes Formular zählt nicht.
- Man sieht nur Kacheln, für die man das Recht hat: Anträge mit `member.applications` (Aufnahme) bzw. `member.write` (Änderungen), alle anderen, auch Ehrungen, mit `member.write`. Wer nur `member.applications` hat, sieht also nur die Kachel Anträge.
- Alle Unterseiten außer Anträge zeigen nur Mitglieder bzw. Mitgliedschaften mit mindestens einer Person, die man **schreiben** darf, und verlangen `member.write` in einem Ensemble. Die Endpunkte rechnen beim Aufruf; einen Hintergrundjob gibt es noch nicht.
- **Satzungsverstöße** (früher Reiter Jahreswechsel) rechnet jede Mitgliedschaft zweimal: **jetzt**, also heute mit der geltenden Fassung (Alter zum letzten Stichtag `referenceDayFor(heute)`), und **zum nächsten Stichtag** mit der Fassung, die dann gilt (`StatuteService.at(Stichtag)`). Verstöße von heute stehen oben und rot; ein Fall, der heute schon gilt, erscheint zum Stichtag nicht noch einmal. Fälle:
  - `limit-exceeded`: Grenze am Stichtag überschritten (ohne Ausnahme). Ein Fall je Person, die bis dahin vom Kind zum Erwachsenen wird, mit den Vorschlägen „Ausnahme in Ausbildung“ bzw. „Nachweis erfasst“ (wenn jünger als `trainingUntil`) und „Eigene Mitgliedschaft“. Ohne solche Person ein Fall ohne Vorschlag.
  - `proof-expiring`: Nachweis gilt heute, aber nicht mehr am Stichtag, und die Person ist dann im Alter dafür.
  - `model-outgrown`: Einzelmodell mit `untilAge`, das die Person am Stichtag erreicht. Vorschlag: Wechsel zum Folgemodell `successorKey`.
  - `single-remaining`: Gruppenmodell mit nur einer Person am Stichtag (etwa nach einem Austritt). Vorschlag: Wechsel zum Folgemodell.
  - `model-removed`: Das Modell steht in der Fassung zum Stichtag nicht mehr.
- `untilAge` und `successorKey` sind neue, optionale Felder eines Modells in der Satzung (Voreinstellung: Jugend bis 18, danach Aktiv; Familie danach Aktiv). „Eigene Mitgliedschaft“ nimmt das Folgemodell, sonst das erste Einzelmodell.
- Bei Verstößen von heute ist der Stichtag in Fall-ID und Vorschlägen das heutige Datum; `limit-exceeded` gibt es dann nur als Fall ohne Person und ohne Vorschlag, `proof-expiring` gar nicht (abgelaufene Nachweise stehen unter Fristen).
- **Fall-ID** `<art>.<mitgliedschaft>.<eintrag der person | ->.<stichtag>`: ohne gespeicherten Zustand ableitbar. `resolve` rechnet den Fall neu; ist er erledigt oder hat sich der Stichtag geändert, antwortet es `404`. Die Person steht über die Zeile in `club_membership_members` im Schlüssel, damit die ID keine Mitglieds-ID einer nicht lesbaren Person verrät.
- Vorschläge: `switch-model` ab Stichtag, `own-membership` trägt die Person zum Vortag des Stichtags aus und legt ab dem Stichtag eine Einzelmitgliedschaft an, `training-exception`/`proof-recorded` erfassen einen Nachweis ab heute mit Ablauf heute + `trainingProofMonths` (minus einen Tag).
- Die Fälle zum Stichtag erscheinen ab „Jahreswechsel prüfen ab“ (Einstellung in `member_settings`, Standard `10-01`): gemeint ist das letzte Vorkommen dieses Datums vor dem nächsten Stichtag. Vorher liefert `year-end` `active: false` und nur die Verstöße von heute; die Hinweise an Mitgliedschaft und Person folgen derselben Regel.
- **Datenqualität:** fehlende Pflichtangaben (Geburtsdatum, Eintritt, Straße, PLZ, Ort), ungültige E-Mail-Adresse (Prüfung wie im Formular), Minderjährige ohne erziehungsberechtigte Person, Mitglieder ohne aktuelle Mitgliedschaft; Ausgetretene nicht. „Beheben“ öffnet den passenden Reiter und setzt den Fokus auf das Feld oder den Abschnitt (`features/members/checks/check-target.ts`).
- **Fristen & Nachweise:** in dieser Scheibe Ausbildungsnachweise, die abgelaufen sind oder in den nächsten 60 Tagen ablaufen, solange die Person jünger als `trainingUntil` ist. Qualifikationen und Führungszeugnis kommen in Scheibe 4 als weitere `kind` in dieselbe Liste.
- **Zahl in der Seitenleiste** (`members/nav-counts`): Summe aller Kacheln, die man sehen darf (Fälle zum Stichtag nur, wenn aktiv); ohne `member.write` und `member.applications` `null`. Ein Cache ist nicht nötig: Die Abfragen laufen über die sichtbaren Mitglieder eines Vereins (wenige hundert), mit vier Abfragen für die Satzungsverstöße und je einer für Datenqualität, Fristen und Anträge; die Seitenleiste lädt die Zahl einmal beim Start und nach Aktionen, nicht bei jeder Navigation. Ein Cache müsste zudem je Person (Sichtbarkeit) gehalten und bei jeder Änderung an Mitgliedern, Fassungen und Einstellungen verworfen werden. Mit dem Hintergrundjob „Prüfungen rechnen“ lässt sich das später ersetzen.

### Protokoll

- Lesend: `memberships/{id}/detail` schreibt je lesbarer Person einen Eintrag (Baustein `membership`); `members/{id}/membership` für das Mitglied und jede lesbare Person der Gruppe. Gruppensuche, Prüfungen und Liste werden nicht protokolliert.
- Ändernd (Baustein `membership`): `membership` (alte → neue Mitgliedschaft), `membership.until`, `membership.model`, `membership.modelFrom`, `membership.payer`, `membership.limitOverride` je betroffener lesbarer Person; `trainingProof.provedOn`/`trainingProof.until`. Die Einstellung als Baustein `check-settings`.

## Qualifikationen, Ämter & Ehrungen (Scheibe 4: V-15 bis V-20)

Endpunkte: [api.md › 14a](api.md#qualifikationstypen-v-15), [14b](api.md#14b-members--mitglieder), [14e](api.md#14e-honors--ehrungen). Code: `apps/api/src/honors/`, `apps/api/src/members/member-achievements.*`, `apps/api/src/member-settings/{qualification-types,honor-rules}.*`; Rechenkern als reine Funktionen in `libs/shared/src/lib/honors/honor-engine.ts`.

### Qualifikationen (V-15, V-16)

- Typen haben keine Fassungen; Änderungen stehen im Protokoll. Die Vorlage aus V-15 übernimmt „Vorlage übernehmen“; schon vorhandene Namen bleiben unverändert. Ausgeblendete Typen lassen sich nicht neu eintragen, vorhandene Einträge und Hinweise bleiben.
- Je Mitglied und Typ zählt die **jüngste** Qualifikation (spätestes `valid_until`, unbegrenzt vor allem anderen). Eine Erneuerung beendet so den Hinweis der alten.
- **Läuft ab** (`expiring`): `valid_until` liegt zwischen heute und heute + Erinnerung des Typs (ohne Erinnerung erst am Tag selbst; unter Prüfungen gelten dann 2 Monate). **Abgelaufen**: vor heute. Beides erscheint am Mitglied, als Hinweis und Filter in der Liste und unter Aufgaben › Fristen & Nachweise.

### Führungszeugnis (V-17)

Nur die Einsicht wird vermerkt: eingesehen am und von (Freitext, Vorschlag: angemeldete Person), ausgestellt am, Wiedervorlage (Vorschlag: Ausstellung + 5 Jahre). Lesen braucht `member.criminal-record-read`, Schreiben `member.criminal-record` (Verein) und ein sichtbares Mitglied; ohne das Recht liefert der GET eine leere Liste mit `allowed: false`, die Oberfläche zeigt die Karte gar nicht. Die Wiedervorlage des jüngsten Vermerks erscheint unter Fristen nur für Personen mit dem Recht.

### Ämter (V-20)

Ämter sind Freitext mit Von/Bis; die Oberfläche schlägt vorhandene Namen vor, damit Bedingungen „Jahre in einem Amt“ die Namen treffen (Vergleich ohne Groß-/Kleinschreibung). Ämter vergeben keine Rechte.

### Ehrungen (V-18, V-19)

- **Regeln** sind Regeln mit Zeitraum der Art `honor-rule` in `rules` (wie die Satzung, siehe `docs/api.md` „Satzung & Regeln“). Ein Jahr rechnet mit den Regeln, die am 01.01. dieses Jahres gelten; die Voreinstellungen aus `honor-defaults.ts` gelten immer, bis sie geändert werden.
- **Jahre ohne Unterbrechungen:** Die Zeiträume (aktive Status nach `countsAsActive` der heutigen Satzung, alle Status außer `exited`, Ämter) werden zusammengeführt. Erreicht ist N Jahre nach dem ersten Beginn, verschoben um die Tage jeder Lücke. Ein durchgehender Zeitraum ab 01.03.2017 erreicht 10 Jahre am 01.03.2027; eine Lücke von einem Jahr verschiebt um 365 bzw. 366 Tage.
- **Bedingungen:** `age` am Geburtstag, `qualification` am ersten Erwerb (unabhängig vom Ablauf), `honor` am Datum der Vergabe. `all` nimmt das späteste, `any` das früheste Datum; fehlt bei `all` eines, ist die Regel nicht erreicht.
- **Fällig** (Pflicht) ist eine Ehrung im Jahr, in dem sie erreicht wird, solange sie nicht vergeben ist und das Mitglied an dem Tag nicht ausgetreten ist. Frühere Jahre lassen sich über die Jahresauswahl ansehen.
- **Vorschläge** sind berechnet, nicht gespeichert: jede Vorschlagsregel, die bis Jahresende erreicht ist und nicht vergeben wurde, bei nicht ausgetretenen Mitgliedern. Gespeichert wird nur die Entscheidung je Mitglied, Regel und Jahr (`honor_proposals`): „Zustimmen“ macht sie im Jahr fällig, „Nicht jetzt“ blendet sie für das Jahr aus (im Folgejahr erscheint sie wieder), „Zur JHV vormerken“ markiert sie. Die Begründung ist Pflicht, wenn die Regel es verlangt; jede Entscheidung steht mit alt/neu im Protokoll.
- **Vergabe:** je Mitglied und Regel höchstens einmal (eindeutiger Index); Einträge ohne Regel (etwa ein Ehrenbrief) sind frei. Vergeben über die Seite Ehrungen (Auswahl) oder am Mitglied.
- **Einwilligung:** Bei Verbandsehrungen mit „Einwilligung nötig“ prüft der `ConsentGate` die Wirkung `federation-transfer`. Ohne erteilte Einwilligung ist der Eintrag als „Fehlt“ markiert und fehlt im Export für den Verband.
- **Vorschau** einer Regel zählt über alle nicht ausgetretenen Mitglieder (ohne Namen) je Jahr: Pflicht erreicht im Jahr, Vorschlag erreicht bis Jahresende.
- Wie bei den Prüfungen rechnen alle Endpunkte beim Aufruf; einen Hintergrundjob „Ehrungen rechnen“ gibt es noch nicht. `honor_proposals` hält nur Entscheidungen, deshalb braucht es keinen Abgleich nach Regeländerungen.

- Entscheidungen über Vorschläge gelten für ihr Jahr. Ein genehmigter Vorschlag erscheint unter „Fällig“ und lässt sich nicht mehr umentscheiden; wird die Ehrung im Jahr nicht verliehen, kommt sie im Folgejahr wieder als offener Vorschlag. Ausgetretene erscheinen auch mit Genehmigung nicht mehr als fällig.
- Vor der ersten gültigen Fassung der Ehrungsregeln gelten die Standardregeln; eine geplante Fassung wirkt erst ab ihrem Datum.
- Erinnerungsvorlauf ohne eigene Angabe am Qualifikationstyp: 2 Monate, überall gleich (Liste, Karte, Prüfungen). Archivierte Typen erzeugen keine Hinweise mehr.

### Protokoll

- Lesend: `qualifications`, `criminal-record`, `honors`, `offices` am Mitglied. Die Seite Ehrungen wird nicht protokolliert, jeder Export schon (je Mitglied, Art `export`).
- Ändernd: `qualification.<Typ>.<Feld>`, `criminalRecord.<Feld>`, `office.<Name>.<Feld>`, `honor.<Regel oder Name>`, `proposal.<Regel>.<Jahr>`; in den Einstellungen die Bausteine `qualification-types` und `honor-rules`.

## Datenschutz & Zugang (Scheibe 5: V-21 bis V-30, V-50)

Endpunkte: [api.md › 14a](api.md#einwilligungsarten-v-21), [14b](api.md#einwilligungen-zugang-anträge-scheibe-5), [Meine Mitgliedsdaten](api.md#meine-mitgliedsdaten-v-24-v-29-v-30), [14f–14h](api.md#14f-requests--anträge). Code: `apps/api/src/privacy/`, `apps/api/src/member-settings/{consent-types,retention}.*`, Anbindung des Identity-Servers in `apps/api/src/privacy/idp/` und `apps/api/src/auth/{idp-token.service,member-link.repository}.ts`.

### Einwilligungen (V-21, V-22)

- Eine Einwilligungsart hat Wirkungen (`photo-list`, `birthday-list`, `federation-transfer`, `email`, `account-access`) und Textfassungen mit `valid_from`. Ein neuer Text gilt ab einem Tag ab heute; erteilte Zustimmungen bleiben an ihrer Fassung, das Mitglied zeigt „neuerer Text“.
- Am Mitglied zählt das jüngste Ereignis je Art (`granted`/`revoked`, sonst `open`). Gespeichert wird die Fassung, die am Entscheidungstag galt.
- Unter 16 (am Entscheidungstag) braucht ein Eintrag eine erziehungsberechtigte Person; vorgeschlagen werden die eingetragenen Erziehungsberechtigten. Im eigenen Profil kann das Mitglied erst ab 16 selbst entscheiden.
- Ein Widerruf von `account-access` sperrt ein verknüpftes Konto sofort (wie beim Austritt, nie das letzte aktive Admin-Konto).

### Zugang (V-27, V-28)

- Ein Konto setzt die Erlaubnis `account-access` voraus; „Erlaubnis erfassen“ legt die Art beim ersten Mal selbst an.
- `IDP_KIND` wählt den Weg. **Keycloak** und **Authentik**: VM-Web ruft die Admin-API mit dem Access-Token der angemeldeten Person auf; die Rechte dafür vergibt der Identity-Server. Das Token holt VM-Web mit einer kurzen Umleitung zum Vereins-Login und speichert es nicht ([security.md](security.md#token-des-identity-servers)). Keycloak schickt die Einladung per E-Mail, Authentik gibt einen Link zurück, den die Oberfläche zum Kopieren zeigt. **Pocket ID** und **andere**: Die Oberfläche zeigt Vorname, Nachname, E-Mail und Benutzername zum Kopieren und einen Link auf `IDP_ADMIN_URL`; VM-Web merkt sich nur „eingeladen“.
- Verknüpft wird beim ersten Login: über das gespeicherte Subjekt oder, wenn der Identity-Server die E-Mail als bestätigt meldet, über die E-Mail-Adresse, sofern genau ein eingeladenes Mitglied passt. Von Hand: „Vorhandenes Konto verknüpfen“.

### Meine Mitgliedsdaten und Änderungsanträge (V-29, V-30)

- Das Profil zeigt die eigenen Daten, Mitgliedschaft, Jahre (Mitglied und aktiv, aus den Zeiträumen wie bei den Ehrungen), Qualifikationen, Ehrungen und Ämter.
- Ein Antrag betrifft nur Nachname und Kontaktfelder; gespeichert werden die gewünschten und die bisherigen Werte. „Übernehmen“ schreibt sofort oder, mit Stichtag in der Zukunft, setzt den Antrag auf „geplant“; der Wartungsjob übernimmt ihn am Stichtag. Ablehnen braucht einen Grund, den das Mitglied sieht. Offene Anträge kann das Mitglied zurückziehen.

### IBAN im Profil (BU-20)

- Die IBAN (`members.iban`) ist freiwillig und dient nur dazu, eine [Erstattung](accounting.md#auslagenerstattung) vorauszufüllen. Die Person ändert und löscht sie selbst, ohne Änderungsantrag, weil sonst die Mitgliederverwaltung den Wert sähe. Das Feld erscheint, wenn eine Kasse erreichbar ist (`canClaim`) oder schon eine IBAN gespeichert ist.
- Nur die Person selbst sieht sie. Kein Recht `member.*` und auch nicht das Admin-Kennzeichen öffnen sie; sie fehlt in Stammdaten, Listen, Suche, Import, Berichten und Rundmails. In der eigenen Datenauskunft steht der Wert; in der Auskunft, die die Mitgliederverwaltung erzeugt, steht nur, dass eine IBAN gespeichert ist.
- Das Protokoll nennt das Feld „IBAN“ im Baustein `master-data`, ohne alten und neuen Wert.
- Sie besteht nur, solange das Konto verknüpft ist: „Verknüpfung lösen“, das Löschen des Kontos und die Reduktion im Archiv leeren sie. Ein später verknüpftes Konto sieht die alte IBAN deshalb nie.
- Ein Konto gehört zu höchstens einem Mitglied (`account_user_id` ist eindeutig). Erziehungsberechtigte reichen Auslagen mit der IBAN ihres eigenen Mitglieds ein, nie mit der eines Kindes.

### Archiv und Wartungsjob (V-23, V-25)

- Ausgetreten ist, wessen jüngster Status `exited` ist und bereits gilt. Ein geplanter Austritt steht erst ab dem Folgetag des Austrittsdatums im Archiv und lässt sich vorher nicht reduzieren, auch nicht, wer ausgetreten ist und schon einen geplanten Wiedereintritt hat. Reduziert wird `archive_years` Jahre nach dem letzten Mitgliedstag (Austritt − 1 Tag): Beziehungen, Notfallkontakte, Qualifikationen, Führungszeugnis-Vermerke, Einwilligungen, Anträge, Vorschläge und Mitgliedschaften werden gelöscht, Kontaktdaten, IBAN und Konto-Verknüpfung geleert; Name, Ein- und Austritt, Status, Ehrungen und (mit `keep_offices`) Ämter bleiben.
- `MaintenanceService` (`apps/api/src/maintenance`) läuft stündlich und erledigt jede Aufgabe einmal je Tag. Die Bereiche melden ihre Aufgaben an; die Reihenfolge steht in `MAINTENANCE_ORDER`: fällige Reduzierungen, geplante Anträge, Protokolleinträge älter als `audit_months` löschen, dann Formular-PDFs, unbestätigte Anträge, Mailempfänger, hängende Importe und die IBAN ausgezahlter Erstattungen (BU-17). Scheitert eine Aufgabe, laufen die übrigen weiter; nur sie wird stündlich wiederholt. Einträge des Jobs stehen mit Person „VM-Web“ im Protokoll. In Tests (`NODE_ENV=test`) startet er nicht.

### Protokoll-Ansicht (V-25)

Nur mit Admin-Kennzeichen: Seite „Protokoll“ mit Filtern (Art, Person, Zeitraum), Export als XLSX und Reiter „Protokoll“ am Mitglied. Gelöschte Mitglieder erscheinen ohne Namen.

- **Lesezugriffe** werden einzeln gespeichert, aber zusammengefasst gezeigt: gleiche Person, gleiches Mitglied, bis mehr als fünf Minuten Pause ist. Die Zeile nennt zwei Bereiche und klappt die übrigen auf. Ohne Filter bleiben Lesezugriffe ausgeblendet („Ohne Lesezugriffe“).
- **Texte statt Schlüssel:** `describeAudit()` übersetzt Baustein, Feld und Werte; Namen aus Satzung, Ehrungsregeln, Qualifikations- und Einwilligungsarten kommen von der API. Ein unbekanntes Feld heißt „Sonstige Änderung (<Schlüssel>)“.
- **Neues Feld oder neuer Baustein im Protokoll:** in `audit-description.ts` eintragen, dazu je ein Text in `members.scope.json` (`audit.texts`) und `audit-export-texts.ts`. Tests in `audit-export-texts.spec.ts`, `audit-log.spec.ts` und `privacy.integration.spec.ts` schlagen sonst fehl.

### Datenschutzerklärung (V-26, V-50)

Das Modul `members` der Datenschutzerklärung ist aktiv, sobald es ein Mitglied gibt. Hosting hat drei Optionen (`self`, `rented`, `provider`); ohne Name und Anschrift des Hosters steht ein allgemeiner Satz, ohne Vertrag zur Auftragsverarbeitung entfällt der Hinweis darauf und die Konfiguration warnt.

### Protokoll

Bausteine `consents`, `account`, `change-requests`, `data-export`, `archive`, `maintenance`; in den Einstellungen `consent-types` und `retention`.

## Formulare & QR-Code (Scheibe 6: V-47, V-48)

Endpunkte: [api.md › 14i, 14j](api.md#14i-forms--formulare--rücklauf). Code: `apps/api/src/forms/`; QR-Code-Erzeugung ohne Fremdbibliothek in `apps/api/src/forms/qr/qr-code.ts` (Byte-Modus, Fehlerkorrektur M, Version 1–10, gegen eine Referenzbibliothek geprüft).

### Formular-Code

- Format `EW-XXXX-XXXX`, 8 Zeichen aus `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (ohne 0, O, 1, I, L), zufällig (`crypto.randomInt`). Gespeichert wird nur der SHA-256-Hash; der Klartext steht nur im PDF.
- Gilt 90 Tage ab Ausstellung, für genau ein Mitglied und die Textfassungen, die gedruckt wurden. Verbraucht ist er nach dem ersten Erfassen (Papier oder online).
- Der QR-Code enthält `<PUBLIC_BASE_URL>/einwilligung/<Code>`; ohne Scanner gibt man den Code auf `/einwilligung` ein.
- Nicht angemeldet: Initialen und Texte sind sichtbar, der volle Name erst nach dem richtigen Geburtsdatum (steht nicht auf dem Formular). Nach 5 Fehlversuchen ist der Code gesperrt. Unter 16 bestätigt eine erziehungsberechtigte Person mit Namen.
- Angemeldet als das Mitglied: direkt, ohne Geburtsdatum (mit CSRF-Prüfung). Angemeldet mit `member.write` für das Mitglied: Weiterleitung zur Schnellerfassung. Sonst: Hinweis „gehört zu einer anderen Person“ mit Abmelden.

### Serien-PDF und Rücklauf

- Formulare entstehen in der Mitgliederliste: Mitglieder auswählen (Checkbox je Zeile, „alle auf dieser Seite“, danach „Alle Treffer auswählen“ bis 500 nach Filter) und „Formulare drucken“. Der Hinweis-Filter „Einwilligungen offen“ findet Mitglieder, denen zu mindestens einer aktiven Einwilligungsart eine Entscheidung fehlt. Vor dem Erzeugen prüft `forms/check-batch` die Auswahl: Ausgetretene und nicht änderbare Mitglieder fallen heraus; wer schon ein offenes Formular hat, wird übersprungen oder bekommt ein neues (`replaceOpen`, der alte Code wird in derselben Transaktion ungültig). Am Mitglied bleibt „Formular drucken“. Die Serien-Arten `open-consents` und `ensemble` gibt es in der API weiter, die Oberfläche erzeugt sie nicht mehr.
- Je Mitglied eine Einwilligungserklärung (vorausgefüllt mit Name, Mitgliedsnummer, Ausstellungsdatum, ohne Geburtsdatum; Ja/Nein je Art; Unterschriftsfelder auch für Erziehungsberechtigte), dahinter die Datenschutzhinweise. Die Hinweise sind die erzeugte Datenschutzerklärung (S-7) als PDF; ohne vollständige Erklärung fehlt das Beiblatt und die Vorschau meldet `privacy-notice-unavailable`.
- Das Serien-PDF liegt 90 Tage im Dateispeicher (Wartungsjob `formPdfsRemoved`), danach nur noch die Statistik.
- Schnellerfassung: je Art Ja, Nein oder leer; leer schreibt nichts. Gespeichert als `paper` mit Eingangsdatum und erfassender Person. „Code ungültig machen“ stellt sofort ein neues Formular aus.
- Unterschriebene Formulare werden nicht eingescannt; VM-Web vermerkt nur, dass das Papier vorliegt.

### Leerer Aufnahmeantrag

Felder der Stammdaten, Modelle mit Beiträgen der heutigen Satzung, Erziehungsberechtigte, Einwilligungsarten zum Ankreuzen und ein Feld „Vom Verein auszufüllen“. Ist der Online-Antrag eingeschaltet, trägt er einen QR-Code zu `/aufnahme`.

### Protokoll

Ausgabe einer Serie: Art `export`, Baustein `forms`, je Mitglied. Erfassen: Baustein `consents`, Feld `consent.<Art>`; online ohne Anmeldung mit Person „Formular-Code“. Ungültig machen: Baustein `forms`.

## Online-Aufnahme & Anträge (Scheibe 7: V-31 bis V-34, V-57)

Endpunkte: [api.md › Aufnahmeantrag](api.md#aufnahmeantrag-v-31-v-32), [14f](api.md#14f-requests--anträge), [14k](api.md#14k-join--online-aufnahmeantrag-öffentlich). Code: `apps/api/src/join/`, `apps/api/src/member-settings/join-settings.*`, E-Mail in `apps/api/src/mail/`.

### E-Mail

`MailService` schickt Text-Mails über SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURITY` = `tls` | `starttls` | `none`, `SMTP_USER`, `SMTP_PASSWORD`, `MAIL_FROM`). Der SMTP-Client in `apps/api/src/mail/smtp-client.ts` kommt ohne Fremdbibliothek aus (EHLO, STARTTLS, AUTH PLAIN/LOGIN, UTF-8 als Base64). Ohne `SMTP_HOST` oder `MAIL_FROM` gilt der Versand als nicht eingerichtet. Mails gehen direkt beim Aufruf raus; schlägt das fehl, bleibt der Antrag gespeichert und lässt sich die Bestätigung erneut senden. Eine Warteschlange mit Wiederholung kommt mit dem Mail-Versand der Scheibe 9.

### Einstellungen (V-31)

- Standardmäßig aus; einschalten nur mit eingerichtetem E-Mail-Versand. Name, Geburtsdatum und E-Mail sind immer Pflicht; Anschrift, Telefon, Geschlecht und Instrument je Pflicht, optional oder ausgeblendet. Eigene Felder fragt der Antrag nicht ab.
- Wählbare Modelle und abgefragte Einwilligungen (auch „Zugang zu VM-Web“) aus der heutigen Satzung bzw. den Einwilligungsarten. Satzung und Beitragsordnung werden aus den Links der Satzungsfassung verlinkt und müssen bestätigt werden.
- Start-Status beim Annehmen; ohne Wahl der erste Status der Satzung. Frist für unbestätigte Anträge (Standard 7 Tage).

### Antrag und Bestätigung (V-32, V-33)

- Unter 18 (am Antragstag) sind Name und Zustimmung einer erziehungsberechtigten Person Pflicht; sie wird beim Annehmen als verknüpfte Person angelegt.
- Schutz vor Spam: Honeypot-Feld und höchstens 5 Anträge je IP-Adresse und Stunde (Cache). Die Antwort verrät nicht, ob die Mail ankam.
- Der Bestätigungslink führt auf die Frontend-Seite `/aufnahme/bestaetigen/:token`; erst sie bestätigt per POST. Das Token meldet niemanden an.
- Unbestätigte Anträge löscht der Wartungsjob nach der Frist (`unconfirmedApplicationsRemoved`).

### Annehmen und Ablehnen (V-34, V-57)

- Nur mit „Aufnahmeanträge bearbeiten“ (`member.applications`); Ensembles nur aus den eigenen `member.create`-Ensembles, sonst ohne Ensemble.
- Beim Annehmen entsteht nur das Mitglied (Herkunft `application`), mit Mitgliedschaft im gewählten Modell und den Einwilligungen; ein Konto folgt über V-27/V-28. Liegt „Zugang zu VM-Web“ vor, öffnet die Oberfläche danach den Reiter „Einwilligungen & Zugang“.
- Ablehnen braucht einen Grund, der per Mail an die antragstellende Person geht.

- Annehmen läuft in Schritten: Antrag sperren (`accepting`), Mitglied anlegen und sofort am Antrag vermerken, Einwilligungen erfassen, Antrag abschließen. Scheitert ein Schritt nach dem Anlegen, bleibt der Antrag in der offenen Liste (als „bestätigt“) und ein erneutes „Annehmen“ setzt beim vorhandenen Mitglied fort; schon erfasste Einwilligungen werden nicht doppelt erfasst. Ein Lauf, der länger als 5 Minuten in `accepting` steht, gilt als abgebrochen und lässt sich ebenso fortsetzen.
- Die Ablehnung geht nur per E-Mail an Anträge mit bestätigter Adresse. „Bestätigung erneut senden“ erneuert das Token erst, wenn die E-Mail rausging, und startet die Frist für unbestätigte Anträge neu.
- Die Zählung je Adresse hat ein festes Zeitfenster von einer Stunde ab dem ersten Versuch.

### Protokoll

Einstellungen: Baustein `join-settings`. Detail lesen, annehmen, ablehnen: Baustein `applications`; das angelegte Mitglied zusätzlich mit allen Feldern wie beim Anlegen und `consent.<Art>`.

## Import (Scheibe 8: V-51 bis V-55)

Endpunkte: [api.md › 14l](api.md#14l-member-import--import). Code: `apps/api/src/member-import/`; Prüfung als reine Funktion in `import-rows.ts`. Importiert wird nur CSV, aus Excel speichert man als „CSV (Trennzeichen-getrennt)“. Wie beim Stück-Import liest der Browser die Datei (`apps/web/src/app/shared/csv/csv.ts`: Trennzeichen `;`, `,` oder Tab, erkannt an der Kopfzeile; was kein gültiges UTF-8 ist, wird als Windows-1252 gelesen), lässt Spalten ohne Namen und ohne Daten weg, übernimmt Zellen mit mehr als 500 Zeichen leer (die Seite nennt sie mit Zeile und Spalte; meist ein Freitextfeld oder ein fehlendes Anführungszeichen), prüft die Grenzen und schickt nur Kopfzeile und Zellen; eine Dateigröße zählt nicht. Die API bereinigt die Zeilen in `import-table.ts` und speichert sie in `import_rows`. Werte bleiben Text, führende Nullen (PLZ, Mitgliedsnummer) also erhalten. Gespeicherte Zuordnungen bieten nur eigene Ensembles an; der Verlauf zeigt nur eigene Läufe (Admins alle).

### Ablauf

1. **Hochladen** (CSV, erste Zeile Spaltennamen) mit Modus „Neue Mitglieder importieren“ oder „Bestehende Mitglieder ergänzen“. Rohdaten liegen in `import_rows`.
2. **Zuordnen:** jede Spalte einem Feld oder „nicht übernehmen“; Werte für Geschlecht, Status, Mitgliedschaft, Ensembles (nur eigene mit `member.create`) und Einwilligungen (erteilt/nicht erteilt). Vorschläge kommen aus der gemerkten Zuordnung, sonst aus bekannten Spaltennamen und den Namen von Status, Modellen und Ensembles. „Merken“ speichert die Zuordnung nach Spaltennamen. Eigene Felder (V-2, V-52) stehen als Ziel zur Wahl; bei Auswahlfeldern werden die Werte wie beim Geschlecht zugeordnet, bei Mehrfachauswahl getrennt an `,`, `;` und `/`. Wer `member.settings` hat, wählt wie beim Stück-Import in der Feldauswahl einer Spalte „Neues eigenes Feld …“ und gibt darunter Name, Typ und Zweck an: Name aus dem Spaltennamen, Typ vorgeschlagen aus den Werten (Datum, Zahl, Ja/Nein, Auswahl bei wenigen sich wiederholenden Werten, sonst Text), Zweck Pflicht (vorbelegt mit dem zuletzt eingegebenen). Die Felder entstehen beim Klick auf „Prüfen“, vor der Prüfung der Zuordnung; Auswahlwerte entstehen aus den Werten der Spalte. Beim Ergänzen werden geänderte eigene Felder wie Stammdaten übernommen und bei der Rücknahme zurückgesetzt.
3. **Prüfen:** je Zeile Pflichtfelder (Vor- und Nachname), Datumsformate (`TT.MM.JJJJ`, `TT.MM.JJ`, `JJJJ-MM-TT`), E-Mail, nicht zugeordnete Werte, unter 18 ohne erziehungsberechtigte Person, Einwilligungen ohne Datum, doppelt in der Datei mit der Zeile, in der die Person zuerst steht (auch dieselbe Mitgliedsnummer oder beim Ergänzen dasselbe Mitglied zweimal), Mitgliedsnummer schon vergeben (auch außerhalb des eigenen Bereichs). Mögliche Doppelte: gleiche Mitgliedsnummer oder gleicher Vor- und Nachname, wenn das Geburtsdatum gleich ist oder auf einer Seite fehlt (sichtbare Mitglieder) – eine reine Namensliste wird also auch ohne Geburtsdatumsspalte gegen den Bestand geprüft. Je Feld gibt es nur eine Meldung: Ein falsches Datum gilt nicht zusätzlich als fehlend.
   - **Fehlende Angaben:** Die Seite zählt Zeilen ohne Mitgliedschaft, Ensemble, Eintrittsdatum und Status und bietet je eine Vorgabe für alle an. Werte der Zeile gehen vor, auch „Nicht übernehmen“. Gruppenmodelle sind als Vorgabe ausgeschlossen. Ein Status, der auf „Standardstatus verwenden“ steht, wird je Zeile genannt.
   - **Familien:** mindestens zwei fehlerfreie Zeilen mit gleicher Anschrift, wenn die Satzung ein Gruppenmodell hat. Teilen sich alle einen Nachnamen oder einen Teil eines Doppelnamens, heißt die Gruppe „Familie“, sonst „Gleiche Anschrift“. Wohnen mehrere Familien unter einer Anschrift, entsteht je Nachname ein eigener Vorschlag. Alle Vorschläge sind ausgeschaltet.
   - **Erziehungsberechtigte:** Für Minderjährige ohne Angabe schlägt die Seite Volljährige mit gleicher Anschrift und gleichem Nachnamen vor, unabhängig von der gemeinsamen Mitgliedschaft und ebenfalls ausgeschaltet.
   - Zeilen lassen sich korrigieren, überspringen oder trotz möglichem Doppel anlegen (nicht bei gleicher Mitgliedsnummer).
4. **Übernehmen:** nur ohne offene Fehler und Doppelte. Jede Zeile läuft durch dasselbe Anlegen wie das Formular (Herkunft `import:<Lauf>`, Mitgliedsnummer aus der Datei oder die nächste freie, Ensembles, Status, Mitgliedschaft, erziehungsberechtigte Person). Ausgewählte Erziehungsberechtigte aus der Datei werden zuerst angelegt und dann mit dem Kind verknüpft. Angenommene Familien bekommen eine gemeinsame Mitgliedschaft im Gruppenmodell. Einwilligungen nur mit Datum, mit der Textfassung zu diesem Datum und Form `import`; ohne Datum bleiben sie offen und wirken wie „Nein“. Es entstehen keine Konten (V-27).
5. **Abschluss:** Serien-PDF für alle neu angelegten Mitglieder (V-55). Die Adresse `?run=<id>` zeigt den Lauf in jedem Zustand, auch später aus „Bisherige Importe“. Die Codes im PDF sind nur als Hash gespeichert; ist das PDF gelöscht, entsteht ein neues mit neuen Codes.

### Ergänzen

Gefunden wird über die Mitgliedsnummer, sonst über Name und Geburtsdatum, nur unter Mitgliedern, die die Person ändern darf. Geändert werden nur zugeordnete Stammdaten-Spalten, die sich unterscheiden (leere Vor- und Nachnamen werden nie übernommen); die Vorschau zeigt alt → neu. Nicht zuordenbare und unveränderte Zeilen werden nicht übernommen.

### Historie

Statt einer vollständigen Status- und Modellhistorie nimmt der Import ein Startdatum: „Status seit“, sonst „Eintritt“, sonst heute. Ab diesem Tag gelten Status, Ensembles und Mitgliedschaft; daraus rechnen Ehrungen (V-18) die Jahre. Mehrere Historienzeilen je Person sind noch nicht möglich.

### Rücknahme

Ein Lauf lässt sich als Ganzes zurücknehmen, solange die Frist (`import_rollback_days`, Standard 7 Tage, Einstellungen › Datenschutz) läuft und keines der Mitglieder danach geändert wurde (Protokolleinträge Art `change` außerhalb des Bausteins `member-import` oder ein jüngeres `members.updated_at`). Beim Erstimport werden die Mitglieder samt leer gewordener Mitgliedschaften gelöscht, beim Ergänzen die alten Werte zurückgeschrieben (in umgekehrter Zeilenfolge) und die Einwilligungen mit Form `import` entfernt, die diese Mitglieder zwischen Upload und Abschluss des Laufs bekommen haben. Die Rücknahme sperrt Lauf und Mitglieder und prüft in derselben Transaktion erneut, ob jemand etwas geändert hat. Der Verlauf zeigt vorab, ob sie noch möglich ist, und nennt die geänderten Mitglieder. Sie ist auch gesperrt, wenn ein anderes Mitglied ein importiertes inzwischen als erziehungsberechtigte Person verknüpft hat.

Schlägt das Anlegen mitten im Lauf fehl (z. B. Grenze einer Familien-Mitgliedschaft), entfernt der Import die bis dahin angelegten Mitglieder wieder und meldet die Zeile. Eine einzige Datenbank-Transaktion über alle Zeilen ist es nicht, weil jede Zeile das normale Anlegen nutzt.

Während der Übernahme steht der Lauf auf `committing`; jede übernommene Zeile wird sofort mit ihrem Mitglied (und beim Ergänzen den alten Werten) gespeichert. Bricht der Prozess ab (Neustart, Speicher), gilt ein Lauf nach 30 Minuten in `committing` als hängengeblieben: beim nächsten Aufruf des Laufs oder im täglichen Wartungslauf (`stalledImportsReleased`) werden die angelegten Mitglieder (Herkunft `import:<Lauf>`) gelöscht bzw. die alten Werte zurückgeschrieben, und der Lauf steht wieder in der Vorschau.

## Berichte & Kommunikation (Scheibe 9: V-35 bis V-45)

Endpunkte: [api.md › 14m](api.md#14m-reports--berichte) und [14n](api.md#14n-mailing--empfängerlisten--e-mail). Code: `apps/api/src/reports/` (Rechenkern als reine Funktionen in `report-engine.ts`) und `apps/api/src/mailing/`.

### Wer was sieht (V-56)

Berichte, Empfängerlisten, Versand und Vorlagen brauchen `member.reports`. Gerechnet wird mit den Mitgliedern, die in Ensembles mit `member.reports` **und** `member.read` sichtbar sind, Mitglieder ohne Ensemble eingeschlossen. Fehlt eines der Rechte in irgendeinem Ensemble, ist das Ergebnis `complete: false`; die Oberfläche und das PDF sagen „unvollständig“.

### Berichte

| Bericht | Stichtag | Regel |
|---|---|---|
| Verbandsstatistik (V-35) | Datum | Bestand (Status am Tag, nicht `exited`) nach Altersgruppe, Geschlecht (w/m/d/ohne Angabe) und aktiv/passiv (`countsAsActive` des Status). Die Altersgruppen sind Obergrenzen in der Satzung (`federation.ageGroups`, Standard 18, 27, 40, 60); die letzte Gruppe ist offen. Ohne Geburtsdatum eigene Zeile. |
| Mitgliederentwicklung (V-36) | Jahr | Bestand am 31.12. des Vorjahres („01.01.“) und am 31.12.; Eintritte = Wechsel von „kein Status“ oder `exited` in einen anderen Status im Jahr (auch Wiedereintritte, damit die Bilanz aufgeht); wer ohne Eintrittsdatum erfasst wurde (Import), zählt nicht als Eintritt und steht getrennt als „ohne Eintrittsdatum“; Austritte = Austrittstag (Tag vor dem Status `exited`) im Jahr, Grund `deceased` zählt als Todesfall. Gründe mit Namen aus der Fassung zum Jahresende. |
| Altersstruktur (V-37) | Datum | Bestand in festen Gruppen bis 15, 16–25 … ab 66; Durchschnittsalter auf eine Stelle, jüngstes und ältestes Mitglied. |
| Geburtstage & Jubiläen (V-38) | Jahr | Runde Geburtstage (ab 10 alle Zehner, ab 65 auch Fünfer) und Vereinsjahre (Zehner und 25), wenn die Person am Tag Mitglied ist; nur mit Einwilligung der Wirkung `birthday-list`, die übrigen nur als Zahl. 29.02. fällt in anderen Jahren auf den 28.02. |
| Stimmrechtsliste (V-39) | Datum | Status mit `canVote` und Alter ≥ `voting.minAge`; ohne Geburtsdatum nicht aufgeführt, solange ein Mindestalter gilt. Alphabetisch nach Nachname; das PDF hat Spalten „Anwesend“ und „Unterschrift“. |
| Ehrungsliste (V-40) | Jahr | bleibt `honors/export` (Scheibe 4), die Berichte-Seite verlinkt darauf. |
| Qualifikationen (V-41) | Datum | je Mitglied und Art die neueste Qualifikation mit Stand gültig/läuft ab/abgelaufen; Führungszeugnisse nur mit `member.criminal-record-read`. |
| Datenqualität (V-42) | heute | wie die Seite Prüfungen, aber im Berichte-Umfang, plus abgelaufene Nachweise. Neu auch auf Prüfungen: „Einwilligungen nicht erfasst“, wenn für eine aktive Einwilligungsart keine Entscheidung vorliegt. |

Jeder Bericht lässt sich als PDF und XLSX herunterladen (V-43). Der Export wird mit Art `export`, Baustein `reports` protokolliert; Berichte mit Personen (Stimmrecht, Geburtstage, Qualifikationen, Datenqualität) schreiben je Person einen Eintrag.

### Empfängerlisten (V-44)

Filter: Ensembles, Status, Mitgliedschaftsmodell, Alter von/bis, nur Stimmberechtigte, Qualifikation läuft ab (Stand nicht „gültig“) und Empfänger (Mitglieder, Erziehungsberechtigte, beide). Ausgetretene sind nie dabei. Ungültige Adressen (Prüfung wie bei den Stammdaten, ohne Zeilenumbrüche) werden mit Grund ausgenommen. Ohne Einwilligung „E-Mail-Versand“ (Wirkung `email`) wird ein Mitglied ausgenommen, außer die Mitteilung ist als **notwendig** markiert (z. B. Einladung zur Jahreshauptversammlung); ohne Adresse ebenfalls, beides mit Grund. Gleiche Adressen werden zusammengefasst, Erziehungsberechtigte bekommen eine E-Mail für alle Kinder (`{kind_vorname}` = „Anna und Ben“).

Das Ermitteln protokolliert je Person einen Lesezugriff, der XLSX-Export einen Export. Gespeicherte Listen halten nur den Filter; gleicher Name überschreibt.

### Versand (V-45)

- Vorlagen mit Betreff, Text, „notwendig“ und den Platzhaltern `{anrede}` („Liebe Anna“, „Lieber Ben“, sonst „Hallo Kim“), `{vorname}`, `{nachname}`, `{kind_vorname}`; unbekannte Platzhalter werden abgelehnt.
- „Senden“ legt die Sendung mit allen Empfänger:innen in `mail_send_recipients` an und antwortet sofort. Eine Warteschlange im API-Prozess verschickt in Paketen zu 20 (alle 30 s und direkt nach dem Senden), versucht es bei Fehlern bis zu dreimal und holt Zeilen zurück, die länger als 10 Minuten in Arbeit hängen. Scheitert eine E-Mail, gibt der Lauf die übrigen Zeilen des Pakets sofort wieder frei (ohne Versuch zu zählen) und macht beim nächsten Durchgang weiter. Bei Rundmails wird die Einwilligung vor dem Versand noch einmal geprüft.
- Rundmails bekommen einen Abmeldelink `/abbestellen/<token>`. Das Token (192 Bit) steht als SHA-256 in der Datenbank; der Klartext nur, bis die E-Mail verschickt ist. Erst der Knopf auf der Seite ruft `POST mailing/unsubscribe` auf (Mail-Scanner öffnen Links vorab). Das widerruft für alle Mitglieder der E-Mail die Einwilligungen mit Wirkung `email` (Form `online`, Person „Abmeldelink“), soweit sie nicht schon widerrufen sind; ein erneuter Klick holt Fehlendes nach. Höchstens 30 Versuche je Adresse und Stunde.
- Protokoll: je Mitglied ein Eintrag Art `mail`, Baustein `mailing`, mit Liste (alt) und Betreff (neu). Der Verlauf zeigt wer, wann, Liste, Betreff, gesendet und fehlgeschlagen.
- Testmail an die eigene Adresse des Kontos, Betreff mit „[Test]“.
- Empfängerzeilen werden 180 Tage nach der Sendung im täglichen Wartungslauf (`mailRecipientsAnonymized`) geleert (Adresse, Mitglieder, Platzhalter, Token); die Zahlen im Verlauf bleiben, alte Abmeldelinks gelten dann nicht mehr.
- „Notwendig“ darf jede Person mit `member.reports` setzen; Verlauf und Protokoll zeigen es. Listen und Vorlagen sind für alle mit dem Recht gemeinsam, gleicher Name überschreibt.

