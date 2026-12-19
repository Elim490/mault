# Our self-hosted setup (3 sorters on one mini PC)

This fork runs Mault on one always-on mini PC at the sorting site. Self-hosted Mault has every plan feature unlocked (no billing), and this fork adds:

- Card Kingdom prices converted to AUD at each daily price sync (rate from api.frankfurter.dev, ECB daily rates)
- An AUD price sort in card grids
- Up to 10 sorters connected at once per organization (upstream allows 3)

## Hardware

- Mini PC: any x86 box with 4+ cores, 16 GB RAM, 256 GB+ SSD (a used Intel N100 class box is plenty). Ubuntu Server 24.04 LTS.
- One manual-focus USB webcam per sorter (Mault suggests the Anker PowerConf C200). Spread the webcams over different USB ports or a powered hub; three webcams on one hub port can run out of USB bandwidth.
- One USB data cable per sorter ESP32, plus its 6V 3A servo supply.
- A screen, keyboard and mouse at the site (scanning runs in a browser on the mini PC).

## 1. Install

```bash
sudo apt update && sudo apt install -y git docker.io docker-compose-v2
sudo usermod -aG docker $USER   # log out and back in
sudo git clone https://github.com/Elim490/mault.git /opt/mault
sudo chown -R $USER /opt/mault && cd /opt/mault
cp .env.docker.example .env
```

In `.env`, set each of `POSTGRES_PASSWORD`, `OWN_AUTH_TOKEN_PEPPER`, `IMPERSONATION_SECRET` and `MONITOR_LINK_SECRET` to its own `openssl rand -hex 32`, and add:

```bash
MAULT_HOSTING=self
CARD_API_USER_AGENT=VanMault/1.0
```

Then start it (Compose builds this fork from source, so our changes are included):

```bash
docker compose up --build -d
docker compose logs -f server   # wait for the migrations to finish
```

The app is at http://localhost:8080 on the mini PC.

## 2. First run

1. Open http://localhost:8080 and sign up. The first account is platform admin.
2. Open `/app/admin`, sync the Magic: The Gathering card catalog and wait for vectorization to finish (hours, once; keep the tab open). Then add the game in Games Manager.
3. Admin, Feature flags: set the optional features you want (repack duplicates, sorter LEDs, sorting passes and so on) to Everyone. Every flag starts off on a fresh install.
4. Settings, Pricing: choose Card Kingdom as the price source so every price shows in AUD.
5. Pull prices once by hand (the same command as the cron job below, without the `0 4 * * *` part).

## 3. Daily prices

`crontab -e` and add:

```
0 4 * * * cd /opt/mault && docker compose exec -T server sh -c 'export DATABASE_URL="${DATABASE_URL:-postgresql://mault:$POSTGRES_PASSWORD@postgres:5432/mault}" DATABASE_SSL="${DATABASE_SSL:-false}"; exec node packages/server/dist/scripts/sync-prices.js' >> /var/log/mault-prices.log 2>&1
```

Never more than once a day: price sources block installs that poll harder. If the exchange rate can't be fetched, the Card Kingdom step fails and yesterday's AUD prices stay.

## 4. Sorters

1. Plug each sorter's ESP32 and webcam into the mini PC.
2. In the scanner, add a station per sorter, each with its own webcam and collection, and connect its sorter over USB.
3. Flash firmware from the browser and run calibration for each machine (servos, feeder, bin heights, scan region).

## 5. Remote access (Tailscale)

```bash
curl -fsSL https://tailscale.com/install.sh | sh
sudo tailscale up
sudo tailscale serve --bg 8080
```

This gives an HTTPS address like `https://mault-pc.<tailnet>.ts.net` that works from any device on your tailnet. Set `WEB_URL` in `.env` to that address and run `docker compose up -d` so links the app builds point there. Nothing is exposed to the internet.

## 6. Backups

Nightly database dump, kept for 14 days:

```
30 3 * * * mkdir -p /opt/mault-backups && cd /opt/mault && docker compose exec -T postgres pg_dump -U mault mault | gzip > /opt/mault-backups/mault-$(date +\%F).sql.gz && find /opt/mault-backups -name '*.sql.gz' -mtime +14 -delete
```

Copy `/opt/mault-backups` off the box now and then (a USB stick or another machine over Tailscale).

## 7. Updates

Pull upstream Mault into this fork on GitHub (Sync fork), then on the mini PC:

```bash
cd /opt/mault && git pull && docker compose up --build -d
```

Finish scanning and disconnect the sorters first. Migrations run on start-up.
