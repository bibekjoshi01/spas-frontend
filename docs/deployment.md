# Deploy frontend changes

Build on your Mac, upload the static files, and switch the server to the new
release. One build serves all colleges.

- Frontend base: <https://spas.kayobadger.com.np>
- College frontend: `https://<client>.spas.kayobadger.com.np`
- College API: `https://<client>.kayobadger.com.np/api/v1/internal/`
- Control panel: <https://kayobadger.com.np/dashboard>
- Server: `finora@200.234.39.3`
- Deployment directory: `/var/www/projects/spas-frontend`

The steps below update an already configured server. DNS, Nginx, the certificate,
and the backend remain in place. A frontend-only release needs no database
migration or backend restart.

## 1. Check and build locally

Run from the frontend repository on your Mac, after finishing your code changes:

```bash
cd "/Users/bibekjoshi01/Drive X/Kayo-Badger/spas-system/spas-frontend"
nvm use
yarn install --frozen-lockfile --production=false
yarn verify
yarn test:smoke
```

Stop if any command fails. `nvm use` selects the version in `.nvmrc`;
the smoke checks also require Chrome. Run the relevant feature browser tests for
the code you changed. For a broader release check, use `yarn verify:release`
instead; its workflow tests require the local backend and PostgreSQL described
in the [README](../README.md#scripts).

Build with the production settings below. Keep these assignments with the build
command so local development settings cannot override the deployment:

```bash
env \
  VITE_PUBLIC_APP_HTTP_SCHEME=https:// \
  VITE_PUBLIC_APP_BASE_URL=kayobadger.com.np/api \
  VITE_PUBLIC_APP_API_VERSION=v1/internal \
  VITE_PUBLIC_APP_DOMAIN=spas.kayobadger.com.np \
  VITE_API_URL= \
  VITE_TENANT_SLUG= \
  yarn build
```

The output is `dist/`. Empty `VITE_API_URL` and `VITE_TENANT_SLUG` keep the build
from being pinned to one college. Do not put `https://` in
`VITE_PUBLIC_APP_BASE_URL`; the scheme is configured separately.

These values are [embedded by Vite at build time](https://vite.dev/guide/env-and-mode.html).
Changing a server environment file cannot change an uploaded frontend bundle;
rebuild and upload it instead. All `VITE_` values are public browser code, so
keep credentials on the backend.

## 2. Package and upload from your Mac

Run only after the production build succeeds:

```bash
COPYFILE_DISABLE=1 tar -czf /tmp/spas-frontend.tar.gz -C dist .
scp /tmp/spas-frontend.tar.gz finora@200.234.39.3:/tmp/spas-frontend.tar.gz
```

The archive contains the **contents** of `dist/`, with `index.html` at its root.
Only the build is uploaded; the server does not need Node.js, Yarn, source files,
or `node_modules` to serve it. Complete one deployment before uploading another
archive with the same name.

## 3. Activate the release on the server

Connect from your Mac:

```bash
ssh finora@200.234.39.3
```

The existing Nginx configuration must serve:

- `/` from `/var/www/projects/spas-frontend/current`, with an `index.html`
  fallback for browser routes such as `/login`.
- `/assets/` from `/var/www/projects/spas-frontend/shared/assets/`.
- HTML with `Cache-Control: no-cache`; hashed assets may use immutable caching.

You can inspect the active configuration with `sudo nginx -T`. If it serves
files directly from a different directory, align it with the release layout
above before using this procedure. `current` must be a symlink, not a directory.

Paste this block into the server terminal:

```bash
(
  set -eu

  SPAS_DEPLOY_DIR=/var/www/projects/spas-frontend
  test -L "$SPAS_DEPLOY_DIR/current"
  test -f "$SPAS_DEPLOY_DIR/current/index.html"
  test -f /tmp/spas-frontend.tar.gz

  mkdir -p "$SPAS_DEPLOY_DIR/releases" "$SPAS_DEPLOY_DIR/shared/assets"
  SPAS_RELEASE_DIR=$(mktemp -d "$SPAS_DEPLOY_DIR/releases/$(date -u +%Y%m%dT%H%M%SZ).XXXXXX")
  tar -xzf /tmp/spas-frontend.tar.gz -C "$SPAS_RELEASE_DIR"
  test -s "$SPAS_RELEASE_DIR/index.html"
  test -d "$SPAS_RELEASE_DIR/assets"
  chmod -R a+rX "$SPAS_RELEASE_DIR"

  # Publish the new assets before switching HTML. Keep older hashed assets.
  cp -R "$SPAS_RELEASE_DIR/assets/." "$SPAS_DEPLOY_DIR/shared/assets/"
  chmod -R a+rX "$SPAS_DEPLOY_DIR/shared/assets"

  SPAS_RELEASE_NAME=$(basename "$SPAS_RELEASE_DIR")
  SPAS_PREVIOUS_DIR=$(readlink -f "$SPAS_DEPLOY_DIR/current")
  ln -s "$SPAS_PREVIOUS_DIR" "$SPAS_DEPLOY_DIR/previous.$SPAS_RELEASE_NAME"
  mv -Tf "$SPAS_DEPLOY_DIR/previous.$SPAS_RELEASE_NAME" "$SPAS_DEPLOY_DIR/previous"

  # Atomically switch new requests to the completed release.
  ln -s "$SPAS_RELEASE_DIR" "$SPAS_DEPLOY_DIR/current.$SPAS_RELEASE_NAME"
  mv -Tf "$SPAS_DEPLOY_DIR/current.$SPAS_RELEASE_NAME" "$SPAS_DEPLOY_DIR/current"
  readlink -f "$SPAS_DEPLOY_DIR/current"
)
```

Stop and investigate any error before continuing. Run this as `finora`, with
write access to the deployment directory; Nginx needs read/traverse access.
Do not solve permission errors with `chmod 777`.

The release switch does **not** require an Nginx reload. If you also edited its
configuration, validate and reload separately:

```bash
sudo nginx -t && sudo systemctl reload nginx
```

## 4. Verify the deployed application

Replace `client1` below with a college that exists in the control panel:

```bash
curl -I https://spas.kayobadger.com.np/
curl -I https://client1.spas.kayobadger.com.np/login
curl -fsS 'https://kayobadger.com.np/api/v1/external/tenant-resolution?subdomain=client1'
```

Both frontend requests should return `200`, with HTML set to `no-cache`.
The tenant lookup should return `{"exists":true}` for an active registered
college. An unregistered example slug returns `false`.

In your browser:

1. Open the college's `/login` page and refresh it directly.
2. Log in and check the feature you changed, including its save/error behavior.
3. Check the mobile layout and browser Console/Network for errors.
4. Confirm API requests go to `<client>.kayobadger.com.np`, using the same
   college slug as the frontend hostname.

The base frontend hostname shows college-address guidance; it is not a college
login. Creating a college still happens in the backend control panel. A new
college does not need a separate frontend build or certificate when wildcard
DNS and TLS are configured.

## Roll back a frontend release

On the server, switch back to the release saved as `previous`:

```bash
(
  set -eu

  SPAS_DEPLOY_DIR=/var/www/projects/spas-frontend
  SPAS_ROLLBACK_DIR=$(readlink -f "$SPAS_DEPLOY_DIR/previous")
  test -s "$SPAS_ROLLBACK_DIR/index.html"
  SPAS_ROLLBACK_LINK="$SPAS_DEPLOY_DIR/current.rollback.$(date -u +%Y%m%dT%H%M%SZ).$$"
  ln -s "$SPAS_ROLLBACK_DIR" "$SPAS_ROLLBACK_LINK"
  mv -Tf "$SPAS_ROLLBACK_LINK" "$SPAS_DEPLOY_DIR/current"
  readlink -f "$SPAS_DEPLOY_DIR/current"
)
```

Repeat the browser checks. This restores frontend files only; backend API
compatibility must still match the selected release.

Keep the current and previous release directories. Keep older shared hashed
assets too: already open tabs may still request them. Do not clear
`shared/assets/` during routine deployments.

## Troubleshooting and certificate maintenance

- **Old UI:** refresh the page and check the `current` symlink. HTML must not
  have long-lived caching. If Cloudflare has a custom HTML cache rule, bypass it
  or purge the cached HTML after a deployment.
- **Blank page or missing JS/CSS:** check the browser's asset request URLs and
  confirm Nginx's `/assets/` location points at `shared/assets/`.
- **Refreshing `/login` returns 404:** restore the SPA fallback
  `try_files $uri $uri/ /index.html;` in the frontend's Nginx server block.
- **College not found:** check the slug and active client in the control panel;
  uploading the frontend does not create tenants.
- **CORS errors:** the backend must use
  `FRONTEND_DOMAIN=spas.kayobadger.com.np` and allow the frontend origins. Its
  tenant API suffix remains `kayobadger.com.np`.
- **Server errors:** inspect `/var/log/nginx/error.log`, or the custom frontend
  error log configured in Nginx. API errors require backend service logs.

The certificate covers `spas.kayobadger.com.np` and
`*.spas.kayobadger.com.np`. Its files are:

```text
/etc/letsencrypt/live/spas.kayobadger.com.np/fullchain.pem
/etc/letsencrypt/live/spas.kayobadger.com.np/privkey.pem
```

The certificate issued on December 8, 2026 expires on **March 8, 2027**. Check
the current expiry with `sudo certbot certificates`. Renewal is separate from
deploying frontend code: [manual DNS certificates do not renew automatically
without an authentication hook](https://eff-certbot.readthedocs.io/en/stable/using.html#manual).
Before expiry, rerun on the server:

```bash
sudo certbot certonly \
  --manual --preferred-challenges dns \
  --cert-name spas.kayobadger.com.np \
  -d spas.kayobadger.com.np \
  -d '*.spas.kayobadger.com.np'
```

Add each requested TXT value in Cloudflare at `_acme-challenge.spas` within the
`kayobadger.com.np` zone. If Certbot asks for two values at the same name, keep
both until validation finishes. Use the values from the current attempt and
verify propagation before pressing Enter:

```bash
dig @1.1.1.1 TXT _acme-challenge.spas.kayobadger.com.np +short
dig @8.8.8.8 TXT _acme-challenge.spas.kayobadger.com.np +short
```

After successful renewal, run `sudo nginx -t && sudo systemctl reload nginx`.
Routine frontend releases do not require a new certificate.
