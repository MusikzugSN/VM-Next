# Sicherheit

## Token des Identity-Servers

Betrifft A-1, A-6, V-22, V-27, V-28. Stand: Dezember 2026.

**Entscheidung:** VM-Web speichert weder Access- noch Refresh-Token des Identity-Servers. Braucht eine Aktion ein Access-Token, holt VM-Web es mit einer kurzen Umleitung frisch, benutzt es einmal auf dem Server und verwirft es. In der Sitzung bleibt nur das ID-Token, weil das Abmelden beim Identity-Server (A-6) es als `id_token_hint` braucht.

### Welche Token es gibt

| Was | Wo | Wie lange | Wofür |
| --- | --- | --- | --- |
| Access-Token | nur im Arbeitsspeicher der API | Dauer des Callbacks | beim Login `userinfo`, falls Name oder E-Mail im ID-Token fehlen; beim Anlegen eines Kontos die Admin-API |
| Refresh-Token | nirgends | – | wird nicht benutzt; liefert der Identity-Server eines, verwirft VM-Web es |
| ID-Token | Sitzung in `cache_entries` | wie die Sitzung (`SESSION_IDLE_TTL_DAYS`, `SESSION_ABSOLUTE_TTL_DAYS`) | Abmelden beim Identity-Server |
| Login-State (`codeVerifier`, `nonce`, vorgemerkte Aktion) | `cache_entries` | 10 Minuten, einmal lesbar | Login-Callback |
| Einladungslink (Authentik) | `cache_entries`, an Person und Mitglied gebunden | 10 Minuten, einmal lesbar | Anzeige nach dem Anlegen eines Kontos |

### Ablauf „Konto anlegen“

1. `start-idp-account` prüft Recht, Erlaubnis und Einladungsweg und merkt sich die Aktion im Login-State, zusammen mit einem Hash der Sitzung.
2. Der Browser geht zum Identity-Server. Besteht dort eine Sitzung, kommt er in der Regel ohne Eingabe zurück.
3. Der Callback verlangt dieselbe Sitzung und beim Identity-Server dieselbe Person (`sub`) wie in VM-Web, prüft Recht und Erlaubnis erneut, legt das Konto an und verwirft das Token. Die Sitzung in VM-Web bleibt unverändert.
4. Das Ergebnis steht als `?account=<ergebnis>` in der Adresse, nie das Token und nie der Einladungslink.

### Bedrohung

