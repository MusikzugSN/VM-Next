# Mitgliederverwaltung – Grundlagen

Stand: 2026-11-30 · Scheiben 1 und 2 des Implementierungsplans (Anforderungen V-1 bis V-57 im Anforderungsdokument „VM-Web Mitgliederverwaltung“).

Dieses Dokument beschreibt die Regeln, auf denen alle weiteren Scheiben aufbauen. Endpunkte stehen in [api.md](api.md#14a-member-settings--einstellungen-mitglieder), Tabellen in [db-schema.md](db-schema.md).

## Bausteine im Code

| Baustein | Ort | Aufgabe |
| --- | --- | --- |
| Rechte `member.*` | `libs/shared/src/lib/common/permissions.schema.ts` | `member.write` schließt `member.read` ein, `member.delete` beide (`IMPLIED_PERMISSIONS`); `AccessContext` rechnet das je Ensemble aus |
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
- Anlegen und `change-ensembles` nehmen nur eigene `member.write`-Ensembles an (sonst `403`). Beim Ändern bleiben fremde Zuordnungen unverändert; wer ein eigenes Ensemble entfernt, beendet nur diese Zuordnung (Ende am Vortag des gewählten Datums).
- Die Dublettenprüfung sucht nur unter sichtbaren Mitgliedern, damit sie keine fremden Mitglieder verrät.

## Protokoll (V-25)

- Ein Endpunkt mit `@Audit('read' | 'change' | 'export' | 'mail', '<baustein>')` schreibt nach erfolgreicher Antwort Einträge in `audit_entries`. Das Mitglied kommt aus dem Pfadparameter `id` (oder `memberParam`).
- Lesen, Export und Versand: ein Eintrag pro Aufruf, ohne Zusammenfassung.
- Änderungen: Der Service meldet die geänderten Felder über `AuditRecorder.change(...)` oder `AuditRecorder.diff(vorher, nachher)`; jeder Eintrag trägt Feld, alten und neuen Wert. Meldet der Service nichts, entsteht ein Eintrag ohne Feld.
- Fehlgeschlagene Aufrufe (4xx, 5xx) erzeugen keinen Eintrag.

## Fassungen (V-46)

- Eine Fassung gilt ab `valid_from` (Kalendertag in `APP_TIMEZONE`) bis zum Tag vor der nächsten.
- **Geplant** (`valid_from` nach heute) ist änderbar und löschbar, **aktuell** und **abgelöst** sind schreibgeschützt. Neue Fassungen beginnen frühestens morgen; so wird keine Vergangenheit umgeschrieben.
- Eine neue Fassung ist eine Kopie der Fassung, die an ihrem ersten Tag sonst gälte.
- Berechnungen fragen `StatuteService.at(datum)`. Vor der ersten Fassung gilt die früheste; ohne jede Fassung die Voreinstellungen in `statute-defaults.ts` (Standardvorlage aus V-5, V-6, V-10).
- Schlüssel (`key`) von Modellen, Status und Austrittsgründen bleiben über Fassungen gleich; spätere Daten verweisen auf den Schlüssel, nicht auf den Namen. Der Status `exited` ist immer vorhanden.

## Einwilligungen (V-21)

- Maßgeblich ist je Mitglied und Einwilligungstyp das jüngste Ereignis (nach `decided_on`, dann `recorded_at`).
- Eine Wirkung ist erlaubt, wenn **jeder** nicht archivierte Typ mit dieser Wirkung erteilt ist. Fehlt eine Entscheidung, zählt sie wie „Nein“; gibt es keinen Typ mit der Wirkung, ist sie für niemanden erlaubt.
- Eine neue Textfassung hebt eine erteilte Einwilligung nicht auf (V-46).

## Mitglieder-Kern (Scheibe 2: V-1 bis V-8, V-56)

Endpunkte: [api.md › 14b](api.md#14b-members--mitglieder). Code: `apps/api/src/members/`, Schemas in `libs/shared/src/lib/members/`.

### Mitgliedsnummer (V-2)

- Format: Vorsatz plus Zahl mit fester Stellenzahl (`M-00120`), einstellbar unter „Einstellungen Mitglieder › Mitgliedsnummern“.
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
- Ein früheres Datum braucht eine Begründung (`deviationReason`); sie steht in der Historie und im Protokoll. Ohne Begründung antwortet die API `409 notice-period-violated`.
- Ensemble-Zuordnungen bleiben offen, damit Ausgetretene sichtbar bleiben (V-56). Die Liste blendet Ausgetretene standardmäßig aus.
- „Konto sperren“ setzt ein verknüpftes Konto in VM-Web auf gesperrt, nicht aber das Konto der letzten aktiven Administrator:in (`409 last-admin`). Deaktivieren beim Identity-Server folgt mit Scheibe 5.
- Eine Rückkehr ist ein neuer Status über `change-status`.

### Erziehungsberechtigte und Notfallkontakte (V-3, V-4)

- Minderjährig heißt jünger als 18 am heutigen Tag (`MINOR_AGE`). Minderjährige brauchen mindestens eine erziehungsberechtigte Person: beim Anlegen (`400`), beim Entfernen der letzten (`409 guardian-required`) und wenn ein geändertes Geburtsdatum die Person minderjährig macht und niemand verknüpft ist.
- Eine erziehungsberechtigte Person ist entweder ein Mitglied (nur sichtbare lassen sich verknüpfen) oder eine Person mit Name, Telefon und E-Mail.
- Wird ein Mitglied gelöscht, das erziehungsberechtigt ist, bleibt die Verknüpfung als Person mit seinen Kontaktdaten erhalten.
- Notfallkontakte sind freiwillig und für alle sichtbar, die das Mitglied lesen dürfen.

### Löschen

- Nur mit `member.delete` und Eingabe des vollen Namens. Alle Daten des Mitglieds verschwinden per `CASCADE`; der Protokolleintrag bleibt.

### Protokoll

- Lesend protokolliert: Kopf, Stammdaten, Ensembles, Status-Historie und die Austrittsvorschau, jeder Aufruf einzeln. Die Liste nicht.
- Ändernd: je Feld alt → neu. Ensembles als Feld `ensembles.<Name>`, Status als `status.status`/`status.validFrom`, Austritt als `exit.*`, Löschen als `member`. Beim Anlegen trägt jeder Eintrag schon die neue Mitglieds-ID.

### Eigene Felder (V-2) – bewusst verschoben

Eigene Felder für Mitglieder (mit Pflichtangabe Zweck) kommen als eigene Folgeaufgabe. Das Feldsystem der Stücke (N-2, `field_definitions`) kennt keine Entität und keinen Zweck; es braucht dafür eine Erweiterung, eine Verwaltung unter „Einstellungen Mitglieder“ und die Anzeige in den Datenschutzhinweisen (V-26, V-47). Das ist ein eigener Schnitt durch Schema, Einstellungen und beide Formulare und passt besser vor Scheibe 5 (Datenschutz).
