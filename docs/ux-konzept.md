# UI/UX-Konzept von VM-Web

Verbindliche Regeln dafür, wie sich VM-Web bedient und wie es spricht. Für Komponenten ist Material Design 3 (M3) das Vorbild; Abweichungen stehen hier mit Begründung.

| Dokument | Inhalt |
| --- | --- |
| dieses Dokument | Grundsätze, Komponentenmuster, Aktionskatalog (Name + Icon), Meldungen, Leerzustände, Glossar |
| [`design-system.md`](design-system.md) | Tokens (`--mat-sys-*`), Typrollen, `vm-*`-Bausteine |
| [`design-findings.md`](design-findings.md) | Umbau auf M3-Tokens (D-01 bis D-22), erledigt |
| [`frontend-plan.md`](frontend-plan.md) | Routen, Stufen, Einzelentscheidungen je Bereich |
| [`CLAUDE.md`](../CLAUDE.md) | Kurzfassung der Regeln für Agenten |

Bei Widerspruch gilt dieses Dokument für Bedienung und Sprache, `design-system.md` für Tokens und Bausteine. Die externe [Design Guideline](https://claude.ai/artifact/LDi95rWoEnHsFZeFaobAWS) ist in ihren UX-Teilen (Grundsätze, Glossar, Ikonografie, Statusmuster, Suchen & Filtern) hier aufgegangen und wird nicht mehr gepflegt.

## Inhalt

1. [Grundsätze](#1-grundsätze)
2. [Komponenten nach Material Design 3](#2-komponenten-nach-material-design-3)
3. [Aktionen: gleicher Name, gleiches Icon](#3-aktionen-gleicher-name-gleiches-icon)
4. [Meldungen: Information, Warnung, Fehler](#4-meldungen-information-warnung-fehler)
5. [Zustände: Laden, leer, Fehler](#5-zustände-laden-leer-fehler)
6. [Sprache und Glossar](#6-sprache-und-glossar)
7. [Objekt- und Status-Icons](#7-objekt--und-status-icons)
8. [Bestandsaufnahme: Abweichungen im Code](#8-bestandsaufnahme-abweichungen-im-code)

## 1. Grundsätze

1. **Zwei Klicks zur eigenen Stimme.** Musiker:innen kommen ohne Umweg an ihre Noten; Listen in Mein Bereich sind auf die eigenen Stimmen gefiltert (M-2).
2. **Eine Aktion, ein Name, ein Icon.** Wer eine Aktion einmal gelernt hat, erkennt sie überall wieder. Der [Aktionskatalog](#3-aktionen-gleicher-name-gleiches-icon) ist abschließend; eine neue Aktion kommt erst dorthin, dann in den Code.
3. **Meldungen sind ganze Sätze ohne Füllwörter.** Sie sagen, was los ist, und – wenn es nicht offensichtlich ist – was zu tun ist ([Abschnitt 4](#4-meldungen-information-warnung-fehler)).
4. **Es geht immer weiter.** Jeder Fehler- und Leerzustand bietet eine Aktion an: „Erneut versuchen“, ein Link zurück, „Anlegen“.
5. **Status in Worten, nicht nur in Farbe.** Jeder Zustand hat Wort und Icon; Farbe ist die dritte Ebene (WCAG 1.4.1).
6. **Ruhig und dicht.** Werkzeug für Probe und Verwaltung: helle Flächen, feine Linien, eine Akzentfarbe, keine Verläufe, keine Emoji, keine farbigen Randstreifen.
7. **Fachbegriffe statt Datenmodell.** „Trompete 1 in B“, nicht „Instrument + Stimme“ (N-6); Begriffe nach dem [Glossar](#glossar).
8. **Kein Recht, kein Element.** Aktionen und Menüpunkte ohne Recht werden ausgeblendet, nicht ausgegraut. Ausgegraut (`[zDisabled]`) ist nur, was gleich möglich wird, z. B. „Speichern“ ohne Änderung.
9. **Die Seite springt nicht.** Anlegen, Hinzufügen und Bearbeiten ohne eigene Seite laufen in einem Dialog; Mehrfachaktionen in der schwebenden `vm-selection-bar`.

## 2. Komponenten nach Material Design 3

### Zuordnung

| Muster | M3-Komponente | Baustein | Regel |
| --- | --- | --- | --- |
| Hauptaktion | Filled Button | `vm-button variant="filled"` | höchstens **eine** je Ansicht bzw. Dialog |
| Nebenaktion | Tonal / Outlined Button | `variant="tonal"`, `"outlined"` | tonal für häufige Nebenaktionen, outlined für seltene |
| Abbrechen, Navigation, „Mehr laden“ | Text Button | `variant="text"` | |
| Endgültige Aktion | Filled Button in `error` | `variant="danger"` | nur als Bestätigung im Dialog, nie als Auslöser in einer Liste |
| Aktion an einer Zeile | Icon Button | `vm-icon-button` | Icon aus dem Katalog, `aria-label` = Aktion + Objekt („„Marsch“ löschen“) |
| Mehr als zwei Zeilenaktionen | Menu | `vm-menu` hinter `ellipsis-vertical` | Menüeinträge mit Icon und Name aus dem Katalog |
| Formular ohne eigene Seite | Basic Dialog, mobil Full-screen Dialog | `vm-form-dialog`, `vm-name-dialog` | Fußzeile: „Abbrechen“ (text) links von der Hauptaktion (filled) |
| Rückfrage vor Endgültigem | Basic Dialog | `VmConfirmDialogService` | siehe [Bestätigen](#bestätigen) |
| Navigation Tablet/Handy, Filter mobil | Navigation Drawer, Bottom Sheet | `vm-sheet` | |
| Rückmeldung nach einer Aktion | Snackbar | `VmToastService` | ein Satz, höchstens eine Aktion („Rückgängig“, „Öffnen“) |
| Hinweis im Seiteninhalt | – (M3 kennt keine Infobox) | Infobox in `vm-card variant="filled"` mit Status-Icon | siehe [Infobox](#infobox) |
| Feldfehler | Text Field Supporting Text | `vm-field-error` mit `aria-describedby` | immer am Feld, nie nur als Snackbar |
| Auswahl einer Stimme, Filterwerte | Filter Chip | `button[vm-chip]`, `vm-voice-chip-picker` | Stimmen nie im Dropdown |
| Aktiver Filter | Input Chip | `button[vm-chip]` mit `x` | Name „Filter {{name}} entfernen“ |
| Ein/Aus-Einstellung | Switch | `vm-switch`, `vm-toggle-field` | wirkt sofort bzw. beim Speichern des Dialogs; Sichtbarkeit („In Mein Bereich anzeigen“) ist immer ein Schalter, kein Button |
| Mehrfachauswahl in Listen | Checkbox | `vm-checkbox` | |
| Ansichten einer Seite | Tabs | `?tab=` in der URL | |
| Listen | Data Table, mobil Card List | `vm-table`, `vm-card` | „Mehr laden“ statt Endlos-Scrollen |
| Status | Badge / Assist Chip | `vm-status-badge`, `vm-badge` | Icon + Wort |
| Laden | Progress Indicator | `vm-list-state`, `loader-circle` | |

### Abweichungen von M3

| Abweichung | Begründung |
| --- | --- |
| Kein Floating Action Button | Die Hauptaktion steht im Seitenkopf rechts neben dem Titel; ein FAB verdeckt am Handy Listenzeilen und die Selection Bar. |
| Infobox statt Banner | M3-Banner sitzen über dem Inhalt; die Hinweise in VM-Web gehören zu einem Abschnitt. |
| Tooltips fehlen an Icon-Buttons | M3 sieht einen Plain Tooltip vor. Bis `vm-tooltip` existiert, trägt das `aria-label` den Namen; offen in [U-09](#umsetzung). |
| Zielgrößen, Button-Abstände, Tabellenzeilen kompakter | siehe `design-findings.md` › Zusätzliche Abweichungen |

### Seitenaufbau

1. Zurück-Link (nur Detailseiten): `arrow-left` + Name der Liste, z. B. „Alle Mappen“.
2. Kopf: `h1` (`headline-small`), rechts davon die Hauptaktion; weitere Aktionen als outlined oder im Menü.
3. Suche und Filter: Suchfeld, daneben Icon-Button `sliders-horizontal` mit Zähler-Badge; aktive Filter als Input Chips mit „Filter zurücksetzen“. Filter öffnen sich als Dialog (480 px), mobil als Bottom Sheet; Fußzeile „Filter zurücksetzen“ (text) und „{{count}} Ergebnisse anzeigen“ (filled). Der Filterzustand steht in der URL.
4. Inhalt: Tabelle bzw. Karten, Abschnitte mit `title-large`.

### Dialoge

- Titel nennt Aktion und Objekt: „Mappe anlegen“, „„Marsch“ bearbeiten“.
- Die Hauptaktion heißt wie die Aktion, die den Dialog geöffnet hat, oder „Speichern“ beim Bearbeiten: Auslöser „Mappe anlegen“ → Button „Anlegen“.
- Schließen über `x` im Kopf, „Abbrechen“ in der Fußzeile und Escape. Ungespeicherte Eingaben lösen keine Rückfrage aus, solange nur ein Feld betroffen ist; bei längeren Formularen fragt „Änderungen verwerfen?“.
- API-Fehler: Feldfehler am Feld, sonst Infobox im Dialog oberhalb der Fußzeile; der Dialog bleibt offen.

### Bestätigen

Bestätigt wird nur, was sich nicht rückgängig machen lässt (Löschen, Senden an viele, Import zurücknehmen). Umkehrbares (Entfernen aus einer Mappe, Archivieren, Sperren) läuft ohne Rückfrage und bietet in der Snackbar „Rückgängig“.

| Teil | Regel | Beispiel |
| --- | --- | --- |
| Titel | Frage aus Aktion und Objekt | „Mappe „Frühjahr 2027“ löschen?“ |
| Text | Folge als ganzer Satz, mit Zahlen | „Die Mappe und ihre 14 Nummern werden gelöscht. Die Stücke bleiben erhalten.“ |
| Buttons | „Abbrechen“ (text) + Aktionsname des Auslösers (danger) | „Abbrechen“ · „Löschen“ |
| Verboten | „Ja“, „OK“, „Bestätigen“, „Sind Sie sicher?“ | |

## 3. Aktionen: gleicher Name, gleiches Icon

Regeln:

1. **Eine Aktion hat genau einen Namen und genau ein Icon.** Umgekehrt steht ein Icon für genau eine Aktion. Objekt-Icons ([Abschnitt 7](#7-objekt--und-status-icons)) sind nie Aktions-Icons.
2. **Der Name ist ein Verb im Infinitiv**, im Button ohne Objekt, wenn der Zusammenhang klar ist („Löschen“ im Dialog), sonst mit Objekt vorn („Mappe anlegen“). Das `aria-label` eines Icon-Buttons nennt immer das konkrete Objekt: „„{{name}}“ löschen“.
3. **Icon oder kein Icon ist Teil der Aktion.** Steht im Katalog ein Icon, trägt die Aktion es überall: im Button, im Icon-Button, im Menü. Steht dort „–“, hat sie nirgends eins.
4. Icons kommen aus Lucide (`@ng-icons/lucide`), Größe aus `--mat-sys-icon-size-*`, nie zusammengesetzte Icons wie `folder-plus` oder `calendar-cog`.
5. Fachaktionen, die es nur an einer Stelle gibt, stehen unten in [Fachaktionen](#fachaktionen); auch sie halten Regel 1.

### Katalog

| Aktion | Name | Icon | Variante | Wann | Nicht verwenden |
| --- | --- | --- | --- | --- | --- |
| Anlegen | „Anlegen“, „{{Objekt}} anlegen“ | `plus` | filled im Seitenkopf | Ein neues eigenständiges Objekt entsteht (Stück, Mappe, Event, Tag, Stimme, Mitglied, Rolle, Ensemble, eigenes Feld). | Neu, Erstellen, Hinzufügen |
| Hinzufügen | „Hinzufügen“, „{{Objekt}} hinzufügen“ | `list-plus` | outlined | Das aktuelle Objekt bekommt einen Eintrag dazu: vorhandenes Stück zur Mappe, Ehrung, Amt, Qualifikation, Notfallkontakt, Bedingung, Regel, Person. | Eintragen, Erfassen, Vermerken, Zuordnen |
| Bearbeiten | „Bearbeiten“, „„{{name}}“ bearbeiten“ | `pencil` | Icon-Button bzw. outlined | Öffnet Dialog oder Formular zum Ändern, auch wenn nur der Name änderbar ist. | Umbenennen, Ändern, Korrigieren |
| Speichern | „Speichern“ | – | filled | Übernimmt Eingaben eines Formulars oder Dialogs. | „Stück speichern“, „Setlist speichern“, „Übernehmen“ |
| Speichern unter | „Als {{Objekt}} speichern“ | – | outlined | Legt aus der aktuellen Eingabe ein neues Objekt an (Liste, Vorlage). | |
| Abbrechen | „Abbrechen“ | – | text | Schließt Dialog oder Formular ohne Änderung. | Verwerfen (außer im Rückfrage-Dialog „Änderungen verwerfen?“) |
| Schließen | „Schließen“ | `x` (nur als Icon-Button im Kopf) | text | Schließt einen Dialog ohne Eingaben oder eine Ansicht. | |
| Löschen | „Löschen“, „„{{name}}“ löschen“ | `trash-2` | Icon-Button/Menü; Bestätigung danger | Daten werden endgültig vernichtet; immer mit Rückfrage. | Entfernen (für Vernichten) |
| Entfernen | „Entfernen“, „{{Objekt}} aus {{Ziel}} entfernen“ | `x` | Icon-Button | Eine Zuordnung wird gelöst, das Objekt bleibt bestehen (Stück aus Mappe, Person aus Ensemble, Filter, Zeile eines Formulars vor dem Speichern). Ohne Rückfrage, Snackbar mit „Rückgängig“. | Löschen |
| Archivieren / Wiederherstellen | „Archivieren“, „Wiederherstellen“ | `archive` / `archive-restore` | Menü | Ein Objekt verschwindet aus Auswahl und Listen, bleibt mit Verlauf erhalten. | Ausblenden (als Button) |
| Öffnen | „Öffnen“ | `chevron-right` | ganze Zeile als Link, Icon am Zeilenende | Detailseite eines Listeneintrags. | Anzeigen, Details |
| Extern öffnen | „{{Ziel}} öffnen“ | `external-link` | text/Link | Öffnet eine andere Seite oder Anwendung in neuem Tab. | |
| Ansehen | „Ansehen“, „{{Objekt}} ansehen“ | `eye` | Icon-Button | Vorschau ohne Seitenwechsel (Notenblatt). | Vorschau, Anzeigen |
| Zurück | „Alle {{Objekte}}“ bzw. Name der Elternseite | `arrow-left` | text/Link über dem Titel | Hierarchisch eine Ebene höher (M3: Arrow back). | „Zurück“ ohne Ziel, `chevron-left` |
| Vorheriges / Nächstes | „Vorherige Seite“, „Nächster Upload“ … | `chevron-left` / `chevron-right` | Icon-Button | Blättern in einer Folge. | |
| Weiter / Zurück im Ablauf | „Weiter“, „Zurück“ | – | filled / text | Schritte eines mehrstufigen Ablaufs (Import, Antrag). | |
| Hochladen | „Hochladen“, „{{Objekt}} hochladen“ | `upload` | tonal/filled | Datei geht an VM-Web (Noten, Logo). | `image-up` |
| Datei wählen | „Datei wählen“ | `paperclip` | outlined | Öffnet die Dateiauswahl, ohne schon hochzuladen (CSV für Import). | „CSV-Datei wählen“ |
| Herunterladen | „Herunterladen“ | `download` | outlined; mehrere Formate → Menü | Datei vom Server. Formate als Menüeinträge: „PDF“, „Excel“, „CSV“, „JSON“, „ZIP“. | Exportieren, „Als ZIP“, „XLSX“, „Als Excel“ |
| Importieren | „Importieren“ | `file-spreadsheet` | outlined | Startet den Import-Ablauf. | |
| Drucken | „Drucken“, „{{Objekt}} drucken“ | `printer` | tonal | Öffnet den Druckdialog; im Druckdialog die Hauptaktion. Varianten wie „Im Browser drucken“ tragen dasselbe Icon. | |
| Teilen | „Teilen“ | `share-2` | outlined | Systemdialog „Teilen“ (Handy). | |
| Kopieren | „Kopieren“, „{{Objekt}} kopieren“ | `copy` | Icon-Button | Zwischenablage; Snackbar „{{Objekt}} ist kopiert.“ | |
| Erneut versuchen | „Erneut versuchen“ | `refresh-cw` | outlined | Wiederholt einen fehlgeschlagenen Vorgang oder eine Prüfung (Laden, Druckauftrag, Druckservice). | Erneut prüfen, Erneut senden (für Wiederholen) |
| Senden | „Senden“, „An {{count}} senden“ | `send` | filled | Verschickt eine Nachricht oder einen Antrag; „Erneut senden“ für eine Bestätigungsmail. | Absenden, Antrag senden |
| Vorgang abbrechen | „{{Vorgang}} abbrechen“ | `circle-stop` | outlined | Stoppt einen laufenden Vorgang (Druckauftrag, Umwandeln). | `x` |
| Rückgängig | „Rückgängig“ | `undo-2` | text in der Snackbar | Macht die letzte Aktion rückgängig; auch „Import rückgängig machen“. | Zurücknehmen |
| Zurücksetzen | „Auf Standard zurücksetzen“ | `rotate-ccw` | Menü/outlined | Stellt den Auslieferungs- oder geerbten Zustand her. | |
| Filter | „Filter“ | `sliders-horizontal` | Icon-Button | Öffnet den Filter. | |
| Filter zurücksetzen | „Filter zurücksetzen“ | – | text | Entfernt alle aktiven Filter. | Alle zurücksetzen, Alle entfernen, Zurücksetzen |
| Suchen | – (Feld) | `search` | Suchfeld | | |
| Spalten | „Spalten“ | `columns-3` | outlined | Spaltenauswahl einer Tabelle. | |
| Weitere Aktionen | „Aktionen für „{{name}}““ | `ellipsis-vertical` | Icon-Button | Öffnet das Zeilenmenü (M3: More vert). | `ellipsis` |
| Sortieren | „„{{name}}“ nach oben/unten“, „„{{name}}“ ziehen“ | `arrow-up` / `arrow-down` / `grip-vertical` | Icon-Button | Reihenfolge ändern (WCAG 2.5.7). | |
| Mehr laden | „Mehr laden“ | – | text | Nächste Seite einer Liste. | |
| Annehmen / Ablehnen | „Annehmen“, „Ablehnen“ | `check` / `ban` | filled / outlined | Entscheidung über Upload, Antrag, Änderung. Ablehnen verlangt einen Grund, wenn ihn jemand liest. | Zustimmen, Freigeben |
| Zurückziehen | „Zurückziehen“ | `undo-2` | outlined | Eigener offener Antrag wird zurückgenommen. | |
| Später | „Später“ | – | text | Verschiebt eine Aufforderung. | Nicht jetzt |
| Sperren / Entsperren | „Konto sperren“, „Konto entsperren“ | `lock` / `lock-open` | Menü | | Zugang sperren |
| Verknüpfen / lösen | „Verknüpfen“, „Verknüpfung lösen“ | `link` / `unlink` | outlined | Konto ↔ Mitglied, Person ↔ Mitgliedschaft. | |
| Anmelden / Abmelden | „Anmelden“, „Abmelden“ | `log-in` / `log-out` | filled / Menü | | |

### Fachaktionen

Aktionen, die nur an einer Stelle vorkommen. Sie folgen denselben Regeln; ein Icon steht nur, wo es den Button in einer Werkzeugleiste unterscheidet.

| Aktion | Name | Icon |
| --- | --- | --- |
| Prüfansicht | „Zuschneiden“, „Drehen“, „Vergrößern“, „Verkleinern“, „Aufteilen“ | `crop`, `rotate-cw`, `zoom-in`, `zoom-out`, `scissors` |
| Besetzung | „Besetzungs-Vorlage übernehmen“ | `wand-sparkles` |
| Stimmen wählen | „Stimmen wählen“ | `music-2` (Objekt-Icon als Ausnahme, weil es die aktive Stimme anzeigt) |
| Austritt | „Austritt erfassen“ | `door-open` |
| Fassungen | „Korrigieren“ (bestehende Fassung ändern) neben „Bearbeiten“ ist bewusst getrennt: Korrigieren ändert rückwirkend. | – |
| Formulare | „Code ungültig machen“, „Mit Kamera scannen“ | –, `scan-line` |
| Mitgliedschaft | „Modell wechseln“, „Status ändern“, „Grenze überschreiben“ | – |

## 4. Meldungen: Information, Warnung, Fehler

### Regeln

1. **Jede Information, Warnung und jeder Fehler ist ein ganzer Satz**: Subjekt, Verb, Punkt. Das gilt für Feldfehler, Snackbars, Infoboxen, Leerzustände und Hilfetexte unter Feldern.
   - Titel von Infoboxen, Dialogen und Fehlerseiten sind Überschriften und dürfen kurz sein („Code unbekannt“); der Text darunter ist ein Satz.
   - Buttons, Labels, Statuswörter und Platzhalter sind keine Meldungen.
2. **Ohne Füllwörter.** Kein „bitte“, „leider“, „einfach“, „eigentlich“, „eventuell“, „möglicherweise“, „gerade“ (wenn nicht zeitlich gemeint), „doch“, „mal“, „erfolgreich“, kein „Hinweis:“ oder „Achtung:“ vorweg. Die Handlung steht im Imperativ: „Melde dich erneut an.“
3. **Ist der Fehler klar, wird nichts erklärt.** Pflichtfeld leer, Name vergeben, Datei zu groß: ein Satz, was nicht stimmt. Die Person weiß, was zu tun ist.
4. **Ist der Fehler nicht klar, folgt der Weg.** Satz 1 sagt, was los ist; Satz 2 sagt im Imperativ, was zu tun ist. Höchstens zwei Sätze, Einzelheiten gehören in einen Link.
5. **Jede Meldung, die blockiert, hat eine Aktion** (Button oder Link), die den Weg aus Satz 2 ausführt. Bei Feldfehlern ist das Feld selbst die Aktion.
6. **Konkret statt allgemein.** Mit Namen, Zahlen und Grenzen aus dem Schema: „Die Datei ist größer als 50 MB.“ statt „Die Datei ist zu groß.“
7. **Die Person ist nicht schuld.** Kein „Du hast …“ bei Fehlern; das Objekt ist Subjekt: „Das Datum liegt nach dem Austritt.“
8. **Fehlertexte entstehen im Frontend** aus `errors.<code>`; die API schickt nie einen UI-Text (siehe `CLAUDE.md`).

### Art und Ort

| Art | Wann | Ort | Icon / Farbe | Aktion |
| --- | --- | --- | --- | --- |
| Feldfehler | Eingabe ungültig | `vm-field-error` unter dem Feld, `aria-describedby` | `circle-alert`, `error` | das Feld |
| Formularfehler ohne Feld | API lehnt ab, kein Pointer | Infobox über der Fußzeile des Dialogs bzw. über dem Formular | `circle-alert`, `error-container` | „Erneut versuchen“ oder Weg aus Satz 2 |
| Snackbar Erfolg | Aktion ist erledigt | `VmToastService`, 4 s | ohne Icon | optional „Rückgängig“ / „Öffnen“ (dann 8 s) |
| Snackbar Fehler | Aktion aus einer Liste schlägt fehl | `VmToastService`, bleibt bis zum Schließen | `circle-alert` | „Erneut versuchen“ |
| Infobox Information | Wissen für den Abschnitt | im Abschnitt, `vm-card variant="filled"` | `info`, `surface-container` | optional |
| Infobox Warnung | Etwas fehlt oder hat Folgen, blockiert aber nicht | im Abschnitt | `triangle-alert`, `warning-container` | Pflicht: Weg zur Behebung |
| Infobox Fehler | Abschnitt lädt nicht | im Abschnitt | `circle-alert`, `error-container` | „Erneut versuchen“ |
| Seitenproblem | Seite kann ihr Element nicht laden | `vm-page-problem`, sonst nichts auf der Seite | – | Link zur Liste bzw. Mein Bereich |
| Bestätigung | vor Endgültigem | Dialog | – | Abbrechen + Aktion |

### Satzmuster

| Fall | Muster | Beispiel |
| --- | --- | --- |
| Pflichtfeld | „Dieses Feld ist ein Pflichtfeld.“ | |
| Wert vergeben | „{{Objekt}} ist schon vergeben.“ | „Dieser Name ist schon vergeben.“ |
| Grenze | „{{Objekt}} ist {{länger/größer}} als {{max}}.“ | „Die Nummer ist länger als 10 Zeichen.“ |
| Format | „{{Objekt}} hat nicht das Format {{Muster}}.“ | „Die Dauer hat nicht das Format Minuten:Sekunden, z. B. 3:40.“ |
| Ursache unklar | „{{Was los ist}}. {{Was zu tun ist}}.“ | „Der Druckservice ist zu alt für diese VM-Web-Version. Aktualisiere den Druckservice.“ |
| Erfolg | „{{Objekt}} ist {{Partizip}}.“ | „Die Mappe „Frühjahr 2027“ ist gelöscht.“ |
| Leer, nichts angelegt | „Es gibt noch {{kein Objekt}}.“ + Aktion „Anlegen“ | „Es gibt noch keine Vereins-Tags.“ |
| Leer, Suche/Filter | „Kein {{Objekt}} passt zur Suche.“ + „Filter zurücksetzen“ | „Kein Stück passt zur Suche.“ |
| Laden fehlgeschlagen | „{{Objekt}} ließ sich nicht laden.“ + „Erneut versuchen“ | „Die Nummern dieser Mappe ließen sich nicht laden.“ |

### Vorher / nachher

| Vorher | Nachher | Grund |
| --- | --- | --- |
| „Pflichtfeld, bitte ausfüllen“ | „Dieses Feld ist ein Pflichtfeld.“ | kein Satz, Füllwort, Erklärung unnötig |
| „Ungültiger Wert“ | „Dieser Wert passt nicht zum Feld. Wähle einen Wert aus der Liste.“ bzw. ein Muster je Feld | kein Satz, Ursache unklar |
| „Bitte gib einen Grund an – er wird der hochladenden Person angezeigt.“ | „Der Grund fehlt. Die hochladende Person sieht ihn.“ | Füllwort |
| „Keine PDF-Datei – wird nicht hochgeladen.“ | „Die Datei ist keine PDF und wird nicht hochgeladen.“ | kein Satz |
| „Etwas ist schiefgelaufen. Bitte versuche es erneut.“ | „Die Aktion ist fehlgeschlagen. Versuche es erneut.“ | Füllwort, Umgangssprache |
| „Keine Stücke gefunden.“ | „Kein Stück passt zur Suche.“ | kein Satz |
| „Feld gespeichert.“ | „Das Feld ist gespeichert.“ | kein Satz |
| „Gerade stehen keine Events an.“ | „Es stehen keine Events an.“ | Füllwort |

## 5. Zustände: Laden, leer, Fehler

| Zustand | Ganze Seite | Abschnitt / Liste |
| --- | --- | --- |
| Lädt | `vm-list-state` mit Fortschritt, Titel und Kopf bleiben stehen | Platzhalter in Zeilenhöhe, kein Springen |
| Leer, nichts angelegt | – | Infobox Information mit Satz und „Anlegen“ (wenn das Recht da ist) |
| Leer durch Suche/Filter | – | Satz „Kein … passt zur Suche.“ und „Filter zurücksetzen“ |
| Element fehlt / kein Zugriff | nur `vm-page-problem` mit `notFoundKey="pages.notFound.titles.<element>"` | – |
| Laden fehlgeschlagen | `vm-page-problem` mit „Erneut versuchen“ | dieselbe Infobox wie leer, Satz + „Erneut versuchen“ (Vorbild `features/me/start-page.html`) |
| Ungespeichert | „Speichern“ aktiv, Hinweis „Es gibt ungespeicherte Änderungen.“ | |

## 6. Sprache und Glossar

- Deutsch, Anrede „du“, kurz, ohne Fachjargon. Gendern mit Doppelpunkt: Musiker:in, Notenwart:in.
- Alle Texte über Transloco-Schlüssel; vor einem neuen Schlüssel `common.*` prüfen. Aktionsnamen ohne Objekt stehen einmal in `common.actions.*` (siehe [U-02](#umsetzung)).
- Zahlen mit Einheit und Grenzen aus dem Schema, Datumsformat `TT.MM.JJJJ`.
- Kein „erfolgreich“, kein „OK“, kein „Ja/Nein“ als Button.

### Glossar

| Begriff | Bedeutung | Nicht verwenden |
| --- | --- | --- |
| Ensemble | Hauptorchester, Jugendorchester … | Gruppe, Vereinsgruppe |
| Rolle | benanntes Bündel von Rechten | Gruppe, Berechtigungsgruppe |
| Mitglied | Person im Verein (Mitgliederverwaltung) | User |
| Konto | Anmeldung einer Person bei VM-Web | Zugang, Account, Benutzerkonto |
| Benutzer | Konto in der Systemverwaltung | User |
| Stück | Werk mit Titel, Komponist … | Lied, Titel (als Objekt) |
| Stimme | „Klarinette 2 in B“, immer mit Instrument | Part, Instrument allein |
| Notenblatt | PDF einer Stimme eines Stücks | Datei, Sheet |
| Mappe | nummerierte Sammlung von Stücken | Ordner |
| Event | Termin mit Setlist | Auftritt, Termin |
| Ersatzstimme | wird gezeigt, wenn die eigene fehlt | Alternative |
| Prüfung / ungeprüft | Warteschlange für Uploads | Verifizierung |
| Druckservice | lokales Programm, das druckt | Druckdienst, Druckclient |

## 7. Objekt- und Status-Icons

Objekt-Icons kennzeichnen Navigation, Überschriften und Leerzustände; sie stehen nie auf einem Aktions-Button (Ausnahme: „Stimmen wählen“).

| Objekt | Icon | Objekt | Icon |
| --- | --- | --- | --- |
| Mein Bereich | `house` | Mappe | `folder-open` |
| Event | `calendar` | Stück | `music` |
| Stimme | `music-2` | Ersatzstimme | `replace` |
| Tag | `tag` | Upload/Prüfung | `inbox` |
| Mitglied | `user` | Ensemble | `users` |
| Rolle | `shield-check` | Einstellungen | `settings` |
| Druckverlauf | `printer` (Navigation) | Rechtliches | `scale` |

| Status | Icon | Farbe |
| --- | --- | --- |
| Erfolg, freigegeben, fertig, vollständig | `circle-check` | `success` |
| Wartend, ungeprüft | `clock` | `warning` |
| Läuft, druckt | `loader-circle` | `primary` |
| Fehler, fehlt, abgelehnt | `circle-alert` | `error` |
| Warnung | `triangle-alert` | `warning` |
| Information | `info` | `on-surface-variant` |
| Abgebrochen | `circle-x` | neutral |
| Gesperrt | `lock` | neutral |

## 8. Bestandsaufnahme: Abweichungen im Code

Stand 18.12.2026. Gescannt wurden 487 Buttons und Links in 173 Templates sowie rund 400 Meldungstexte in `apps/web/public/translate/de-DE/`.

### Aktionen

| Befund | Stellen (Auswahl) | Regel |
| --- | --- | --- |
| Neue Einträge heißen „anlegen“, „hinzufügen“, „eintragen“, „erfassen“ und „vermerken“, alle mit `plus` oder ohne Icon | `members.*` (Ehrung/Amt/Qualifikation eintragen, Nachweis/Einwilligung erfassen, Einsicht vermerken), `library.form.addFolder` | Anlegen `plus` vs. Hinzufügen `list-plus` |
| „Zu Mappe hinzufügen“ mit `folder-plus` | `library.assignFolders.action` | `list-plus` |
| „entfernen“ mit `trash-2` | `honors-card.html`, `qualifications-card.html`, `club-settings.html` (Logo), `legal-person-list.html` | Löschen `trash-2` / Entfernen `x` |
| „Löschen“ ohne Icon | `scores-page.html`, `mailing-page.html` (2×) | immer `trash-2` |
| Bearbeiten heißt auch „Umbenennen“, „Ändern“, „Stimmen bearbeiten“ | `common.rename`, `library.tags.renameLabel`, `library.voices.renameInstrument` | „Bearbeiten“ |
| Zurück-Links mit `chevron-left`, einmal `arrow-left`, einmal ohne Icon | 11 Detailseiten, `not-found-page.html`, `me/score-page.html` | `arrow-left` + Ziel |
| Wiederholen heißt „Erneut versuchen“ (ohne Icon, 8×), „Erneut prüfen“ und „Erneut senden“ (`repeat`) | `print.history.retry`, Druckservice-Status | „Erneut versuchen“ `refresh-cw` |
| Druckauftrag abbrechen mit `x` | `print.history.cancel` | `circle-stop` |
| Downloads heißen „Exportieren“, „Herunterladen“, „Als ZIP“, „Als PDF“, „Als JSON“, „XLSX“, „PDF“, „Als Excel“; Icons `download`, `file-archive` oder keins | `library.scores.export`, `me.list.download`, `members.reports.*`, `members.honors.page.export*`, `members.dataExport.*` | „Herunterladen“ `download`, Formate im Menü |
| Filter zurücksetzen heißt „Alle zurücksetzen“, „Filter zurücksetzen“, „Zurücksetzen“, „Alle entfernen“ | Filterleisten und -dialoge | „Filter zurücksetzen“ |
| Speichern mit Objekt | „Stück speichern“, „Setlist speichern“ | „Speichern“ |
| „Logo hochladen“ mit `image-up`, „Hochladen“ im Import ohne Icon | `club-settings.html`, `members/import/import-page.html` | `upload` |
| „Öffnen“ ohne Icon (4×) | `scores-page.html`, `field-value.html`, `member-checks-page.html`, `forms-page.html` | `chevron-right` bzw. `external-link` |
| Zeilenmenü mit `ellipsis` | `scores-page.html` | `ellipsis-vertical` |
| „Zugang sperren“ neben „Konto sperren“ | `members.account.lock`, `system.user.block` | „Konto sperren“ |
| „Nicht jetzt“ neben „Später“ | `members.honors.page.later` vs. `print.update.later`, `me.voices.later` | „Später“ |
| „Zustimmen“, „Annehmen & weiter“, „Übernehmen“ für Annehmen | `members.changes.apply`, `members.honors.page.approve`, `library.review.approve` | „Annehmen“ `check` |
| Mitgliederverwaltung: 26 von 165 Buttons haben ein Icon | `features/members/**` | Katalog anwenden |
| Icons nicht aus dem Katalog | `folder-cog`, `calendar-cog`, `file-cog`, `user-cog`, `folder-plus`, `image-up`, `repeat`, `eye-off` | Katalog |

### Meldungen

| Befund | Anzahl / Stellen | Regel |
| --- | --- | --- |
| Füllwort „bitte“ | 43 Texte, davon 18 in `errors.*` und `validation.*` | 4.2 |
| Pflichtfeld nicht als Satz, mit Füllwort | `validation.required` | 4.1, 4.3 |
| „Ungültiger Wert/Format“ ohne Satz und ohne Weg | `validation.invalid_*` (6 Schlüssel) | 4.1, 4.4 |
| Leerzustände ohne Verb | `common.empty`, `*.empty`, `*.none` (über 40 Schlüssel, z. B. „Keine Stücke gefunden.“) | Satzmuster „Leer“ |
| Erfolgs-Snackbars ohne Verb | alle `*.saved`, `*.deleted` (über 40 Schlüssel), teils ohne Punkt (`system.settings.memberFields.*`) | Satzmuster „Erfolg“ |
| Satzfragmente mit Gedankenstrich | `upload.problem.*`, `library.import.issue.*` | 4.1 |
| „Etwas ist schiefgelaufen“ | `errors.unknown`, `errors.title` | 4.2 |
| Füllwort „gerade“ | `me.events.empty`, `join.closedText`, `legal.page.unavailable`, `members.tasks.intro`, `errors.print-busy` | 4.2 |
| Konkrete Grenze fehlt | `errors.payload-too-large` („zu groß“) | 4.6 |

### Umsetzung

Je Punkt ein PR; Schlüssel ändern, nicht doppeln, `pnpm nx test web` (prüft die Schlüssel) grün.

| Nr. | Inhalt |
| --- | --- |
| U-01 | Icon-Katalog als Code: `apps/web/src/app/shared/ui/action-icons.ts` mit einer Konstante je Aktion; Templates nutzen nur diese. Ein Test (wie `zard-conventions.spec.ts`) verbietet Lucide-Icons in Buttons außerhalb des Katalogs. |
| U-02 | Aktionsnamen in `common.actions.*` bündeln, doppelte Schlüssel in den Scopes entfernen. |
| U-03 | Löschen/Entfernen, Anlegen/Hinzufügen, Bearbeiten trennen bzw. vereinheitlichen. |
| U-04 | Zurück-Links auf `arrow-left`, Wiederholen auf „Erneut versuchen“, Downloads auf „Herunterladen“ + Formatmenü. |
| U-05 | Mitgliederverwaltung auf den Katalog bringen. |
| U-06 | `validation.*` und `errors.*` nach Abschnitt 4 umschreiben. |
| U-07 | Leerzustände und Erfolgs-Snackbars als Sätze. |
| U-08 | Füllwörter in allen Scopes entfernen; Test, der „bitte“, „leider“, „einfach“, „erfolgreich“ in Meldungsschlüsseln findet. |
| U-09 | `vm-tooltip` für Icon-Buttons (M3 Plain Tooltip). |
