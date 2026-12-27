# Buchhaltung

Stand: 2026-12-23 · Einnahmen-Überschuss-Rechnung für einen gemeinnützigen Verein. Vorlage sind die Mockups „VM-Next Buchhaltung“, Phase 1 (BU-1 bis BU-12) und Phase 2, die Auslagenerstattung (BU-13 bis BU-16).

Dieses Dokument beschreibt die Regeln (BU-1 bis BU-16). Endpunkte stehen in [api.md](api.md#14o-accounting--buchhaltung), Tabellen in [db-schema.md](db-schema.md#buchhaltung-migrationen-0027-bis-0029), Seiten in [frontend-plan.md](frontend-plan.md#buchhaltung).

## Anforderungen

| ID | Inhalt |
| --- | --- |
| BU-1 | **Konten & Kassen:** Bankkonto oder Barkasse, gehört einem Ensemble, hat Anfangsbestand mit Datum und ein eindeutiges Kürzel für Buchungsnummern. Anfangsbestand und Kürzel stehen fest, sobald es Buchungen gibt. Archivieren geht nur bei Stand 0,00 € und ohne Entwürfe. |
| BU-2 | **Rechte:** Man sieht nur Konten, Buchungen und Belege der Ensembles, in denen das Recht gilt. Wer abschließt oder prüft, sieht alle Konten. Ein fremdes Konto ist 404, nicht 403. |
| BU-3 | **Stammdaten:** Kategorien (Einnahme oder Ausgabe, steuerlicher Bereich als Vorschlag), Bereiche, Projekte; Kleinunternehmerregelung und Freigrenze des wirtschaftlichen Geschäftsbetriebs mit Warnschwelle. |
| BU-4 | **Buchungen:** Eine Buchung entsteht als Entwurf und lässt sich auf mehrere Teile mit eigener Kategorie, steuerlichem Bereich, Bereich, Projekt und Umsatzsteuer aufteilen. Das Datum liegt nach dem Anfangsbestand, nicht in der Zukunft und nicht in einem abgeschlossenen Monat. |
| BU-5 | **Nummern und Prüfkette:** Beim Festschreiben entsteht die Nummer `<Kürzel><Jahr>-0001`, lückenlos je Konto und Jahr. Jede festgeschriebene Buchung ist mit einer Prüfsumme an die vorige gebunden. |
| BU-6 | **Storno:** Festgeschriebenes wird nur durch eine Gegenbuchung korrigiert, jede Buchung höchstens einmal. |
| BU-7 | **Umbuchung** zwischen zwei eigenen Konten; sie zählt nicht als Einnahme oder Ausgabe. |
| BU-8 | **Belege:** PDF, JPEG, PNG und XRechnung (XML). Aus ZUGFeRD und XRechnung liest die API Betrag, Datum und Aussteller. Ein Eigenbeleg wird als PDF erzeugt. Belege werden 8 Jahre aufbewahrt; löschen lässt sich nur, was nirgends verknüpft ist. |
| BU-9 | **Festschreiben:** Danach sind Buchung und verknüpfte Belege unveränderlich; weitere Belege lassen sich noch verknüpfen. |
| BU-10 | **Abschluss:** Monate schließen der Reihe nach und bleiben zu. Entwürfe im Monat verhindern den Abschluss, fehlende Belege und negative Konten sind nur Hinweise. Nach dem Dezember folgt der Jahresabschluss. |
| BU-11 | **Berichte:** Kassenbericht nach vier steuerlichen Bereichen mit Vorjahr und Vermögen, Ergebnis je Bereich und je Projekt, PDF und XLSX; Journal als CSV für die Steuerberatung (nur Festgeschriebenes). |
| BU-12 | **Kassenprüfung** je Jahr: Bestände mit Nachweis vergleichen, Rückfragen zu Buchungen, Abschluss, ZIP mit Bericht, Journal und Belegen. |
| BU-13 | **Erstattung einreichen:** Jedes Mitglied reicht Auslagen bei einer Kasse des Vereins oder eines eigenen Ensembles ein, die ein aktives Konto hat. Eine Ausgabe ist ein Beleg mit Betrag oder eine Fahrt in Kilometern mal Kilometerpauschale. Ohne Verzicht gehört eine gültige IBAN dazu. |
| BU-14 | **Sichtbarkeit:** Die Person selbst und alle, die das Ensemble in der Buchhaltung sehen, sehen Erstattung und Belege. Die IBAN sehen nur die Person selbst und wer dort buchen darf. Offene und abgelehnte Erstattungen löscht die Person selbst, mit ihren Belegen. |
| BU-15 | **Entscheiden:** Wer im Ensemble buchen darf, nimmt an oder lehnt mit Grund ab, nie die eigene Erstattung. Annehmen erzeugt den Entwurf einer Buchung mit allen Belegen und einer Auslagenerstattung als PDF; Festschreiben heißt „Ausgezahlt“. |
| BU-16 | **Verzicht:** Die Person kann auf das Geld verzichten. Dann bucht die Kasse die Ausgaben und eine gleich hohe Spende mit Betrag 0,00 €; Festschreiben heißt „Gespendet“. |
| BU-21 | **Ausgabe ohne Beleg:** Für Trinkgeld, Parkautomat oder eine verlorene Quittung gibt es eine Ausgabe mit Betrag und Pflicht-Begründung. Die Kasse sieht „Ohne Beleg“ und die Begründung vor dem Annehmen; die Auslagenerstattung als PDF ist der Eigenbeleg dafür. |
| BU-17 | **Datenschutz:** Die IBAN einer ausgezahlten Erstattung wird nach einer einstellbaren Frist gelöscht (1 bis 365 Tage, Vorgabe 90). Die erzeugte Datenschutzerklärung (S-7) beschreibt die Buchhaltung, sobald es ein Konto gibt. Die Datenauskunft (V-24) enthält die eigenen Erstattungen. |
| BU-19 | **E-Mails zu Erstattungen:** Bei einer neuen Erstattung bekommen alle nicht gesperrten Personen eine E-Mail, die im Ensemble buchen dürfen, außer der einreichenden Person. Diese bekommt eine E-Mail bei Annahme, Ablehnung (mit Grund) und beim Festschreiben als „Ausgezahlt“ oder „Gespendet“. Der ganze Verein kann die E-Mails in den Einstellungen abschalten (Vorgabe an). |
| BU-20 | **IBAN im Profil:** Wer mit einem Mitglied verknüpft ist, hinterlegt freiwillig eine IBAN unter „Mein Profil“ › „Meine Mitgliedsdaten“. Sie füllt neue Erstattungen vor; ohne sie gilt die IBAN der letzten Erstattung. Nur die Person selbst sieht sie. |

## Beträge

- Geld ist überall eine ganze Zahl in Cent mit Vorzeichen: Einnahmen positiv, Ausgaben negativ. Kein Gleitkomma, auch nicht im Frontend.
- Eine Umbuchung steht negativ auf dem Ausgangskonto; das Gegenkonto bekommt den Betrag mit umgekehrtem Vorzeichen.
- Die Teile einer Buchung ergeben zusammen ihren Betrag. Ein Teil darf das andere Vorzeichen haben.
- Umsatzsteuer ist im Betrag enthalten. Mit Kleinunternehmerregelung oder in einem nicht steuerbaren Bereich setzt die API sie auf 0.
- Kontostände und Berichte enthalten Entwürfe; ein Bericht heißt deshalb „Vorläufig“, bis das Jahr abgeschlossen ist.

## Auslagenerstattung

| Stand | Bedeutung | Wie es weitergeht |
| --- | --- | --- |
| Eingereicht (`submitted`) | wartet auf die Kasse | annehmen, ablehnen, zurückziehen |
| Angenommen (`approved`) | der Entwurf der Buchung besteht | auszahlen und festschreiben, Entscheidung zurückziehen |
| Ausgezahlt / Gespendet | die Buchung ist festgeschrieben | ein Storno macht die Erstattung wieder zu „Eingereicht“ |
| Abgelehnt (`rejected`) | Grund ist angegeben, IBAN gelöscht | die Person kann sie löschen |

- „Ausgezahlt“ und „Gespendet“ stehen nicht in der Datenbank, sondern ergeben sich aus dem Stand der Buchung.
- Gehört ein Projekt zu einem Ensemble, bestimmt es die Kasse. Beendete Projekte stehen nicht zur Auswahl.
- Die Kilometerpauschale steht in den Einstellungen (Vorgabe 0,30 €); jede Fahrt behält den Satz vom Tag des Einreichens. Bei 0 € gibt es keine Fahrtkosten.
- Betrag und Belege einer Erstattung lassen sich in der Buchung nicht ändern, und der Entwurf lässt sich nicht einzeln löschen (`entry-of-claim`, `receipt-of-claim`). „Entscheidung zurückziehen“ löscht Entwurf und PDF.
- Für Ausgaben ohne Beleg entsteht kein eigenes Dokument: Die Auslagenerstattung nennt Datum, Zweck, Betrag, Begründung und beide Personen, hängt an der Buchung und wird mit ihr festgeschrieben.
- Die IBAN ist mit der aus dem eigenen Mitgliedsprofil vorbelegt, sonst mit der aus der letzten Erstattung. Ändert die Person sie im Formular, bleibt das Profil unverändert ([members.md](members.md#iban-im-profil-bu-20)).

## Datenschutz

- Der Wartungsjob (`claimIbansCleared`) löscht die IBAN, wenn seit dem Tag des Festschreibens mehr als `claim_iban_days` Tage vergangen sind. Die Frist steht in den Einstellungen der Buchhaltung und in der Datenschutzerklärung; eine neue Frist gilt auch für frühere Auszahlungen. Offene und angenommene Erstattungen behalten ihre IBAN, bei einer Ablehnung wird sie sofort gelöscht.
- Macht ein Storno die Erstattung danach wieder zu „Eingereicht“, fehlt die IBAN. Kasse und einreichende Person sehen dann einen Hinweis (`ibanMissing`); annehmen und auszahlen geht trotzdem.
- Das Modul `accounting` der Datenschutzerklärung ist aktiv, sobald es ein Konto gibt, auch ein archiviertes. Bestehende Installationen sehen den Abschnitt erst nach „Neue Vorlage übernehmen“ (Version 5).
- Buchungen, Belege und Erstattungen bleiben mit dem Namen erhalten, wenn ein Konto gelöscht oder ein Mitglied im Archiv reduziert wird: Die Aufbewahrungspflicht geht dem Löschen vor.

## E-Mails

- Eine E-Mail enthält Zweck, Betrag, Kasse, Namen und einen Link, bei einer Ablehnung den Grund, nie die IBAN. Steht eine IBAN im Zweck oder im Grund, ersetzt die API sie durch „[IBAN entfernt]“. Eingaben von Personen stehen nur im Text, jeweils in einer Zeile, nie im Betreff.
- Versandt wird nach der Transaktion im Hintergrund, eine E-Mail nach der anderen (`claim-mails.service.ts`). Die Antwort wartet nicht darauf, und ein Fehler steht nur im Log, ohne Namen und mit maskierter Adresse. Einen zweiten Versuch gibt es nicht; ein Neustart verwirft, was noch wartet. Der Stand in VM-Web gilt.
- Vor dem Versand liest die API den Stand noch einmal. Hat er sich inzwischen geändert, entfällt die E-Mail.
- „Entscheidung zurückziehen“ und Storno lösen keine E-Mail aus: Beides korrigiert die Kasse selbst, und die nächste Entscheidung meldet sich wieder. Wer die eigene Erstattung festschreibt, bekommt ebenfalls keine.
- Mit „darf buchen“ sind auch vererbte Rechte und Admins gemeint. Ohne eingerichteten E-Mail-Versand oder ohne Adresse im Konto geht nichts hinaus.

## Gleichzeitige Zugriffe

Festschreiben, Stornieren und Abschließen sperren die Zeile in `accounting_settings` (`FOR UPDATE`, `accounting-lock.ts`). Dadurch bekommen zwei Buchungen nie dieselbe Nummer, die Prüfkette hat keine Verzweigung, und in einen Monat wird nicht gebucht, während er schließt.

Die Kette erkennt Änderungen an der Datenbank vorbei an der App. Sie verhindert sie nicht: Wer die Datenbank schreiben darf, kann auch die ganze Kette neu berechnen.

## Rollen

Neue Installationen bekommen die Standardrollen „Kassierer:in“ (`accounting.book`, `accounting.close`, `accounting.settings`) und „Kassenprüfer:in“ (`accounting.audit`). Bestehende Installationen legen sie über „Standardrollen zurücksetzen“ oder von Hand an. Die Standard-Kategorien kommen beim nächsten Start auch in bestehende Installationen.

Hat eine Person das Recht zur Kassenprüfung und zum Buchen, warnt die Kassenprüfung. Verhindert wird es nicht, weil kleine Vereine manchmal keine Wahl haben.

## Grenzen

- Beträge aus Fotos und gewöhnlichen PDF werden nicht erkannt.
- Der Kontakt ist freier Text mit Vorschlägen aus früheren Buchungen, kein eigener Datensatz.
- VM-Web erzeugt keine Zuwendungsbestätigung; die Kasse stellt sie außerhalb aus.
- E-Mails zu Erstattungen lassen sich nur für den ganzen Verein abschalten, nicht je Person.
- Buchungen, verknüpfte Belege und ihre Erstattungen lassen sich auch nach Ablauf der Aufbewahrungsfrist nicht in VM-Web löschen.
- Eine abgelehnte Erstattung löscht nur die Person selbst. Ist ihr Konto gelöscht, bleibt die Erstattung mit Name und Belegen stehen.
- Die Datenauskunft enthält keine Buchungen, in denen eine Person als Kontakt steht, weil der Kontakt freier Text ist.
- Die Freigrenze ist ein Einstellwert. VM-Web prüft nicht, ob er dem geltenden Recht entspricht.
