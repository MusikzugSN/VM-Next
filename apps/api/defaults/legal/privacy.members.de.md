---
document: privacy
module: members
version: 5
date: 2026-12-27
---
## Mitgliederverwaltung

Der Verein führt seine Mitgliederverwaltung in VM-Web. Dafür verarbeiten wir zu jedem Mitglied, auch ohne Konto in VM-Web:

- **Stammdaten**: Name, Geburtsdatum, Geschlecht, Mitgliedsnummer, Eintrittsdatum
- **Kontaktdaten**: Anschrift, E-Mail-Adresse und Telefonnummer, soweit angegeben
- **IBAN**, wenn Sie sie freiwillig in Ihrem Profil angeben: nur, um Ihre Erstattungen vorauszufüllen. Im Profil sehen nur Sie sie; Sie können sie dort jederzeit löschen
- **Vereinsleben**: Ensembles, Status (zum Beispiel aktiv oder passiv), Mitgliedschaft und Beitragsmodell, Ämter, Qualifikationen und Ehrungen
- **Ausbildungsnachweis**, wenn ein Beitragsmodell ihn voraussetzt: nur das Datum des Nachweises und wie lange er gilt, nicht das Dokument selbst
- **Erziehungsberechtigte** von Minderjährigen: Name, Telefonnummer, E-Mail-Adresse und Anschrift, soweit angegeben
- **Notfallkontakte**: Name, Telefonnummer und Beziehung zum Mitglied, soweit angegeben
- **Einwilligungen** mit Datum, Form und dem Text, dem zugestimmt wurde
- **Vermerk zum erweiterten Führungszeugnis** für Personen, die mit Kindern und Jugendlichen arbeiten: nur Datum der Einsichtnahme und ob es vorlag, nicht das Zeugnis selbst
{{#if members.customFieldsList}}

Außerdem erfasst der Verein diese weiteren Angaben, jeweils nur für den genannten Zweck:

{{members.customFieldsList}}
{{/if}}

Rechtsgrundlage ist Art. 6 Abs. 1 lit. b DSGVO (Mitgliedschaft nach der Satzung). Den Vermerk zum Führungszeugnis führen wir nach § 72a SGB VIII (Art. 6 Abs. 1 lit. c DSGVO). Für Fotos, Geburtstagslisten, die Weitergabe an Verbände und ein Konto in VM-Web fragen wir eine Einwilligung ein (Art. 6 Abs. 1 lit. a DSGVO). Sie können eine Einwilligung jederzeit für die Zukunft widerrufen. Für Mitglieder unter 16 Jahren entscheiden die Erziehungsberechtigten.

Die Daten von Erziehungsberechtigten und Notfallkontakten erhalten wir in der Regel vom Mitglied oder von einer anderen angehörigen Person, nicht von den Betroffenen selbst (Art. 14 DSGVO). Wir verwenden sie nur, um Erziehungsberechtigte in Angelegenheiten des Kindes zu erreichen und im Notfall jemanden zu verständigen. Rechtsgrundlage ist unser berechtigtes Interesse daran (Art. 6 Abs. 1 lit. f DSGVO).

Die Daten sehen nur Personen, die der Verein dafür berechtigt hat, und nur für die Ensembles, für die sie zuständig sind. Jeder Lesezugriff, jede Änderung und jeder Export wird protokolliert. Das Protokoll wird nach der vom Verein festgelegten Frist gelöscht.

Mit einem Konto in VM-Web sehen Sie Ihre Daten unter „Mein Profil“ → „Meine Mitgliedsdaten“. Dort können Sie Ihre Einwilligungen ändern, Änderungen Ihrer Kontaktdaten beantragen und eine Auskunft über alle gespeicherten Daten als PDF oder JSON herunterladen.

Nach dem Austritt bewahren wir die Daten auf, solange gesetzliche Aufbewahrungsfristen oder die vom Verein festgelegte Frist es verlangen. Danach werden sie auf Name, Ein- und Austrittsdatum reduziert, damit die Vereinsgeschichte nachvollziehbar bleibt.
{{#if members.onlineApplication}}

### Online-Aufnahmeantrag

Wer den Aufnahmeantrag auf unserer Website ausfüllt, übermittelt uns die Angaben aus dem Formular, bei Minderjährigen auch die Angaben einer erziehungsberechtigten Person. Wir verwenden sie, um über die Aufnahme zu entscheiden (Art. 6 Abs. 1 lit. b DSGVO). Zur Bestätigung schicken wir einen Link an die angegebene E-Mail-Adresse. Anträge, die nicht bestätigt werden, löschen wir nach {{members.applicationConfirmDays}} Tagen. Zum Schutz vor Missbrauch zählen wir die Anträge je IP-Adresse für höchstens eine Stunde (Art. 6 Abs. 1 lit. f DSGVO).
{{/if}}
{{#if members.mailing}}

### E-Mails des Vereins

Der Verein verschickt mit VM-Web E-Mails an Mitglieder und Erziehungsberechtigte. Rundmails erhalten nur Mitglieder, für die eine Einwilligung vorliegt (Art. 6 Abs. 1 lit. a DSGVO); jede Rundmail enthält einen Link zum Abbestellen. Notwendige Mitteilungen, zum Beispiel die Einladung zur Mitgliederversammlung, verschicken wir auch ohne Einwilligung (Art. 6 Abs. 1 lit. b DSGVO). Wer welche E-Mail erhalten hat, speichern wir 180 Tage. Im Protokoll der Mitgliederverwaltung bleibt der Versand bis zu dessen Löschfrist vermerkt.
{{/if}}
