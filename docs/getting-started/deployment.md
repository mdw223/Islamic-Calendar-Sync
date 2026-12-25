# Deployment Guide: Contabo VPS Backend + GitHub Pages Frontend + Namecheap Domain

Production now runs the frontend on Vercel and the API, Postgres, and Redis on Render. The GitHub workflows that published a GHCR image and deployed to the Contabo VPS are retired. The rest of this file is the old VPS path.

This guide walks you through hosting:

- Backend API on a **Contabo VPS** (Docker containers)
- Frontend on **GitHub Pages** using **`actions/deploy-pages`**
- Custom domain from **Namecheap** (no `github.io` URL in normal usage)

The examples below use:

- Frontend source in `app/` (Vite build)
- Backend source in `api/`
- Domain: `yourdomain.com`
- Frontend URL: `https://www.yourdomain.com`
- API URL: `https://api.yourdomain.com`

---

## 1) Target architecture

- `api.yourdomain.com` -> Contabo VPS public IP -> **host nginx** (edge) -> API container on `127.0.0.1:3000`
- `www.yourdomain.com` -> GitHub Pages
- Frontend calls backend at `https://api.yourdomain.com/api/...` (see `VITE_API_BASE_URL`)

On the shared Contabo VPS, see `/root/docs/vps-edge-proxy.md` and `deploy/nginx/api.islamiccalendarsync.com.conf`.

This separates static hosting (cheap and simple) from backend runtime (VPS control).

---

## 2) Prerequisites

- A Contabo VPS (Ubuntu 22.04 or 24.04 recommended)
- A Namecheap domain
- GitHub repository (this project)
- Docker and Docker Compose files working locally
- Ability to edit DNS in Namecheap

---

## 3) Namecheap DNS setup

In Namecheap -> Domain List -> Manage -> Advanced DNS, create these records:

1. **Frontend subdomain (GitHub Pages)**
   - Type: `CNAME`
   - Host: `www`
   - Value: `<your-github-username>.github.io`
   - TTL: Automatic

2. **Backend API subdomain (Contabo VPS)**
   - Type: `A Record`
   - Host: `api`
   - Value: `<your-contabo-vps-public-ip>`
   - TTL: Automatic

If you also want root domain (`yourdomain.com`) to show frontend, add:

- Type: `A Record`
- Host: `@`
- Value: GitHub Pages IPs (from GitHub docs)

Then point GitHub Pages custom domain to root domain instead of `www`.

---

## 4) Prepare backend for VPS-only deployment

The repo is configured for split hosting:

- **Current (Contabo shared VPS):** `compose.prod.yml` runs `api`, `database`, and `redis`. The Compose `proxy` service is **commented out**; host nginx terminates TLS (see `deploy/nginx/` and `/root/docs/vps-edge-proxy.md`).
- **Legacy (dedicated / single-project VPS):** uncomment `proxy` in `compose.prod.yml` so Docker nginx uses `proxy/nginx.prod.https.template` on 80/443.
- `proxy/nginx.conf` is still used by `compose.yml` for local full-stack dev (React + API behind one port).

### 4.1 CORS for GitHub Pages domain

The API supports explicit CORS allowlisting via `CORS_ALLOWED_ORIGINS` and enables credentials (`Access-Control-Allow-Credentials: true`) for cookie-based auth.

Set `CORS_ALLOWED_ORIGINS` in `.env.prod` as a comma-separated list:

- `https://www.yourdomain.com`
- optionally `https://yourdomain.com` (if root serves frontend)
- **IMPORTANT: Also include your API domain** (e.g., `https://api.yourdomain.com`) if using magic link confirmation pages

Example:

```env
CORS_ALLOWED_ORIGINS=https://www.yourdomain.com,https://yourdomain.com,https://api.yourdomain.com
```

This is read by `api/src/config.js` and applied in `api/src/index.js` using the Express `cors` middleware.

> **Note on Magic Link Confirmation Pages:** The magic link flow uses a two-step verification (GET shows confirmation page, POST consumes token). The confirmation page is served from the API domain and submits a form back to the API. If the API domain is not in `CORS_ALLOWED_ORIGINS`, the POST request will fail with a CORS error. Always include your API domain when using magic link authentication.

### 4.2 Cookie Domain for Cross-Subdomain Auth

When using split hosting (frontend on `www.yourdomain.com`, API on `api.yourdomain.com`), the auth cookie must be shared across both subdomains. Set `COOKIE_DOMAIN` to your root domain with a leading dot:

