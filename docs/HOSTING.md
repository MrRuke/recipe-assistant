# Hosting on your own server

For a Linux server with Docker. Tested on 2026-12-26 with Docker Desktop on Windows: build, logins, HTTPS with a local test certificate, backup, restore and restart. Not tested: a real server, a real domain and certificate, options B and C. Run the commands on the server unless a step says otherwise. In the commands, `you@server` stands for your own login and address.

## 1. If an older version runs there

It has no login. Stop it, and keep its data in case it holds recipes you want:

```bash
cd ai-recepie
docker compose down
sudo chown -R $USER data    # Docker created these files as root
cp -r data data-old
git pull
```

For a first installation:

```bash
git clone https://github.com/MrRuke/ai-recepie.git
cd ai-recepie
```

## 2. Copy your recipes and the Gemini key

Stop the app on your computer first. Then, **on your computer**, in the project folder. This replaces the recipes on the server:

```powershell
scp data/pp_recipes.db you@server:ai-recepie/data/
scp .env you@server:ai-recepie/
```

Back on the server, so that other users of the server cannot read them:

```bash
chmod 600 .env
chmod 700 data
```

From now on use only the server. The two copies do not sync.

## 3. Create the logins, before the app is reachable

One for each of you. Use the same name as on the People page, so the diary opens on the right person. The command asks for the password. The first build takes about five minutes.

```bash
docker compose build
docker compose run --rm backend python scripts/manage_users.py add YOUR-NAME
```

## 4. Start it, in one of three ways

The app itself listens only on `127.0.0.1:8080` of the server. Set `APP_PORT` in `.env` if 8080 is taken. HTTPS goes in front, because without it passwords could be read on the way. Logging in over plain HTTP does not work on purpose.

**A. A domain, and nothing else on ports 80 and 443.** Point the domain at the server, and add these lines to `.env`. The second makes every later `docker compose` command include HTTPS:

```
DOMAIN=recipes.example.com
COMPOSE_FILE=docker-compose.yml:docker-compose.https.yml
```

```bash
docker compose up -d
```

**B. A domain, and a web server that already runs there.** Start with `docker compose up -d` and forward the domain to the app. For nginx with a certificate:

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    client_max_body_size 8m;
    proxy_read_timeout 120s;
}
```

**C. No domain, or not on the public internet.** Install [Tailscale](https://tailscale.com) on the server and on your phones, then:

```bash
docker compose up -d
sudo tailscale serve --bg 8080
```

It prints an `https://` address that only your own devices can open.

## 5. Check it

- `docker compose ps` shows every service as running.
- The address opens the login page with a lock in the address bar.
- `http://your-server:8080` does not open.

## Later

| Task | Command |
|---|---|
| Update | `git pull && docker compose up -d --build` |
| Forgotten password | `docker compose run --rm backend python scripts/manage_users.py password NAME` |
| Block a login | `docker compose run --rm backend python scripts/manage_users.py remove NAME` |
| Problems | `docker compose logs --tail 50` |

**Backups.** Every night `data/backups/` gets a copy, and the last 14 are kept. They are on the same disk as the app, so download one now and then, from your computer:

```powershell
scp -r you@server:ai-recepie/data/backups ./data/
```

To go back to one:

```bash
docker compose stop backend backup
cp data/pp_recipes.db data/before-restore.db
cp data/backups/pp_recipes-2026-12-26.db data/pp_recipes.db
docker compose start backend backup
```

## On the home screen of a phone

Open the address on the phone and log in. It opens like an app, without the browser bar, and still needs a connection.

- **Android, Chrome:** menu ⋮, then "Add to home screen" or "Install app".
- **iPhone, Safari:** Share, then "Add to Home Screen". The app then asks for the login once more, because it does not share it with Safari.
