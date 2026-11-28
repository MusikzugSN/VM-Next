# Betrieb mit Docker Compose

Ein Verein pro Installation: `web` (Angular auf nginx), `api` (NestJS) und MySQL. TLS übernimmt der vorhandene Reverse Proxy des Vereins; er leitet auf den `web`-Container weiter (Standard `127.0.0.1:8080`). `web` reicht `/internal` und `/health` an die API weiter.

| Image | Inhalt | Port |
| --- | --- | --- |
| `vm-next-web` | Angular-Build auf `nginx-unprivileged` | 8080 |
| `vm-next-api` | NestJS, Migrationen beim Start | 3000 (nur intern) |

## Einrichten

```bash
cp .env.example .env     # ausfüllen: PUBLIC_BASE_URL, MYSQL_PASSWORD, MYSQL_ROOT_PASSWORD, OIDC_*, Images
docker compose up -d
docker compose logs -f api
```

Alle Daten liegen danach im Ordner `DATA_DIR` (Standard `./data` neben dieser Datei): `mysql/` für die Datenbank, `storage/` für PDFs und Logo. Der Ordner sollte auf einer Platte mit genug Platz liegen; Docker legt ihn beim ersten Start an. Wie viel RAM MySQL für Daten zwischenspeichert, regelt `MYSQL_BUFFER_POOL_SIZE` (Standard 256M).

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
tar czf storage.tgz -C data/storage .
```

Den Ordner `data/mysql` nicht im laufenden Betrieb kopieren, sondern den Dump sichern (oder vorher `docker compose stop mysql`).

## Umstieg von Docker-Volumes (Installationen vor diesem Stand)

Ältere Installationen speichern Datenbank und Dateien in den Volumes `vm-next_mysql-data` und `vm-next_storage`. Einmalig in den Ordner `data/` kopieren, **bevor** die neue `docker-compose.yml` gestartet wird:

```bash
docker compose down                       # Volumes bleiben erhalten
mkdir -p data/mysql data/storage
docker run --rm -v vm-next_mysql-data:/from:ro -v "$PWD/data/mysql":/to alpine cp -a /from/. /to/
docker run --rm -v vm-next_storage:/from:ro -v "$PWD/data/storage":/to alpine cp -a /from/. /to/
```

In `.env` ergänzen: `MYSQL_ROOT_PASSWORD` mit dem **bisherigen** Wert von `MYSQL_PASSWORD` (damit wurde der Root-Zugang angelegt), dazu `DATA_DIR=./data` und `LOG_DRIVER=journald`. Dann die neue `docker-compose.yml` übernehmen und `docker compose up -d --wait`. Erst wenn Anmeldung, Noten und PDFs stimmen, die alten Volumes löschen: `docker volume rm vm-next_mysql-data vm-next_storage`.

## Images lokal bauen

Aus dem Wurzelverzeichnis des Repos (unter Windows über WSL):

```bash
pnpm docker:api   # vm-next-api:dev
pnpm docker:web   # vm-next-web:dev
```

In `.env` dann `VM_NEXT_API_IMAGE=vm-next-api`, `VM_NEXT_WEB_IMAGE=vm-next-web`, `VM_NEXT_VERSION=dev`.

Der Druckservice läuft nicht hier, sondern auf den Rechnern der Mitglieder: siehe [`apps/print-service/README.md`](../apps/print-service/README.md).