```env
COOKIE_DOMAIN=.yourdomain.com
```

This allows the cookie to be:
- Set by the API domain during login
- Sent by the browser when accessing the frontend domain
- Visible in DevTools regardless of which subdomain you're viewing

Without this, the cookie is scoped only to the domain that set it (the API), making it invisible when viewing the frontend in DevTools and potentially causing authentication issues.

---

## 5) Contabo VPS initial server setup

SSH into your VPS:

```bash
ssh root@<vps-ip>
```

Install system updates and tooling:

```bash
apt update && apt upgrade -y
```

Install Docker Engine + Docker Compose plugin (official Docker docs method).

#### docker-compose-plugin isn't in Ubuntu's default repos — it comes from Docker's official repo.

#### Add Docker's official repo first

```bash
apt-get install -y ca-certificates curl gnupg
install -m 0755 -d /etc/apt/keyrings
curl -fsSL https://download.docker.com/linux/ubuntu/gpg | gpg --dearmor -o /etc/apt/keyrings/docker.gpg
chmod a+r /etc/apt/keyrings/docker.gpg
```

```bash
echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/docker.gpg] https://download.docker.com/linux/ubuntu noble stable" | tee /etc/apt/sources.list.d/docker.list > /dev/null

apt-get update
apt-get install -y docker-ce docker-ce-cli containerd.io docker-compose-plugin
```

Create and secure firewall:

```bash
ufw allow OpenSSH
ufw allow 80
ufw allow 443
ufw --force enable
```

---

## 6) Deploy backend containers on VPS

### 6.1 Clone repo and set production env

If your repository is private, the VPS needs credentials for future `git pull` operations. A deploy key is the safest simple option (repo-scoped, revocable, no PAT stored on server):

1. Remove any old deploy key files (if migrating from a different repo):

   ```bash
   rm -f ~/.ssh/IslamicCalendarSync_deploy ~/.ssh/IslamicCalendarSync_deploy.pub
   ```

2. Generate a new dedicated SSH key pair on the VPS:

   ```bash
   ssh-keygen -t ed25519 -C "vps-deploy" -f ~/.ssh/id_ed25519_vps_deploy
   # Press Enter twice (no passphrase)
   ```

3. Copy the public key:

   ```bash
   cat ~/.ssh/id_ed25519_vps_deploy.pub
   ```

4. In your GitHub repo settings (Settings → Deploy keys), add that public key:
   - Title: `VPS Deploy`
   - Check "Allow write access" if the VPS needs to push

5. Configure SSH on the VPS to use that key (`~/.ssh/config`):

   ```sshconfig
   Host github-vps
       HostName github.com
       User git
       IdentityFile ~/.ssh/id_ed25519_vps_deploy
       IdentitiesOnly yes
   ```

6. Update your Git remote to use the SSH host alias:

   ```bash
   git remote set-url origin git@github-vps:<your-org-or-user>/<your-repo>.git
   ```

7. Test the connection:
   ```bash
   ssh -T git@github-vps
   git fetch origin
   ```

After this, `git pull` and `git push` work on the VPS without logging into your GitHub account on the server.

```bash
git clone git@github.com:<your-org-or-user>/<your-repo>.git .
```

Create `.env.prod` with all production variables used by API and Postgres, plus:

### Generate all production variables:

```bash
echo "API_SECRET=$(openssl rand -hex 32)"
echo "JWT_SECRET=$(openssl rand -hex 32)"
echo "SESSION_SECRET=$(openssl rand -hex 32)"
echo "POSTGRES_PASSWORD=$(openssl rand -base64 32 | tr -d '\n')"
```

- `API_DOMAIN=api.yourdomain.com` (must match the public API hostname and the Namecheap `A` record for `api`; used by Nginx `server_name` and TLS paths).
- `CORS_ALLOWED_ORIGINS=https://www.yourdomain.com,https://yourdomain.com` (second origin optional if you do not serve the frontend from root).
- `API_PUBLIC_URL=https://api.yourdomain.com` (required for split hosting; used for magic links and OAuth callback generation. When frontend and API are on different domains, this ensures server-generated links point to the API, not the static frontend).
- SMTP for authentication and contact emails (Purelymail example):
  - `SMTP_HOST=smtp.purelymail.com`
  - `SMTP_PORT=465`
  - `SMTP_SECURE=true`
  - `SMTP_USER=<your-smtp-username>`
  - `SMTP_PASS=<your-smtp-password>`
  - `SMTP_FROM=contact@yourdomain.com`
