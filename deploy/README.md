# Betrieb mit Docker Compose

Ein Verein pro Installation: `web` (Angular auf nginx), `api` (NestJS) und MySQL. TLS übernimmt der vorhandene Reverse Proxy des Vereins; er leitet auf den `web`-Container weiter (Standard `127.0.0.1:8080`). `web` reicht `/internal` und `/health` an die API weiter.

| Image | Inhalt | Port |
| --- | --- | --- |
| `vm-next-web` | Angular-Build auf `nginx-unprivileged` | 8080 |
| `vm-next-api` | NestJS, Migrationen beim Start | 3000 (nur intern) |

## Einrichten

```bash
cp .env.example .env     # ausfüllen: PUBLIC_BASE_URL, MYSQL_PASSWORD, DATA_DIR, OIDC_*, Images
set -a; . ./.env; set +a
sudo mkdir -p "$DATA_DIR/database" "$DATA_DIR/storage"
docker compose up -d
docker compose logs -f api
```

Alle Daten liegen im Ordner `DATA_DIR` (absoluter Pfad, z. B. `/opt/vm-next`): `database/` für MySQL, `storage/` für PDFs und Logo. Beide Ordner müssen vor dem ersten Start existieren, sonst startet der Container nicht. Den Besitzer setzt Docker beim ersten Start selbst. Wie viel RAM MySQL für Daten zwischenspeichert, regelt `MYSQL_BUFFER_POOL_SIZE` (Standard 256M).

Beim Identity-Server (z. B. Pocket ID) als Redirect-URI `<PUBLIC_BASE_URL>/internal/v1/auth/callback` eintragen.

Der Reverse Proxy muss `X-Forwarded-Proto` setzen und Uploads bis `CLIENT_MAX_BODY_SIZE` (Standard 60 MB) durchlassen.

## Aktualisieren

`VM_NEXT_VERSION` in `.env` setzen, dann `docker compose pull && docker compose up -d --wait`. Migrationen laufen beim Start der API; bei vielen Daten dauert dieser erste Start entsprechend lange.

Danach prüfen, welche Version wirklich läuft:

```bash
curl -s http://127.0.0.1:8080/health   # {"status":"ok","version":"1.2.0","revision":"…"}
```

Steht dort noch die alte Version oder antwortet der Aufruf nicht, nennt `docker compose logs api` den Grund.

## Logs

Alle Container schreiben nach stdout. Mit `LOG_DRIVER=journald` (Standard) landen die Logs im systemd-Journal des Hosts und bleiben auch nach einem Update erhalten, wenn die Container neu erstellt werden:

```bash
docker compose logs -f api                                     # laufende Container
journalctl CONTAINER_NAME=vm-next-api-1 --since "2 days ago"   # auch ältere Container
```

Damit das Journal einen Neustart des Hosts übersteht und nicht unbegrenzt wächst, einmalig auf dem Host:

```bash
sudo mkdir -p /etc/systemd/journald.conf.d
printf '[Journal]
Storage=persistent
SystemMaxUse=1G
MaxRetentionSec=3month
'   | sudo tee /etc/systemd/journald.conf.d/vm-next.conf
sudo systemctl restart systemd-journald
```

Hosts ohne systemd: `LOG_DRIVER=local` (Docker rotiert die Logs, sie gehen aber verloren, wenn ein Container neu erstellt wird). `LOG_FORMAT=json` schreibt die API-Logs als eine JSON-Zeile pro Eintrag, z. B. für Loki oder später Kubernetes.

## Sichern

Datenbank und Dateien gehören zusammen:

```bash
docker compose exec -T mysql sh -c 'exec mysqldump --single-transaction -u vmnext -p"$MYSQL_PASSWORD" vmnext' > vmnext.sql
tar czf storage.tgz -C "$DATA_DIR/storage" .
```

Den Ordner `$DATA_DIR/database` nicht im laufenden Betrieb kopieren, sondern den Dump sichern (oder vorher `docker compose stop mysql`).

## Umstieg von Docker-Volumes (Installationen vor diesem Stand)

Ältere Installationen speichern Datenbank und Dateien in den Docker-Volumes `vm-next_mysql-data` und `vm-next_storage` unter `/var/lib/docker`. Die neue `docker-compose.yml` nutzt dieselben Namen, bindet sie aber an Ordner unter `DATA_DIR`. Docker übernimmt ein vorhandenes Volume nicht mit neuen Einstellungen, deshalb einmalig umziehen. Vorher eine Sicherung anlegen (siehe oben).

```bash
docker compose down                       # Volumes bleiben erhalten
sudo mkdir -p /opt/vm-next/database /opt/vm-next/storage
docker run --rm -v vm-next_mysql-data:/from:ro -v /opt/vm-next/database:/to alpine cp -a /from/. /to/
docker run --rm -v vm-next_storage:/from:ro -v /opt/vm-next/storage:/to alpine cp -a /from/. /to/
docker volume rm vm-next_mysql-data vm-next_storage   # Daten liegen jetzt in /opt/vm-next
```

In `.env` `DATA_DIR=/opt/vm-next` ergänzen, die neue `docker-compose.yml` übernehmen und `docker compose up -d --wait`.

Installationen, die ihre Volumes schon selbst per `driver_opts` an Host-Ordner binden: `DATA_DIR` auf den gemeinsamen Elternordner setzen und die Unterordner `database/` und `storage/` nennen (ggf. umbenennen). Stimmen die Pfade exakt, übernimmt Docker die Volumes ohne Umzug.

## Images lokal bauen

Aus dem Wurzelverzeichnis des Repos (unter Windows über WSL):

```bash
pnpm docker:api   # vm-next-api:dev
pnpm docker:web   # vm-next-web:dev
```

In `.env` dann `VM_NEXT_API_IMAGE=vm-next-api`, `VM_NEXT_WEB_IMAGE=vm-next-web`, `VM_NEXT_VERSION=dev`.

Der Druckservice läuft nicht hier, sondern auf den Rechnern der Mitglieder: siehe [`apps/print-service/README.md`](../apps/print-service/README.md).
