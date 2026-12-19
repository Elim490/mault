# Our self-hosted setup (3 sorters on one host)

This fork runs Mault on one always-on host at the sorting site: a spare Mac mini (see "Mac mini as the control centre" below) or a Linux mini PC. Self-hosted Mault has every plan feature unlocked (no billing), and this fork adds:

- Card Kingdom prices converted to AUD at each daily price sync (rate from api.frankfurter.dev, ECB daily rates)
- An AUD price sort in card grids
- Up to 10 sorters connected at once per organization (upstream allows 3)

## Mac mini as the control centre

The Mac mini (2018, quad-core i3) sits beside the sorters with no screen. It runs the Mault server in Docker and a Chrome window that drives all three stations; your mate controls it from his main desktop.

Why Chrome runs on the Mac: Mault's webcams and USB sorters are driven by the browser that has them plugged in. A browser on another computer can't reach a webcam or USB board on the Mac, so the scanning tab has to live on the Mac and he reaches it with screen sharing.

1. Install Docker Desktop (or OrbStack), Git and Chrome. Follow "Install" below in Terminal, using `~/mault` instead of `/opt/mault`. Skip the `apt` line.
2. System Settings: sign in automatically as the Mault user, never sleep, "Start up automatically after a power failure", turn on Screen Sharing (General, Sharing). Set Docker and Chrome to open at login.
3. Plug in an HDMI dummy plug (about A$10) so screen sharing gets a full-size desktop with no monitor attached.
4. In Chrome on the Mac open http://localhost:8080, add the three stations, and allow camera and USB access once. Chrome remembers both for that address.
5. From his desktop:
   - Control the scanning tab: on a Mac, Finder, Network, the Mac mini, Share Screen. On Windows, a VNC viewer (RealVNC Viewer, free) to `macmini.local`.
   - Everything else (collections, reviews, prices, exports, storage, repacks setup) works straight from his own browser at `http://macmini.local:8080`, no screen sharing needed.
   - To just watch, use the scanner's live monitor link or the All sorters overview.

Run the cron jobs below with `crontab -e` on the Mac too (replace `/opt/mault` with `~/mault`). Tailscale has a Mac app.

## Hardware (Linux mini PC option)

- Mini PC: any x86 box with 4+ cores, 16 GB RAM, 256 GB+ SSD (a used Intel N100 class box is plenty). Ubuntu Server 24.04 LTS.
- (Applies to the Mac too from here.) One manual-focus USB webcam per sorter (Mault suggests the Anker PowerConf C200). Spread the webcams over different USB ports or a powered hub; three webcams on one hub port can run out of USB bandwidth.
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

## 6. Discord alerts

Mault's own Discord bot is already in `docker-compose.yml`; it only needs a bot token.

1. At discord.com/developers/applications create an application, add a Bot, copy its token and the application ID.
2. In `.env` set `DISCORD_BOT_TOKEN`, `DISCORD_CLIENT_ID` (the application ID) and `BOT_API_SECRET` (`openssl rand -hex 32`), then `docker compose up -d`.
3. Invite the bot to your server, run `/link` in Discord to link it to the Mault organization, then `/notify-channel` in the channel for jams and errors.
4. In Mault, Settings, Integrations: pick channels for the scan feed and add notification rules (for example, post any card worth A$20 or more).

## 7. Backups

Nightly database dump, kept for 14 days:

```
30 3 * * * mkdir -p /opt/mault-backups && cd /opt/mault && docker compose exec -T postgres pg_dump -U mault mault | gzip > /opt/mault-backups/mault-$(date +\%F).sql.gz && find /opt/mault-backups -name '*.sql.gz' -mtime +14 -delete
```

Copy `/opt/mault-backups` off the box now and then (a USB stick or another machine over Tailscale).

## 8. Updates

Pull upstream Mault into this fork on GitHub (Sync fork), then on the mini PC:

```bash
cd /opt/mault && git pull && docker compose up --build -d
```

Finish scanning and disconnect the sorters first. Migrations run on start-up.