- Contact form settings:
  - `CONTACT_TO_EMAIL=contact@yourdomain.com`
  - `CONTACT_DAILY_LIMIT_PER_EMAIL=1`
  - `CONTACT_IP_RATE_LIMIT_MAX=5`

If your provider requires STARTTLS instead of implicit TLS, set `SMTP_PORT=587` and `SMTP_SECURE=false`.

Do not commit `.env.prod`. Ensure `.env*` is in `.gitignore` (except `.env.example`).
If `.env.example` was already ignored previously, force-add once: `git add -f .env.example`

### 6.2 Use production compose

On the VPS, from the project root, start the backend stack with:

```bash
docker compose -f compose.prod.yml up -d --build
```

Verify:

```bash
docker compose -f compose.prod.yml ps
docker compose -f compose.prod.yml logs -f api
```

---

## 7) Enable HTTPS for the API (`api.yourdomain.com`)

### Current (Contabo shared VPS — host nginx)

On this Contabo box, **host nginx** owns 80/443 and proxies `api.islamiccalendarsync.com` → `127.0.0.1:3000` with the `/api` rewrite. Do not start the Compose `proxy` service here.

1. Ensure API is published: `127.0.0.1:3000:3000` in `compose.prod.yml`.
2. Install or refresh the site file from the repo:

```bash
sudo cp deploy/nginx/api.islamiccalendarsync.com.conf \
  /etc/nginx/sites-available/api.islamiccalendarsync.com
sudo ln -sf /etc/nginx/sites-available/api.islamiccalendarsync.com \
  /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

3. Certs: existing Let’s Encrypt under `/etc/letsencrypt/live/api.islamiccalendarsync.com/`. Renewals: reload **host** nginx (`sudo systemctl reload nginx`), not a Docker proxy.
4. Full operator notes: `/root/docs/vps-edge-proxy.md`.

GitHub Pages still provides HTTPS for the frontend (section 10).

---

### Legacy (dedicated VPS — TLS inside Docker nginx)

> Kept for moving this project alone to a VPS where the stack owns 80/443. Uncomment `proxy` in `compose.prod.yml` first.

TLS is terminated **inside the Nginx container** (`proxy` service). GitHub Pages already provides HTTPS for the frontend once you set a custom domain and enable **Enforce HTTPS** (see section 10).

#### 7.1 What each system does

| System          | Role for HTTPS                                                                                                                                                                                        |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Namecheap**   | DNS only: `api` → VPS IP. No API certificate here.                                                                                                                                                    |
| **Contabo VPS** | Hosts Docker; Nginx serves port **80** (ACME + HTTP or redirect) and **443** (API over TLS). Let’s Encrypt files live on the host at `/etc/letsencrypt` and are mounted read-only into the container. |
| **GitHub**      | Issues and renews TLS for `www.yourdomain.com` on Pages.                                                                                                                                              |

#### 7.2 How the repo behaves

`compose.prod.yml` mounts `proxy/nginx.prod.https.template` directly as Nginx's active config template. This means the proxy expects certificate files to already exist at `/etc/letsencrypt/live/${API_DOMAIN}/...` when it starts.

#### 7.3 Prerequisites before requesting a cert

1. Namecheap **A** record for `api` points to the VPS public IP (section 3).
2. Firewall allows **80** and **443** (section 5).
3. Stop anything already using ports 80/443 on the host while issuing the first cert (for example, stop the proxy container or any host web server).

4. `.env.prod` includes `API_DOMAIN=api.yourdomain.com` (same hostname you pass to Certbot).

#### 7.4 Install Certbot on the VPS (host)

```bash
apt install -y certbot
```

#### 7.5 Issue a certificate (standalone, first-time setup)

For first-time issuance, use standalone mode on the VPS host:

```bash
certbot certonly --standalone -d api.yourdomain.com
```

Follow the prompts (email, agree to terms). Certbot writes certificates under `/etc/letsencrypt` on the host (default).

Then start or restart the production stack:

```bash
docker compose -f compose.prod.yml up -d --build
```

Verify:

```bash
curl -sI https://api.yourdomain.com/api/health   # or your health path
```

#### 7.6 Renewal

Certbot installs a **systemd** timer on Ubuntu (`certbot.timer`). With standalone renewals, port 80 must be free during challenge validation.

After renewal, reload Nginx in the container so it picks up renewed files (same paths):

```bash
cd IslamicCalendarSync
docker compose -f compose.prod.yml exec proxy nginx -s reload
```

Optional: add a deploy hook that temporarily stops/starts the proxy around renewals and then runs `nginx -s reload` (see Certbot deploy-hook documentation).

#### 7.7 Frontend (GitHub Pages) HTTPS

No VPS change required for the SPA certificate. In GitHub: **Settings → Pages → Custom domain** set to `www.yourdomain.com`, wait for verification, then enable **Enforce HTTPS** (section 10).

#### 7.8 Build-time API URL

Set repository secret `VITE_API_BASE_URL` to `https://api.yourdomain.com/api` (must include `/api`) so the Pages build talks to the API over HTTPS (section 8).

