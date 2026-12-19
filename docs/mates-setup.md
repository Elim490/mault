# Our self-hosted setup (3 sorters on one host)

This fork runs Mault on one always-on host at the sorting site: a spare Mac mini (see "Mac mini as the control centre" below) or a Linux mini PC. Self-hosted Mault has every plan feature unlocked (no billing), and this fork adds:

- Card Kingdom prices converted to AUD at each daily price sync (rate from api.frankfurter.dev, ECB daily rates)
- An AUD price sort in card grids
- Up to 10 sorters connected at once per organization (upstream allows 3)

## 2012 Mac mini as the control centre

The 2012 Mac mini (i5) sits beside the sorters with no screen. It runs Ubuntu (not macOS), the Mault server in Docker, and a Chrome window that drives all three stations. Your mate controls it from his Windows desktop.

Why Ubuntu: Apple stopped at macOS Catalina for this model, and current Docker Desktop, OrbStack and Chrome no longer support Catalina. Patching newer macOS onto it (OpenCore Legacy Patcher) works but is fragile for an always-on box. Ubuntu 24.04 LTS installs cleanly on the 2012 Mac mini (it has no T2 chip) and runs Docker and Chrome natively.

Why Chrome runs on the Mac mini: Mault's webcams and USB sorters are driven by the browser that has them plugged in. A browser on another computer can't reach a webcam or USB board on the Mac mini, so the scanning tab lives there and he reaches it with remote desktop.

Upgrades (worth it, about A$80 together):
- RAM: 8 GB or 16 GB (2x DDR3L 1600 SO-DIMM; the base model shipped with 4 GB, which is too tight for Postgres, the server and Chrome with three cameras).
- A 2.5" SATA SSD in place of the original hard drive.

Steps:
1. Flash Ubuntu 24.04 Desktop to a USB stick, plug it in, hold Option at power-on and pick the stick. Install, erasing macOS. Use the Ethernet port (the built-in Wi-Fi needs an extra Broadcom driver).
2. Settings: Users, automatic login; Power, never blank or suspend; System, Remote Desktop, turn on Desktop Sharing (RDP) and set its user name and password.
3. Install Google Chrome (the .deb from google.com/chrome) and follow "Install" below. Add Chrome to Startup Applications so it opens at login.
4. Power back on after a power cut: run `sudo setpci -s 0:1f.0 0xa4.b=0` at every boot (put it in a root crontab `@reboot` line).
5. Plug in an HDMI dummy plug (about A$10) so remote desktop gets a full-size screen with no monitor attached.
6. In Chrome on the Mac mini open http://localhost:8080, add the three stations, and allow camera and USB access once. Chrome remembers both for that address.
7. From his Windows desktop:
   - Control the scanning screen: Windows' built-in Remote Desktop Connection to the Mac mini's address. If it won't connect after a reboot (a known Ubuntu keyring quirk with automatic login), use the free NoMachine app on both machines instead.
   - Everything else (collections, reviews, prices, exports, presets, repack setup): his own browser at `http://<mac-mini-address>:8080`, no remote desktop needed.
   - To just watch, use the All sorters overview or the scanner's live monitor link.

Expect the first card catalog sync to take longer than on a newer PC. The dual-core i5 is enough for three stations at sorter speed, but confirm on the first machine before adding the other two.

## Hardware (Linux mini PC option)

- Mini PC: any x86 box with 4+ cores, 16 GB RAM, 256 GB+ SSD (a used Intel N100 class box is plenty). Ubuntu Server 24.04 LTS.
- (Applies to the Mac mini too.) One manual-focus USB webcam per sorter (Mault suggests the Anker PowerConf C200). Spread the webcams over different USB ports or a powered hub; three webcams on one hub port can run out of USB bandwidth.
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
3. Invite the bot to your server and run `/link` in Discord to link it to the Mault organization.
4. In Mault, Settings, Integrations: pick the channels for alerts (jams, errors, restarts) and the scan feed, and add notification rules (for example, post any card worth A$20 or more).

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