1. **Wer kommt an `cache_entries`?** Der Datenbankbenutzer der API, alle mit Zugriff auf MySQL oder dessen Datenordner und alle mit einem Backup: Der Dump nach [deploy/README.md](../deploy/README.md#sichern) enthält die Tabelle. Werte liegen dort unverschlüsselt, nur der Schlüssel ist ein Hash. Allgemeine Abfrageprotokolle von MySQL enthielten die Werte ebenfalls, wenn sie jemand einschaltet.
2. **Was wäre mit einem Token möglich?** Es gilt mit den Rechten der Person beim Identity-Server, nicht mit denen in VM-Web. Bei einer normalen Person sind das deren eigene Daten, bei einer Person mit Adminrechten in Keycloak oder Authentik die Verwaltung der Konten. Das folgt daraus, dass VM-Web mit genau diesem Token Konten anlegt. Ein Refresh-Token verlängert den Zugriff über die Laufzeit des Access-Tokens hinaus. Versuche mit Testkonten je Server haben nicht stattgefunden.
3. **Wie lange gelten die Token?**

   | Server | Belegt | Offen |
   | --- | --- | --- |
   | Keycloak | Laufzeiten sind je Realm einstellbar. „Revoke Refresh Token“ macht jedes Refresh-Token einmalig und ist eine Option. Eine Erneuerung verlängert die Sitzung beim Server ([Doku, Red Hat build of Keycloak 26.4](https://docs.redhat.com/en/documentation/red_hat_build_of_keycloak/26.4/html/server_administration_guide/managing-user-sessions)). | Standardlaufzeiten: 5 Minuten für Access-Token und 30 Minuten Leerlauf sind verbreitete Angaben, hier nicht nachgestellt. |
   | Authentik | Seit 2024.2 gibt es ein Refresh-Token nur mit dem Scope `offline_access`; VM-Web fordert ab Werk nur `openid profile email`. Refresh-Token werden rotiert, ein Endpunkt zum Widerrufen besteht ([Doku](https://docs.goauthentik.io/add-secure-apps/providers/oauth2/)). | Standardlaufzeiten |
   | Pocket ID, andere | – | Laufzeiten, Rotation und Widerruf |

   Für die Entscheidung sind die offenen Werte nicht nötig: Ohne gespeichertes Token gibt es keine Laufzeit, die jemand ausnutzen kann.
4. **Was passiert beim Abmelden, Sperren oder Widerruf?** Abmelden löscht die Sitzung in VM-Web samt ID-Token und beendet die Sitzung beim Identity-Server. Sitzungen gesperrter Konten beendet der nächste Aufruf. Kommt keiner, bleiben sie bis zu ihrem Ablauf in der Tabelle; darin steht nur noch das ID-Token.

### Bedarf

5. **Wer braucht ein Token?** Nur „Konto anlegen“ (V-27, V-28) ein Access-Token und das Abmelden (A-6) das ID-Token. Rollen aus Gruppen-Claims (A-7, später) kämen aus dem ID-Token beim Login und brauchen keinen gespeicherten Zugriff.
6. **Person oder Dienstkonto?** Das Token der Person. So entscheidet der Identity-Server, wer Konten anlegen darf, und sein Protokoll nennt die Person.

### Varianten

| Variante | Wer die Datenbank liest | XSS im Browser | Mehraufwand für Nutzende | Mehrere API-Instanzen | Bewertung |
| --- | --- | --- | --- | --- | --- |
| 7. Bei Bedarf holen, nie speichern | kein Token zum Zugriff auf den Identity-Server | kein Token | eine Umleitung beim Anlegen eines Kontos | unverändert, der Login-State liegt in der Datenbank | **gewählt** |
| 8. Token im Browser | kein Token | Token lesbar | keiner | unverändert | abgelehnt: widerspricht dem BFF-Prinzip aus [api.md](api.md#anmeldung-sitzung-csrf) |
| 9. Verschlüsselt in der Sitzung | lesbar mit dem Schlüssel aus der Umgebung | kein Token | keiner | gleicher Schlüssel auf allen Instanzen, Wechsel nötig | abgelehnt: Token bleiben ohne Not Tage bis Wochen liegen |
| 10. Dienstkonto | Geheimnis liegt in der Umgebung | kein Token | keiner | gleiches Geheimnis auf allen Instanzen | abgelehnt: dauerhafte Adminrechte in VM-Web, und der Identity-Server sieht nur das Dienstkonto. Sinnvoll erst für Aufgaben ohne angemeldete Person |

11. **Bestehende Sitzungen:** Beim ersten Start nach dem Update löscht VM-Web einmalig alle Sitzungen, weil ältere noch Token enthalten können. Alle melden sich einmal neu an. Ältere Backups können weiterhin Token enthalten; wer das ausschließen will, beendet beim Identity-Server die Sitzungen der Personen mit Adminrechten.

### Nebenbefunde

12. **ID-Token:** Es wird gebraucht, seit A-6 umgesetzt ist.
13. **Widerruf beim Abmelden:** Er ist nicht nötig, weil VM-Web kein Refresh-Token behält. Das beim Login verworfene Token kennt danach nur der Identity-Server.

## Header der Web-App

Betrifft A-2, A-4, D-2, D-3, S-7. Stand: Dezember 2026.

nginx im Web-Image setzt für alle Dateien der Web-App eine Content-Security-Policy, `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy` und `Permissions-Policy`. Sie stehen einmal in `apps/web/nginx/security-headers.conf`. Der Reverse Proxy des Vereins muss dafür nichts einstellen.

Ein `add_header` in einem `location`-Block ersetzt alle Header von außen. Deshalb bindet jeder Block mit eigenem `add_header` diese Datei ein. Antworten der API erhalten nur `X-Content-Type-Options`, `Referrer-Policy` und den Schutz vor Einbetten; Endpunkte mit eigener Policy (Logo) behalten sie zusätzlich.

| Ausnahme | Grund |
| --- | --- |
| `script-src 'wasm-unsafe-eval'`, `worker-src blob:` | pdf.js nutzt WebAssembly; sein Worker wird einmal geladen und aus einem `blob:` gestartet, damit ein Netzfehler die PDF-Ansicht nicht bis zum Neuladen stört |
| `style-src 'unsafe-inline'` | Angular fügt Komponenten-Styles als `<style>` ein |
| `img-src http: https:` | Profilbilder kommen vom Identity-Server, dessen Adresse das Image nicht kennt |
| `connect-src http://127.0.0.1:17631` | Druckservice auf dem eigenen Rechner |
| `frame-src blob:`, `object-src blob:` | Drucken über den Browser |

Kritisches CSS wird nicht eingebettet (`inlineCritical: false`), weil es ein Inline-Skript braucht, das die Policy blockiert. `upgrade-insecure-requests` ist bewusst nicht gesetzt: Installationen ohne TLS und der Druckservice würden sonst nicht mehr funktionieren.

Zod prüft beim Laden, ob `new Function` erlaubt ist. Die Policy blockiert das, und die Entwicklertools können dafür einen Verstoß (`eval`) zeigen. Er ist folgenlos.

Die CI prüft Header und Zugriffslog in jedem Pull Request am gestarteten Image, der Release-Workflow noch einmal die Header.

## Was im Log steht

Betrifft V-23, V-25, D-1, S-6. Stand: Dezember 2026.

- Fehler kommen nur über `describeError` oder `describeErrorWithStack` (`apps/api/src/common/logging/describe-error.ts`) ins Log. Bei Datenbankfehlern stehen dort die Anweisung ohne Werte, der Fehlercode und der Name des Schlüssels oder der Spalte. Ein direkter Zugriff auf `.stack` ist ein Lint-Fehler. Ausnahme: Scheitert beim Start der Aufbau eines Moduls, schreibt Nest den Fehler selbst. Deshalb prüft `env.schema.ts` die Adresse der Datenbank vorher, ohne sie auszugeben.
- Von E-Mail-Adressen bleibt nur die Domain.
- Das Token eines Druckauftrags und der Code eines Formulars erscheinen weder im Log noch im Feld `instance` der Fehlerantwort, sondern als `:token` und `:code`.
- Passt eine Antwort nicht zu ihrem Schema, stehen nur Feldpfad und Fehlerart im Log.
- Das Zugriffslog von nginx enthält keine Query-Parameter, keinen Referrer und keine Tokens oder Formular-Codes aus Pfaden. Das Fehlerlog von nginx nennt bei nicht erreichbarer API weiterhin die ganze Anfragezeile und den Referrer. Sein Format lässt sich nicht ändern, und abgeschaltet würde auch der Grund des Ausfalls fehlen.

## Verbindung zur Datenbank

Betrifft S-5. Stand: Dezember 2026.

`mysql2` steht fest auf `~3.25.0`. Ab 3.26 lehnt der Treiber die Anmeldung mit `caching_sha2_password` (Standard von MySQL 8.4) ab, wenn die Verbindung kein TLS nutzt und kein RSA-Schlüssel des Servers hinterlegt ist. `deploy/docker-compose.yml` verbindet API und Datenbank ohne TLS im internen Netz; die API käme dort nicht mehr hoch. Die Tests in der CI zeigen das nicht unbedingt, weil MySQL eine frühere Anmeldung zwischenspeichert.

Vor einem Update muss feststehen, wie sich die API anmeldet: über TLS, mit hinterlegtem Schlüssel oder mit `allowPublicKeyRetrieval`. Das Update danach mit einem frisch gestarteten MySQL prüfen.