---

## 8) Configure frontend to use VPS API URL

The SPA uses `VITE_API_BASE_URL` in `app/src/util/HttpClient.js`. The value must include the **`/api` path** so it matches Nginx and your existing API routes (e.g. `/api/users/me` is rewritten to `/users/me` upstream).

- Example: `VITE_API_BASE_URL=https://api.yourdomain.com/api`

For GitHub Actions, store the same value as a repository **secret** named `VITE_API_BASE_URL`.

---

## 9) GitHub Pages setup (actions/deploy-pages method)

In GitHub repo:

1. Settings -> Pages
2. Build and deployment -> Source = **GitHub Actions**

Create workflow file:

`/.github/workflows/deploy-frontend-pages.yml`

```yaml
name: Deploy Frontend to GitHub Pages

on:
  push:
    branches: ["main"]
    paths:
      - "app/**"
      - ".github/workflows/deploy-frontend-pages.yml"
  workflow_dispatch:

permissions:
  contents: read
  pages: write
  id-token: write

concurrency:
  group: "pages"
  cancel-in-progress: true

jobs:
  build:
    runs-on: ubuntu-latest
    defaults:
      run:
        working-directory: app
    steps:
      - name: Checkout
        uses: actions/checkout@v4

      - name: Setup Node
        uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: npm
          cache-dependency-path: app/package-lock.json

      - name: Install dependencies
        run: npm ci

      - name: Build frontend
        env:
          VITE_API_BASE_URL: ${{ secrets.VITE_API_BASE_URL }}
        run: npm run build

      - name: Configure Pages
        uses: actions/configure-pages@v5

      - name: Upload artifact
        uses: actions/upload-pages-artifact@v3
        with:
          path: app/dist

  deploy:
    environment:
      name: github-pages
      url: ${{ steps.deployment.outputs.page_url }}
    runs-on: ubuntu-latest
    needs: build
    steps:
      - name: Deploy to GitHub Pages
        id: deployment
        uses: actions/deploy-pages@v4
```

Commit and push.  
After workflow success, your site is live on GitHub Pages.

---

## 10) Connect custom domain in GitHub Pages

In GitHub:

1. Settings -> Pages -> Custom domain
2. Enter: `www.yourdomain.com`
3. Save and wait for DNS verification
4. Enable "Enforce HTTPS" once available

Optional `CNAME` file in frontend build source (app/public/CNAME):

- Content: `www.yourdomain.com`

GitHub Pages may create/manage this automatically after custom domain is set.  
After this, you can access the frontend at `https://www.yourdomain.com` and the API at `https://api.yourdomain.com/api/...`.

---

## 11) Production checks

Run these checks after deployment:

1. `https://www.yourdomain.com` loads frontend
2. Frontend API calls target `https://api.yourdomain.com/api/...` (build-time `VITE_API_BASE_URL` includes `/api`)
3. API health endpoint responds
4. Browser shows valid HTTPS cert for both subdomains
5. No CORS errors in browser console
6. Backend logs show normal traffic and no crash loops

---

## 12) Ongoing operations

- Keep VPS patched (`apt upgrade`)
- Back up Postgres data and test restore
- Keep `.env.prod` and secrets out of git
- Monitor container health and disk usage
- Rotate credentials and API keys periodically

---

## 13) Troubleshooting quick guide

- **GitHub Pages deploy succeeds but blank app**  
  Usually wrong asset base path or missing environment variable at build time.

- **Frontend cannot reach API**  
  Check DNS (`api` record), firewall (`80/443`), reverse proxy, and API port binding.

- **CORS blocked**  
  Backend must allow exact frontend origin and credentials policy.

- **HTTPS not available on Pages custom domain**  
  Wait for DNS propagation and certificate provisioning; can take time.

