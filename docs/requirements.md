# VM-Web Neustart – Anforderungsdokument

2026-11-14 · @Vaxance

## Zusammenfassung & Ziele

VM-Web wird als Neustart gebaut: ein Verein pro Installation, Anmeldung nur über einen eigenen Identity-Server, und Musiker:innen sehen ohne Zusatzrechte automatisch die Noten ihrer Stimmen. Eine Datenmigration aus der alten Version ist nicht vorgesehen.

- **Musiker:innen** kommen in zwei Klicks an die Noten ihrer Stimmen – als Mappe, Event-Setlist oder Einzelstück, als ZIP oder einzeln.
- **Notenwart:innen** pflegen Stücke, Stimmen und Freigaben, ohne das Datenmodell kennen zu müssen.
- **Rechte** bleiben feingranular, gelten pro Ensemble und kommen mit mitgelieferten Standardrollen (`defaults/roles.default.json`).
- **Drucken**: kleine Aufträge über den Druckdialog des Browsers, große Aufträge wie ganze Mappen über einen neuen Druckservice, den jede:r lokal auf dem eigenen Linux-Rechner installiert.
- **Oberfläche**: Zard UI, responsiv für Desktop, Tablet und Mobil, zunächst Lightmode. Gestaltung nach der [VM-Web Design Guideline](https://claude.ai/artifact/LDi95rWoEnHsFZeFaobAWS).

Anforderungen tragen IDs (z. B. R-2), damit sie in Issues und Pull Requests referenziert werden können. „Muss“ gilt für die erste Version, „Soll“ ist erwünscht, „Später“ ist bewusst verschoben.

## Ausgangslage: Schwachstellen der aktuellen Version

Die größten Reibungspunkte stecken im Rechtemodell, in der Anmeldung und in der Trennung von Stimmen und Instrumenten. Grundlage ist der Stand von `MusikzugSN/VM-Web` (Branch main).

| # | Problem heute | Fundstelle im Code | Folge für den Neustart |
| --- | --- | --- | --- |
| 1 | „Mein Bereich“ zeigt Mappen, Events und Tags nur mit Verwaltungsrechten | `me/app-me-layout.component.ts` prüft `OpenMusicFolder`, `OpenEvent`, `OpenTags` | Mitgliedschaft reicht (R-2) |
| 2 | Musiker:innen haben keine hinterlegte Stimme, der Filter liegt nur im Browser-Cookie | `unverified-voice-filter`-Cookie, `User` ohne Stimmen | Stimmen im Profil (M-1) |
| 3 | Stimmen und Instrumente sind zwei Tabellen, der Name wird zusammengesetzt | `Stimmen-Instrumente`, `instrumentName + name` | Eine Liste, Instrument automatisch (N-7) |
| 4 | Passwort und OAuth laufen parallel, mit zwei widersprüchlichen Schaltern | `loginSettigs`: „Passwort Login für OAuth Benutzer erlauben“ / „Passwort Login deaktivieren“ | Nur OIDC (A-1) |
| 5 | Die OAuth-Kennung wird im Benutzerdialog von Hand eingetragen | `app-user-data-dialog`: Felder Anbieter, OAuth Kennung, Passwort | Zuordnung nur über Login (A-4) |
| 6 | 52 Einzelrechte, „Öffnen“ und „Auflisten“ getrennt ohne erkennbaren Unterschied | `PermissionType`, 11 Bereiche × bis zu 5 Aktionen | 4 Aktionen + Standardrollen (R-3, R-5) |
| 7 | Begriffe uneinheitlich: Rollen-Dialog fragt nach „Gruppenname“, „Vereinsgruppe“ ist unklar | `app-role-data-dialog`, Ordner `goups`, `loginSettigs` | Glossar: Ensemble, Rolle (R-1) |
| 8 | Benutzer haben nur einen Benutzernamen, keinen Anzeigenamen und keine E-Mail | `User`-Interface | Name/E-Mail aus dem IdP (A-4) |
| 9 | Druckeinstellungen existieren, sind aber ausgeblendet | `isPrintConfAllowed = signal(false)` | Neues Druckkonzept (D-1 bis D-7) |
| 10 | PDF-Zuschneiden ist eine eigene Seite, Prüfen ist Liste plus Einzelansicht | `crop-pdf`, `unverified`, `verify-sheet` | Eine Prüfansicht mit Zuschneiden (N-12) |
| 11 | Erstinstallation läuft über einen Pseudo-Benutzer „Install“ mit Adminrechten | `auth.service.ts` | Automatischer Erststart (S-5) |

## Rollen, Ensembles & Rechte

Rechte bleiben feingranular und gelten pro Ensemble, aber Mitglied-Sein reicht für „Mein Bereich“, und mitgelieferte Standardrollen machen das Modell ohne Einarbeitung nutzbar.

**Begriffe**: *Ensemble* ersetzt „Vereinsgruppe“ (z. B. Hauptorchester, Jugendorchester). *Rolle* ist ein benanntes Bündel von Rechten. *Mitglied* ist eine Person in einem Ensemble mit genau einer Rolle dort.

1. **R-1 (Muss)** Eine Person kann Mitglied in mehreren Ensembles sein, mit je eigener Rolle.
2. **R-2 (Muss)** Mitgliedschaft gibt ohne weiteres Recht Lesezugriff auf „Mein Bereich“: alle für Mein Bereich freigegebenen Mappen und Events des Ensembles, die Vereins-Tags und alle darin enthaltenen Stücke in den eigenen Stimmen. Dafür ist kein Recht auf „Stücke“ nötig.
3. **R-3 (Muss)** Pro Bereich gibt es vier Aktionen: Sehen, Anlegen, Bearbeiten, Löschen. „Öffnen“ und „Auflisten“ werden zu „Sehen“ zusammengelegt. Dazu kommen Einzelrechte ohne CRUD-Schema, z. B. „Noten freigeben“ und „Mitglieder sehen“.
4. **R-4 (Muss)** Fachrechte (Stücke, Mappen, Events, Tags, Prüfung, Mitglieder sehen) gelten pro Ensemble. Systemrechte (Benutzer, Rollen, Ensembles, Konfiguration) gelten vereinsweit. Elemente ohne Ensemble (Stücke, Stimmen, Vereins-Tags) sehen und bearbeiten alle, die das passende Recht in mindestens einem Ensemble haben; Mappen und Events nur in den Ensembles, in denen das Recht besteht.
5. **R-5 (Muss)** Die Datei `defaults/roles.default.json` wird mit ausgeliefert und beim ersten Start importiert. Admins können die Rollen danach ändern und jederzeit auf den Standard zurücksetzen.
6. **R-6 (Muss)** Ein Admin-Kennzeichen bleibt als Notfallzugang mit allen Rechten erhalten.
7. **R-7 (Muss)** Die Rechte-Matrix zeigt Bereiche als Zeilen und Aktionen als Spalten mit Checkboxen, statt einer langen Liste.

Vorschlag für die Standardrollen:

| Rolle | Gilt für | Darf |
| --- | --- | --- |
| Musiker:in | Ensemble | Mein Bereich (implizit), fehlende Stimmen hochladen (mit Prüfung), persönliche Tags |
| Notenwart:in | Ensemble | Stücke, Stimmen, Mappen, Events, Vereins-Tags verwalten; Noten freigeben; Druck & Besetzung pflegen |
| Vorstand | Ensemble | Mitglieder des eigenen Ensembles sehen (keine vereinsweite Benutzerverwaltung), Events verwalten |
| Vereinsverwaltung | Verein | Alles, inklusive Benutzer, Rollen, Ensembles und Konfiguration. Unabhängig davon gibt es das Kennzeichen „Systemadmin“ (R-6). |

Skizze der Datei:

```json
{
  "version": 1,
  "roles": [
    { "key": "musician", "name": "Musiker:in", "scope": "ensemble", "default": true,
      "permissions": ["sheet.upload", "tag.personal"] },
    { "key": "librarian", "name": "Notenwart:in", "scope": "ensemble",
      "permissions": ["score.*", "voice.*", "folder.*", "event.*", "tag.*", "sheet.approve"] }
  ]
}
```

## Anmeldung über eigenen Identity-Server

VM-Web meldet nur noch über OpenID Connect bei einem vereinseigenen Identity-Server an (z. B. Keycloak, Authentik oder Pocket ID) und speichert keine Passwörter mehr. Für alle drei werden Beispielkonfigurationen mitgeliefert.

1. **A-1 (Muss)** Genau ein OIDC-Anbieter ist konfiguriert (Issuer-URL, Client-ID), Ablauf Authorization Code mit PKCE.
2. **A-2 (Muss)** Die Anmeldeseite zeigt Vereinslogo, Banner und einen Button „Mit Vereinskonto anmelden“. Optional leitet sie direkt zum Identity-Server weiter.
3. **A-3 (Muss)** Bei der ersten Anmeldung wird das Konto automatisch angelegt, mit der Standardrolle aus R-5 im konfigurierten Standard-Ensemble. Nach der Anmeldung landet man standardmäßig in Mein Bereich; eine eigene Seite dazwischen gibt es nicht.
4. **A-4 (Muss)** Name, E-Mail und Profilbild kommen aus den Claims (`name`, `email`, `picture`) und werden bei jedem Login aktualisiert. Die Zuordnung läuft über den `sub`-Claim und wird nie von Hand eingetragen.
5. **A-5 (Muss)** Admins können ein Konto in VM-Web sperren, unabhängig vom Identity-Server.
6. **A-6 (Soll)** Abmelden beendet auch die Sitzung beim Identity-Server (RP-initiated Logout).
7. **A-7 (Später)** Ensembles und Rollen aus Gruppen-Claims des Identity-Servers übernehmen.

Entfällt komplett: Passwort-Login, Passwortfelder, Anbieter-Auswahl, Feld „OAuth Kennung“ und die beiden Passwort-Schalter in den Logineinstellungen.

## Mein Bereich

Mitglieder sehen ohne weitere Rechte die freigegebenen Mappen, Events und Tags ihrer Ensembles, automatisch gefiltert auf die Stimmen in ihrem Profil.

1. **M-1 (Muss)** Im Profil stehen eine oder mehrere Stimmen (z. B. „Trompete 1 in B“ und „Flügelhorn“). Ist noch keine gesetzt, fragt VM-Web beim ersten Besuch danach.
2. **M-2 (Muss)** Alle Listen zeigen nur die Notenblätter der eigenen Stimmen. Die Stimme steht sichtbar in der Kopfzeile und lässt sich dort jederzeit auf eine andere Stimme umschalten, z. B. als Aushilfe; das Profil bleibt dabei unverändert.
3. **M-3 (Muss)** Hinterlegte Ersatzstimmen werden immer zusätzlich zur eigenen Stimme angezeigt, nachrangig und markiert (z. B. „Ersatz: Horn in Es“). Fehlen eigene Stimme und Ersatzstimmen, steht dort „Stimme fehlt“ mit der Möglichkeit zum Hochladen.
4. **M-4 (Muss)** Mappen: Stücke mit Nummer, Titel, Komponist und Seitenzahl, sortiert nach Nummer, mit Suche über Titel und Komponist.
5. **M-5 (Muss)** Events als Setlist: Datum, Name und die Stücke in Spielreihenfolge. Kommende Events stehen oben, vergangene wandern ins Archiv.
6. **M-6 (Muss)** Download: ein Stück als PDF; eine ganze Mappe, ein Event oder eine Auswahl als ZIP mit einem PDF pro Stück, benannt nach „Nr – Titel – Stimme.pdf“.
7. **M-7 (Muss)** Drucken aus jeder Liste, Ablauf siehe Drucken.
8. **M-8 (Muss)** Vereins-Tags dienen als Filter; persönliche Tags vergibt jede:r für sich, sie sind nur für die Person selbst sichtbar.
9. **M-9 (Muss)** „Fehlende Stimme hochladen“ direkt am Stück; der Upload geht in die Prüfung (N-10).
10. **M-10 (Später)** Benachrichtigung bei neuen oder geänderten Noten, Offline-Nutzung als installierbare Web-App.

## Notenverwaltung

Notenwart:innen pflegen Stücke mit frei definierbaren Feldern, eine einzige Stimmenliste statt zwei Tabellen und eine Prüfwarteschlange für alle Uploads.

### Stücke und eigene Felder

1. **N-1 (Muss)** Feste Felder: Titel (Pflicht), Komponist, Arrangeur, Verlag, Verlagsnummer, Dauer.
2. **N-2 (Muss)** Eigene Felder: Admins und Notenwart:innen legen Felder in der Konfiguration oder direkt beim Anlegen eines Stücks an mit Name, Typ (Text, Zahl, Datum, Auswahl, Mehrfachauswahl, Link, Ja/Nein), Pflicht ja/nein und Reihenfolge. Beispiele: Schwierigkeitsgrad, Archivnummer, Hörprobe.
3. **N-3 (Muss)** Eigene Felder verhalten sich wie feste: im Formular, als ein- und ausblendbare Tabellenspalte, filter-, sortier- und durchsuchbar, im Export.
4. **N-4 (Muss)** Jedes Stück zeigt seine Vollständigkeit: vorhandene Stimmen gegenüber der Besetzung des Ensembles (z. B. 18/24), mit Liste der fehlenden.
5. **N-5 (Muss)** Ein Stück kann in mehreren Mappen stehen, mit eigener Nummer je Mappe; in Mappen-Ansichten steht diese Nummer hervorgehoben vor dem Titel.
6. **N-19 (Muss)** CSV-Import von Stücken (Altdaten): Notenwart:innen laden eine CSV-Datei hoch (UTF-8 oder Windows-1252, Trennzeichen `,` oder `;` automatisch erkannt, erste Zeile = Spaltennamen) und ordnen jeder Spalte ein Ziel zu: ein festes Feld, ein eigenes Feld, ein neu angelegtes eigenes Feld (Auswahloptionen entstehen aus den Werten der Datei), „Mappe“ oder „Nummer in der Mappe“ – oder „nicht importieren“.
   - Die Mappe kommt aus einer Spalte oder ist ein fester Name; fehlende Mappen werden im gewählten Ensemble angelegt.
   - Werte werden beim Import umgewandelt: Leerzeichen am Rand fallen weg, Ja/Nein (`true`, `ja`, `x`, `1` …), Zahlen mit Komma, Datum `TT.MM.JJJJ`, Dauer `m:ss`, Mehrfachauswahl durch Komma getrennt.
   - Eine Vorschau zeigt je Zeile, ob das Stück neu ist oder schon existiert (gleicher Titel, bei gesetztem Komponisten auch gleicher Komponist). Standard bei Treffer: verknüpfen – Mappen-Eintrag ergänzen und nur leere Felder füllen; je Zeile umstellbar auf überschreiben, neu anlegen oder überspringen. Gleiche Stücke innerhalb einer Datei werden zusammengeführt.
   - Recht: Stücke anlegen und bearbeiten; für Mappen zusätzlich das Mappen-Recht im Ensemble. Die Zuordnung wird im Browser pro Spaltenname gemerkt.

### Stimmen und Instrumente

1. **N-6 (Muss)** Das Datenmodell bleibt Instrument plus Stimme, die Oberfläche zeigt aber eine Liste („Trompete 1 in B“), gruppiert nach Instrument.
2. **N-7 (Muss)** Beim Anlegen einer Stimme wird das Instrument mit Autovervollständigung eingetippt; gibt es es noch nicht, wird es automatisch angelegt.
3. **N-8 (Muss)** Eine Besetzungs-Vorlage (Standard-Blasorchester) wird mitgeliefert und wird beim ersten Start importiert und lässt sich später mit einem Klick erneut übernehmen.
4. **N-9 (Muss)** Jede Stimme hat eine geordnete Liste von Ersatzstimmen (z. B. Horn in F → Horn in Es). Sie wird in Mein Bereich (M-3) und bei der Vollständigkeit (N-4) genutzt.

### Upload und Prüfung

1. **N-10 (Muss)** Alle Mitglieder dürfen hochladen. Uploads von Personen mit dem Recht „Noten freigeben“ sind sofort sichtbar, alle anderen landen unter „Ungeprüft“. Wer sofort freigibt, wählt im Upload-Dialog, wie Scans gespeichert werden: Original, Graustufen oder Schwarzweiß (Vorgabe aus der Konfiguration, S-4). Eingescannte Seiten werden dann im Browser mit 300 dpi neu gespeichert, Seiten aus Notensatzprogrammen bleiben unverändert; ist das Ergebnis nicht kleiner, bleibt das Original.
2. **N-11 (Muss)** Hochladen ist ein Dialog, erreichbar aus Notenverwaltung, Stück und Mein Bereich. Er erlaubt Mehrfach-Upload: mehrere PDFs auf einmal, Stück und Stimme werden aus dem Dateinamen vorgeschlagen und vor dem Absenden bestätigt. Über der Liste lassen sich Stück und Stimme für alle Dateien festlegen; das ersetzt Vorschläge, aber keine von Hand gewählten Werte. Innerhalb eines Uploads ist jede Stimme je Stück nur einmal wählbar; Stimmen mit vorhandenem Blatt bleiben wählbar, damit sich Noten ersetzen lassen.
3. **N-12 (Muss)** Prüfansicht auf einem Bildschirm: Warteschlange, PDF-Vorschau mit Blättern, Drehen und Zuschneiden, Zuordnung von Stück und Stimme, „Annehmen & weiter“ und „Ablehnen“ mit Begründung. Die eigene Seite zum Zuschneiden entfällt. Dieselbe Auswahl wie beim Upload (N-10) mit Vorher/Nachher-Vorschau je Seite; beim Annehmen wird die Datei umgewandelt und ersetzt.
4. **N-13 (Soll)** Tastenkürzel in der Prüfansicht: A annehmen, R ablehnen, Pfeiltasten blättern.
5. **N-14 (Muss)** Die hochladende Person sieht den Status ihrer Uploads, inklusive Ablehnungsgrund, in VM-Web. Eine Benachrichtigung per E-Mail kommt später.
6. **N-18 (Muss)** Sammel-PDF aufteilen: Im Upload-Dialog lässt sich jede PDF mit „Aufteilen …“ in einem Viewer öffnen. Man scrollt durch die Seiten und legt an einer Seite fest „ab hier: Stück X, Stimme Y“; die Werte gelten bis zur nächsten Änderung. Gewechselt wird nur an Seitengrenzen, Seiten (z. B. Deckblatt) können übersprungen werden. Fehlt ein Stück, wird es mit dem Recht „Stücke anlegen“ direkt im Viewer angelegt, sonst bleibt es leer und die Prüfung ordnet zu. Die Abschnitte ersetzen die PDF in der Upload-Liste und werden wie normale Uploads behandelt (N-10).

### Mappen, Events und Tags

1. **N-15 (Muss)** Mappen und Events gehören zu einem Ensemble und haben einen Schalter „in Mein Bereich anzeigen“.
2. **N-16 (Muss)** Events haben Datum und eine Setlist, deren Reihenfolge per Drag & Drop festgelegt wird.
3. **N-17 (Muss)** Vereins-Tags werden von Notenwart:innen gepflegt; persönliche Tags sind davon getrennt (M-8).

## Drucken & lokaler Druckservice

VM-Web erzeugt immer ein druckfertiges PDF; kleine Aufträge gehen an den Druckdialog des Browsers, große wie ganze Mappen an einen Druckservice, den jede:r lokal auf dem eigenen Linux-Rechner installiert. Es gibt keine Druckaufträge an entfernte Drucker über den Server.

[eingebetteter Inhalt]

1. **D-1 (Muss)** Jeder Druck basiert auf PDFs, die VM-Web passend aufbereitet: je Stück ein PDF mit Papierformat und Rändern; jedes Stück wird als eigener Auftrag gedruckt und beginnt dadurch auf einem neuen Blatt.
2. **D-2 (Muss)** Aufträge bis zu einer festen Seitengrenze von 5 Seiten öffnen ohne laufenden Druckservice den Druckdialog des Browsers, bei mehreren Stücken nacheinander je Stück („Stück 2 von 5 drucken“).
3. **D-3 (Muss)** Läuft auf dem Rechner ein Druckservice, schickt der Browser jeden Auftrag direkt an ihn, außer die Person wählt beim Drucken ausdrücklich „Im Browser drucken“. Läuft keiner und liegt der Auftrag über der Seitengrenze (Mappen, Events, mehrere Stimmen), zeigt VM-Web eine Warnung mit Installationsanleitung und bietet den Druckdialog des Browsers an.
4. **D-4 (Muss)** Der Druckservice ist eine eigene, neu zu bauende Komponente in TypeScript/Node, die auf dem Rechner der Person läuft und nur auf localhost lauscht. Er nimmt nur Aufträge von der VM-Web-Adresse an, die in seiner eigenen Konfiguration bzw. in `VMWEB_PRINT_ORIGIN` steht (Origin-Prüfung) und druckt auf einen lokal gewählten Drucker. Im MVP nur Linux über CUPS; die Druckausgabe liegt hinter einer Schnittstelle, damit Windows später als zweite Umsetzung dazukommt.
5. **D-5 (Muss)** Der Druckdialog zeigt den Status jedes Auftrags: wartend, druckt, fertig, Fehler. Der Druckservice führt einen lokalen Verlauf, den die Seite „Druckverlauf“ anzeigt.
6. **D-6 (Soll)** Wie ein Stück aufs Blatt kommt, legt jedes Ensemble als Druckregeln nach Seitenzahl fest („1 Seite → einseitig“, „2 Seiten → ein Blatt beidseitig“, „ab 4 Seiten → beidseitig“), je Regel mit Papier A4 oder A3. Die Wendekante wählt VM-Web selbst: Hochformat an der langen, Querformat an der kurzen Kante. Der Druckservice setzt Druckart und Papier je Stück als Druckeroption; der Druckdialog zeigt die Regeln nur an. Abfragen darf er nur, ob als Marschbuch gedruckt wird (D-8); dafür gelten die Regeln nicht. Pflegen dürfen die Regeln alle mit „Ensembles bearbeiten“ und Notenwart:innen mit dem Einzelrecht „Druck und Besetzung pflegen“ (`ensemble.print-setup`) in ihrem Ensemble, unter Noten › „Druck & Besetzung“; der Druckdialog verlinkt dorthin, wenn die Person das darf.
7. **D-7 (Muss)** Alle Mitglieder dürfen den Druckservice nutzen; ein eigenes Recht dafür gibt es nicht.
8. **D-8 (Soll)** Im Druckdialog lässt sich „Als Marschbuch drucken“ wählen: Jede Notenseite wird ganz auf eine eigene Karte im Marschbuchformat (175 × 125 mm, quer) eingepasst, zwei Karten liegen übereinander auf einem A4-Blatt (hoch) mit Schnittmarken. Das Marschbuch wird immer nur einseitig gedruckt, unabhängig von den Druckregeln (D-6): In welcher Reihenfolge die Karten im Marschbuch stecken, legt jede Person selbst fest, eine Rückseite würde zwei Seiten fest aneinanderbinden. Die Karten werden nach „Cut & Stack“ verteilt: Blatt k trägt oben Karte k und unten Karte N+k, sodass nach einem Schnitt der untere Stapel unter den oberen gelegt wird und die Reihenfolge der Mappe stimmt. Ein Auftrag wird dafür in Stapel zu höchstens 10 Blättern geteilt; jeder Stapel ist ein eigenes PDF und ein eigener CUPS-Auftrag. Die Seitengrenze für den Browser-Druck (D-2) zählt die Ausgabeseiten.
9. **D-9 (Soll)** Im Druckdialog lässt sich statt einzelner Stimmen „Kompletter Satz“ wählen – für Stück, Auswahl, Mappe und Event, sichtbar für alle mit „Stücke“, „Mappen“ oder „Events: Sehen“. Gedruckt werden alle Stimmen der Besetzung des Ensembles (S-2) in deren Reihenfolge, je Stimme so viele Exemplare wie in der Besetzung hinterlegt (1–20); fehlt ein Blatt, springt die Ersatzstimme ein (M-3). Bei Mappe und Event gilt deren Ensemble, beim Stück und bei einer Auswahl ist das Ensemble im Dialog wählbar, vorbelegt mit dem Standard-Ensemble. Die Exemplare lassen sich im Dialog nur für diesen Druck ändern (0 lässt eine Stimme aus). Der Druckservice druckt die Exemplare über die Druckeroption, im Browser stellt die Person sie im Druckdialog ein. Besetzung und Exemplare pflegen alle mit „Ensembles bearbeiten“ oder „Druck und Besetzung pflegen“ (D-6).

## Systemverwaltung & Konfiguration

Die Systemverwaltung schrumpft auf Benutzer, Ensembles, Rollen und eine Konfigurationsseite, weil Passwörter und Anbieter-Verwaltung wegfallen.

1. **S-1 (Muss)** Benutzer: Liste mit Name, E-Mail, Ensembles und Rollen, Stimmen, Status und letzter Anmeldung. Aktionen: Rolle je Ensemble zuweisen, Stimmen vorbelegen, sperren.
2. **S-2 (Muss)** Ensembles: anlegen, umbenennen, archivieren; je Ensemble eine Besetzung (Stimmenliste mit Exemplaren je Stimme, D-9) für die Vollständigkeit (N-4) und Druckregeln nach Seitenzahl mit Papierformat (D-6).
3. **S-3 (Muss)** Rollen: Rechte-Matrix (R-7), Standardrollen aus R-5 mit „Auf Standard zurücksetzen“.
4. **S-4 (Muss)** Konfiguration: Vereinsname, Logo, Anmelde-Banner, Impressum und Datenschutzerklärung (je als Link oder aus Vereinsdaten erzeugt, siehe S-7), Standard-Ensemble und Standardrolle für neue Konten, Vorgabe für Scans beim Hochladen und Prüfen (Original, Graustufen, Schwarzweiß; N-10). Seitengrenze und Druckweg sind fest (D-2, D-3), die Origin-Prüfung konfiguriert der Druckservice selbst (D-4). OIDC-Zugangsdaten kommen aus Umgebungsvariablen.
5. **S-5 (Muss)** Kein Setup-Assistent und kein Pseudo-Benutzer „Install“: Beim ersten Start werden Standardrollen und Besetzungs-Vorlage automatisch importiert, die erste angemeldete Person wird Admin und pflegt die Vereinsdaten danach in der Konfiguration.
6. **S-6 (Soll)** Änderungsprotokoll für Rechte, Freigaben und Löschungen (wer, was, wann).
7. **S-7 (Muss)** Impressum und Datenschutzerklärung aus Vereinsdaten erzeugen.
   - **Modus je Dokument**: `link` (externe URL wie bisher) oder `generated`. Ist ein Dokument nicht vollständig eingerichtet, sehen Admins eine Warnung in der Konfiguration und auf ihrer Startseite.
   - **Impressum (§ 5 DDG)**: vollständiger Vereinsname mit Rechtsform; mindestens eine vertretungsberechtigte Person mit Funktion, je Person optional Anschrift, E-Mail und Telefon; Anschrift des Sitzes (Straße und Hausnummer, PLZ, Ort; Postfächer wie „Postfach“, „PF“, „Postfach 12 34“ werden abgelehnt), E-Mail und Telefon des Vereins – **jede dieser drei Angaben einzeln**: hat der Verein sie, braucht keine Person sie; hat er sie nicht, muss mindestens eine Person sie haben (nicht unbedingt dieselbe). E-Mail und Telefon des Vereins stehen im Impressum direkt unter seiner Anschrift; Registergericht und Registernummer (Pflicht bei e.V., sonst ausblendbar); optional USt-IdNr. und inhaltlich verantwortliche Person nach § 18 Abs. 2 MStV.
   - **Abteilung eines Trägervereins** (z. B. Musikzug eines Schützenvereins, eingetragen ist nur der Trägerverein): Vereinsname, Anschrift, Vorstand und Registereintrag beschreiben den Trägerverein als Anbieter; dazu kommen Name der Abteilung, ihre E-Mail und ihr Telefon sowie ihre Ansprechpartner. Die Kontaktregel gilt dann mit der Anschrift des Trägervereins und E-Mail/Telefon der Abteilung; einspringen können die Ansprechpartner der Abteilung, der Vorstand des Trägervereins braucht keine Kontaktdaten. Impressum und Datenschutzerklärung nennen den Trägerverein als Anbieter bzw. Verantwortlichen und die Abteilung mit ihrem Kontakt.
   - **Datenschutzerklärung**: Verantwortlicher aus den Impressumsdaten (keine Doppelerfassung); optional Datenschutzbeauftragte:r; Hosting (selbst oder Hoster mit Name, Anschrift, Serverstandort, AV-Vertrag ja/nein; ohne AV-Vertrag erscheint eine Warnung, die Veröffentlichung bleibt möglich); Identity-Server (Betreiber, ggf. Name/Anschrift, Standort); Serverstandorte nur in EU/EWR; Speicherdauer Server-Logs und Backups in Tagen; Bundesland → zuständige Aufsichtsbehörde (`defaults/legal/supervisory-authorities.json`); optional Freitext als eigener Schlussabschnitt.
   - **Module (`LegalModule`-Registry)**: Basis (immer: Verantwortlicher, Hosting/Logs, Anmeldung über Identity-Server mit Name, E-Mail, Profilbild, `sub`; technisch notwendiges Session-Cookie; Rechtsgrundlagen; Speicherdauer; Betroffenenrechte; Beschwerderecht), Notenbereich, lokaler Druckservice, Mitgliederverwaltung, Buchhaltung (BU-17); vorbereitet und leer: E-Mail-Benachrichtigungen. Abschnitte erscheinen nur, wenn die Funktion aktiv ist.
   - **Vorlagen**: versioniert unter `defaults/legal/` (Version und Datum je Vorlage), eigener Renderer nur für Platzhalter und Bedingungen; Eingaben werden escaped. Jede Seite zeigt „Stand“ und Vorlagenversion. Eine neue Vorlagenversion gilt erst nach „Übernehmen“ durch Admins (mit Vorschau); übernommene Version und Datum werden gespeichert.
   - **Öffentlich**: `/impressum` und `/datenschutz` ohne Anmeldung, verlinkt auf Anmeldeseite, im Footer und im Benutzermenü; im Modus `link` Weiterleitung auf die URL; unvollständige erzeugte Dokumente werden nicht veröffentlicht (neutraler Hinweis).
   - **Hinweis** in der Konfiguration: Die Texte sind Muster, keine Rechtsberatung; der Verein bleibt verantwortlich.

## Seiten & Unterseiten

VM-Web gliedert sich in fünf Bereiche mit 31 Seiten und zwei Dialogen; Mein Bereich ist für jedes Mitglied ohne weiteres Recht erreichbar (R-2), alle anderen Bereiche erscheinen nur mit dem passenden Recht.

[eingebetteter Inhalt]

Detailseiten (›) öffnen sich aus ihrer Liste; der Druckdialog ist keine eigene Seite, sondern aus jeder Liste erreichbar.

### Öffentlich & Einstieg

| Seite | Unterseiten & Ansichten | Route (Vorschlag) | Zugang | Anforderungen |
| --- | --- | --- | --- | --- |
| Anmeldung | Vereinslogo, Banner, „Mit Vereinskonto anmelden“; optional Direktweiterleitung | `/login` | alle | A-1, A-2 |
| Konto gesperrt | Hinweis mit Kontakt zum Verein | `/gesperrt` | gesperrte Konten | A-5 |
| Fehlerseiten | Nicht gefunden, Kein Zugriff | `/404`, `/kein-zugriff` | alle | – |
| Impressum | Erzeugtes Impressum mit Vereinsname und Logo, „Stand“ und Vorlagenversion; im Modus Link Weiterleitung; unvollständig: neutraler Hinweis | `/impressum` | alle, ohne Anmeldung | S-7 |
| Datenschutzerklärung | wie Impressum | `/datenschutz` | alle, ohne Anmeldung | S-7 |

### Mein Bereich

| Seite | Unterseiten & Ansichten | Route (Vorschlag) | Zugang | Anforderungen |
| --- | --- | --- | --- | --- |
| Start | kommende Events, freigegebene Mappen, Status eigener Uploads; beim ersten Besuch Dialog „Stimmen wählen“ | `/me` | Mitglied | M-1, M-2, M-5 |
| Mappen | Liste der freigegebenen Mappen | `/me/mappen` | Mitglied | R-2, M-4 |
| Mappe | Stücke mit Nr., Titel, Komponist, Seiten; Suche; ZIP, Drucken; Ersatz/fehlt-Hinweise | `/me/mappen/:id` | Mitglied | M-3, M-4, M-6, M-7 |
| Events | Tabs Kommende / Archiv | `/me/events` | Mitglied | M-5 |
| Event | Setlist in Spielreihenfolge; ZIP, Drucken | `/me/events/:id` | Mitglied | M-5, M-6, M-7 |
| Tags | Vereins-Tags und persönliche Tags als Filter | `/me/tags`, `/me/tags/:id` | Mitglied | M-8 |
| Stück | PDF-Vorschau der eigenen Stimme; Download, Drucken, persönliche Tags; „Fehlende Stimme hochladen“ | `/me/stuecke/:id` | Mitglied | M-3, M-6, M-8, M-9 |
| Meine Uploads | Status je Upload inkl. Ablehnungsgrund | `/me/uploads` | Mitglied | N-14 |
| Profil | Name, E-Mail, Bild aus dem Identity-Server (nur lesen); eigene Stimmen; Ensembles & Rollen; Abmelden | `/profil` | Mitglied | M-1, A-4, A-6 |

### Notenverwaltung

| Seite | Unterseiten & Ansichten | Route (Vorschlag) | Zugang | Anforderungen |
| --- | --- | --- | --- | --- |
| Stücke | Tabelle mit festen und eigenen Feldern als Spalten, Filter, Suche, Vollständigkeit 18/24, Export | `/noten/stuecke` | Stücke: Sehen | N-1, N-3, N-4 |
| Stück anlegen | Formular mit festen und eigenen Feldern; „Feld hinzufügen“ legt ein neues eigenes Feld direkt im Formular an | `/noten/stuecke/neu` | Stücke: Anlegen | N-1, N-2 |
| Stück | Tabs: Stammdaten · Stimmen & Vollständigkeit (fehlende Stimmen) · Mappen & Nummern | `/noten/stuecke/:id` | Stücke: Sehen / Bearbeiten | N-1 bis N-5, N-9 |
| Hochladen | Mehrfach-Upload, Stück und Stimme aus Dateinamen vorgeschlagen oder für alle Dateien festgelegt, Bestätigung vor dem Absenden | kein eigener Pfad (Dialog) | Mitglied | N-10, N-11 |
| Prüfung | Warteschlange, PDF-Vorschau mit Blättern, Drehen, Zuschneiden; Zuordnung Stück/Stimme; Annehmen & weiter, Ablehnen mit Grund; Tastenkürzel | `/noten/pruefung`, `/noten/pruefung/:uploadId` | Noten freigeben | N-12, N-13 |
| Mappen | Liste je Ensemble, Schalter „in Mein Bereich anzeigen“ | `/noten/mappen` | Mappen: Sehen | N-15 |
| Mappe bearbeiten | Stücke mit eigener Nummer je Mappe | `/noten/mappen/:id` | Mappen: Bearbeiten | N-5, N-15 |
| Events | Liste je Ensemble, Schalter „in Mein Bereich anzeigen“ | `/noten/events` | Events: Sehen | N-15 |
| Event bearbeiten | Datum, Setlist per Drag & Drop mit Tastatur-Alternative | `/noten/events/:id` | Events: Bearbeiten | N-15, N-16 |
| Vereins-Tags | Tags anlegen, umbenennen, löschen | `/noten/tags` | Tags: Bearbeiten | N-17 |
| Stimmen & Instrumente | Eine Liste gruppiert nach Instrument, Autovervollständigung, Ersatzstimmen je Stimme | `/noten/stimmen` | Stimmen: Bearbeiten | N-6, N-7, N-9 |
| Druck & Besetzung | Ensembles, deren Druckregeln die Person pflegen darf; bei genau einem direkt dessen Regeln (Seitenzahl → Druckart und Papier) und Besetzung mit Exemplaren je Stimme | `/library/print-setup`, `/library/print-setup/:ensembleId` | „Druck und Besetzung pflegen“ oder Ensembles: Bearbeiten | D-6, D-9, S-2, R-3, R-4 |

### Drucken

| Seite | Unterseiten & Ansichten | Route (Vorschlag) | Zugang | Anforderungen |
| --- | --- | --- | --- | --- |
| Druckdialog | Dialog aus jeder Liste: Umfang, Stimmen oder kompletter Satz mit Exemplaren, Druckregeln des Ensembles (nur Anzeige), „Als Marschbuch drucken“; zeigt vorab Browser-Druck oder Druckservice | kein eigener Pfad (Dialog) | Mitglied | D-1, D-2, D-3, D-6, D-7, D-8, D-9, M-7 |
| Druckverlauf | Lokaler Verlauf des Druckservice auf diesem Rechner: Wartend, Druckt, Fertig, Fehler; erneut senden; Installationsanleitung, wenn kein Druckservice läuft | `/druck` | Mitglied | D-3, D-5 |

### Systemverwaltung

| Seite | Unterseiten & Ansichten | Route (Vorschlag) | Zugang | Anforderungen |
| --- | --- | --- | --- | --- |
| Benutzer | Liste mit Name, E-Mail, Ensembles & Rollen, Stimmen, Status, letzter Anmeldung | `/system/benutzer` | Benutzer: Sehen | S-1 |
| Benutzer | Rolle je Ensemble zuweisen, Stimmen vorbelegen, sperren | `/system/benutzer/:id` | Benutzer: Bearbeiten | S-1, A-5, R-1 |
| Ensembles | Liste; anlegen, umbenennen, archivieren | `/system/ensembles` | Ensembles: Sehen | S-2 |
| Ensemble | Stammdaten, Besetzung (Stimmenliste), Mitglieder, Druck (Regeln nach Seitenzahl) | `/system/ensembles/:id` | Ensembles: Bearbeiten; Mitglieder auch mit „Mitglieder sehen“ im Ensemble | S-2, N-4, N-8 |
| Rollen | Liste mit Standardrollen | `/system/rollen` | Rollen: Sehen | S-3, R-5 |
| Rolle | Rechte-Matrix, Einzelrechte, „Auf Standard zurücksetzen“ | `/system/rollen/:id` | Rollen: Bearbeiten | R-3, R-4, R-7, S-3 |
| Konfiguration | Tabs: Verein & Anmeldung (Name, Logo, Banner) · Rechtliches (Impressum und Datenschutz: Modus, Link oder Vereinsdaten, Live-Vorschau, fehlende Pflichtfelder, neue Vorlagenversion übernehmen) · Standardwerte (Ensemble, Rolle) · Uploads (Vorgabe für Scans) · Eigene Felder (Name, Typ, Pflicht, Reihenfolge) | `/system/konfiguration` | Konfiguration; Tab Eigene Felder auch für Notenwart:innen | S-4, S-7, N-2, N-10 |
| Änderungsprotokoll | Rechte, Freigaben, Löschungen: wer, was, wann | `/system/protokoll` | Admin | S-6 (Soll) |

Die Routen sind ein Vorschlag für das Angular-Routing; Seiten ohne Recht werden in der Navigation ausgeblendet. „Hochladen“ ist ein Dialog (N-11) ohne eigenen Pfad.

## Nicht-funktionale Anforderungen

VM-Web bleibt selbst gehostet, ein Verein pro Installation, mit einer Oberfläche auf Basis von Zard UI.

| Bereich | Anforderung |
| --- | --- |
| Oberfläche | Angular mit [Zard UI](https://zardui.com/) (Tailwind CSS v4, Signals), Lightmode; Darkmode später. Gestaltung nach der [VM-Web Design Guideline](https://claude.ai/artifact/LDi95rWoEnHsFZeFaobAWS). |
| Technik | Nx-Monorepo mit pnpm und Node 24 LTS in einem neuen Repository. Frontend Angular mit Zard UI, Backend NestJS, Datenbank MySQL mit Drizzle. Ein gemeinsames Paket enthält Zod-Schemas für Requests und Responses sowie URL-Konstanten. PDFs erzeugt das Backend mit pdf-lib, die Vorschau im Browser läuft mit pdf.js. Unit-Tests mit Vitest. Ende-zu-Ende prüft ein KI-Testlauf die gebauten Images produktionsnah (Traefik, Keycloak, CUPS-PDF) mit Agenten als Admin, Notenwart:in und Musiker:innen; Akzeptanzkriterien in [e2e-acceptance.md](e2e-acceptance.md), Umgebung in `deploy/e2e`. Druckservice ebenfalls TypeScript/Node. |
| Responsiv | Desktop ab 1280 px mit fester Seitenleiste, Tablet 768–1279 px mit ausklappbarer Navigation, Mobil unter 768 px mit Karten statt Tabellen; Tippflächen mindestens 44 px. |
| Barrierefreiheit | Kontraste nach WCAG 2.2 AA, vollständig per Tastatur bedienbar, echte Buttons, Links und Labels. |
| Sprache | Deutsch, Texte über i18n-Dateien, damit weitere Sprachen möglich sind. |
| Betrieb | Ein Verein pro Installation; Auslieferung als Docker Compose mit Web, API und MySQL, PDFs auf einem Dateisystem-Volume hinter einer Speicher-Schnittstelle; TLS über den vorhandenen Reverse Proxy des Vereins; Konfiguration über Umgebungsvariablen. GitHub Actions prüft jeden Pull Request und veröffentlicht Images bei Releases in der GitHub Container Registry. Der Druckservice wird als Einzeldatei (Node SEA) mit Installationsskript für einen systemd-User-Service verteilt. |
| Datenschutz | Impressum und Datenschutzerklärung erzeugt VM-Web auf Wunsch aus Vereinsdaten (S-7); die Texte sind Muster, keine Rechtsberatung. Personendaten nur aus dem Identity-Server, Löschen eines Kontos entfernt alle persönlichen Daten (Profilstimmen, persönliche Tags). |
| Sicherung | Export von Datenbank und PDFs für Backups. |
| Lizenz | GPLv3, wie bisher. |

## MVP-Umfang & Abgrenzung

Die erste Version enthält Mein Bereich, Notenverwaltung mit Prüfung und den Druckservice; alles, was diese drei braucht (Anmeldung, Rechte, Grundverwaltung), ist automatisch dabei.

| Bereich | Erste Version | Später |
| --- | --- | --- |
| Mein Bereich | M-1 bis M-9 | Benachrichtigungen, Offline-Nutzung (M-10) |
| Notenverwaltung & Prüfung | N-1 bis N-19 | E-Mail bei Ablehnung (N-14) |
| Drucken | D-1 bis D-5, D-7, Druckservice für Linux | D-6, D-8, D-9, Druckservice für Windows |
| Anmeldung | A-1 bis A-6 | Rollen aus dem Identity-Server (A-7) |
| Rechte | R-1 bis R-7 | – |
| Systemverwaltung | S-1 bis S-5, S-7 | Änderungsprotokoll (S-6); Rechtstext für E-Mail-Benachrichtigungen (Modul vorbereitet) |
| Oberfläche | Lightmode, responsiv | Darkmode |
| Buchhaltung | nicht Teil der ersten Version | BU-1 bis BU-16 ([accounting.md](accounting.md)), mit Auslagenerstattung |
| Daten | Neustart; Stücke und Mappen per CSV-Import (N-19) | Import von Noten-PDFs aus Altdaten |

## Entscheidungen & Annahmen

Alle offenen Punkte sind entschieden; offen bleibt nur die Feinabstimmung der Standardrollen.

| Frage | Entscheidung | Eingearbeitet in |
| --- | --- | --- |
| Backend-Stack | TypeScript-Backend mit gemeinsamem Paket für Request-/Response-Modelle und URL-Konstanten, MySQL | Nicht-funktionale Anforderungen |
| Identity-Server | Beispielkonfigurationen für Keycloak, Authentik und Pocket ID | Anmeldung |
| Druckservice | Lokal bei jeder Person, nur Linux (CUPS), TypeScript/Node; Windows über eine zweite Umsetzung der Druckschnittstelle vorbereitet; keine entfernten Druckaufträge | D-3, D-4, D-5 |
| Seitengrenze | Fest 5 Seiten (`BROWSER_PRINT_PAGE_LIMIT`), nicht konfigurierbar | D-2 |
| Ersatzstimmen | Immer zusätzlich, nachrangig markiert | M-3 |
| Fremde Stimme | Frei umschaltbar in der Kopfzeile | M-2 |
| Vorstand | Bleibt, pro Ensemble: Mitglieder sehen, Events verwalten | R-3, R-4, Standardrollen |
| Ablehnung | Erst nur in VM-Web, E-Mail später | N-14 |
| Altdaten | CSV-Import für Stücke und Mappen mit Spaltenzuordnung; Sammel-PDFs werden im Upload-Dialog aufgeteilt | N-18, N-19, MVP-Umfang |
| Serverstandort außerhalb EU/EWR | Nicht zugelassen; die Vorlagen enthalten keine Angaben zur Drittlandübermittlung | S-7 |
| Hoster ohne AV-Vertrag | Warnung in der Konfiguration, Veröffentlichung bleibt möglich | S-7 |
| Verbraucherstreitbeilegung (§ 36 VSBG) | Kein Hinweis im Impressum; Vereine fallen in der Regel nicht darunter, die EU-OS-Plattform ist eingestellt | S-7 |
| Speicherdauer Original-Uploads | Erst mit dem Wartungsjob in die Vorlage (Version 2) | S-7 |
| Impressum/Datenschutz-Seiten | Deutsche Pfade `/impressum`, `/datenschutz`; `Cache-Control: no-cache` mit ETag; Druckservice-Abschnitt immer | S-7 |

Zusätzlich geklärt: Alle Mitglieder dürfen den Druckservice nutzen (D-7), die Rechte-Matrix gehört ins MVP (R-7), Hochladen ist ein Dialog, Elemente ohne Ensemble gelten für alle mit dem Recht in mindestens einem Ensemble (R-4), und der Druckverlauf ersetzt die Druckwarteschlange.

**Annahmen**

- Bestätigt: „Keine Seitenanzahlen“ war als „kleine Seitenanzahlen“ gemeint (D-2).
- Bestätigt: Persönliche Tags sind nur für die Person selbst sichtbar (M-8).
- Offen: Die Standardrollen in R-5 sind ein Vorschlag und werden vor dem Bau abgestimmt.
