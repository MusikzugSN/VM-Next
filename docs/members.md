# Mitgliederverwaltung – Grundlagen

Stand: 2026-11-30 · Scheibe 1 des Implementierungsplans (Anforderungen V-1 bis V-57 im Anforderungsdokument „VM-Web Mitgliederverwaltung“).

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
- Ausgetretene behalten ihre letzte Zuordnung, indem der Austritt (Scheibe 2) sie nicht beendet.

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