- **Nginx exits on startup (certificate file not found)**  
  Ensure `API_DOMAIN` in `.env.prod` matches the Certbot `-d` name and certificate files exist under `/etc/letsencrypt/live/<that-hostname>/` before starting `proxy`.

- **Certbot fails with connection / timeout**  
  Confirm port 80 is open on the VPS, DNS for `api` resolves to this server, and `docker compose ... ps` shows `proxy` listening.

- **Backend 502/504 via proxy**  
  API container unhealthy or wrong upstream in Nginx.

---

## 14) Debugging: Managing local changes on VPS

When debugging production issues, you may edit files directly on the VPS. To sync back with origin/main after debugging:

```bash
cd /root/IslamicCalendarSync

# Stash any local changes (debug code, temporary fixes)
git stash

# Pull the latest from origin/main
git pull origin main

# If there are conflicts, reset to match origin exactly:
git reset --hard origin/main

# Rebuild and restart the API (force no-cache to ensure fresh build)
docker compose -f compose.prod.yml build --no-cache api
docker compose -f compose.prod.yml up -d api

# Verify it's running
docker logs api_service_prod --tail 10
```

**Note:** Direct edits on the VPS are for debugging only. Always commit final fixes to the repository and push to origin/main.

---

## 15) Backend CI/CD (GitHub Actions → VPS)

`.github/workflows/deploy-vps.yml` is retired. Render deploys the API from this repository. The notes below are historical.

### Two different SSH keys (do not mix them up)

| Direction | Purpose | Private key lives in | Public key lives in |
|-----------|---------|----------------------|---------------------|
| **VPS → GitHub** | `git pull` on the server (section 6.1) | VPS: `~/.ssh/id_ed25519_vps_deploy` | GitHub: **Deploy keys** |
| **GitHub Actions → VPS** | CI deploy over SSH | GitHub secret `VPS_SSH_KEY` | VPS: `~/.ssh/authorized_keys` |

`ssh: unable to authenticate, attempted methods [none publickey]` means the **Actions → VPS** pair is missing or wrong—not the deploy key from section 6.1.

### One-time setup: Actions → VPS key

**1. On your laptop** (not on the VPS), generate a dedicated key with no passphrase:

```bash
ssh-keygen -t ed25519 -C "github-actions-deploy" -f ~/.ssh/github_actions_vps -N ""
```

**2. On the VPS**, install the **public** key for the user Actions will log in as (often `root`, or your deploy user):

```bash
# As the target user (example: root)
mkdir -p ~/.ssh && chmod 700 ~/.ssh
echo 'PASTE_CONTENT_OF_github_actions_vps.pub' >> ~/.ssh/authorized_keys
chmod 600 ~/.ssh/authorized_keys
```

Or from your laptop:

```bash
ssh-copy-id -i ~/.ssh/github_actions_vps.pub root@<vps-ip>
```

**3. Verify locally** before touching GitHub:

```bash
ssh -i ~/.ssh/github_actions_vps -o IdentitiesOnly=yes root@<vps-ip> 'echo ok'
```

**4. GitHub repository secrets** (Settings → Secrets and variables → Actions):

| Secret | Example / notes |
|--------|-----------------|
| `VPS_HOST` | VPS public IP or `api.yourdomain.com` |
| `VPS_USER` | Same user as step 2 (`root` or deploy user) |
| `VPS_DEPLOY_PATH` | Absolute path to the cloned repo on the VPS, e.g. `/root/Islamic-Calendar-Sync` |
| `VPS_SSH_KEY` | **Entire private key file**, including `-----BEGIN OPENSSH PRIVATE KEY-----` / `-----END ...-----` |

To copy the private key for the secret:

```bash
cat ~/.ssh/github_actions_vps
```

Paste into `VPS_SSH_KEY` as-is (multiline is supported). Do **not** paste the `.pub` file or the VPS deploy key from section 6.1.

**5. Re-run** the workflow (Actions → Deploy to VPS → Run workflow).

### Troubleshooting

- **Still publickey failed:** `VPS_USER` does not match the account that owns `authorized_keys`, or the wrong key is in the secret.
- **Host key / connection refused:** Check `VPS_HOST`, firewall (`ufw allow OpenSSH`), and that SSH listens on port 22 (or set `port` in the workflow if you use a custom port).
- **`git pull` fails inside the job:** SSH from Actions worked; fix the **VPS → GitHub** deploy key (section 6.1), not `VPS_SSH_KEY`.
- **Temporary debug:** that workflow is retired. Do not restore `deploy-vps.yml` for a debug run.
