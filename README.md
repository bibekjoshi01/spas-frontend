# SPAS Frontend

Web client for SPAS — student performance and academic operations for colleges.
Covers attendance, rosters, assessments, academics, people, and reporting.

Built with React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, and Redux
Toolkit Query.

## Requirements

- Node.js 20.19+ (see `.nvmrc`)
- Yarn 1.22
- A running [SPAS backend](https://github.com/bibekjoshi01/ims-backend)

## Multi-tenancy

Every college is a subdomain, and the same slug addresses both halves of the
product — the app on `client1.<app-domain>` calls the API at
`client1.<api-domain>`. The slug is read from `window.location.hostname`, so
**you must browse a subdomain, not a bare host**, or the app will stop and say
no college was addressed.

Set `VITE_PUBLIC_APP_DOMAIN` to the bare frontend base hostname. For example,
`spas.kayobadger.com.np` is the frontend base and
`client1.spas.kayobadger.com.np` selects `client1`. The base itself is not a
tenant; foreign domains, nested tenant labels and reserved names are rejected.

Locally that means `http://client1.localhost:3000`, not `http://localhost:3000`.
`*.localhost` resolves to `127.0.0.1` in modern browsers with no `/etc/hosts`
entry. To skip subdomains entirely, set `VITE_TENANT_SLUG` or `VITE_API_URL` in
`.env`.

## Development

```bash
git clone https://github.com/bibekjoshi01/spas-frontend.git
cd spas-frontend
cp .env.example .env
yarn install
yarn dev
```

Open <http://client1.localhost:3000>, substituting a college slug your backend
knows about.

## Scripts

| Script           | Purpose                                   |
| ---------------- | ----------------------------------------- |
| `yarn dev`       | Dev server on port 3000                   |
| `yarn build`     | Typecheck, then build to `dist/`          |
| `yarn preview`   | Serve the production build locally        |
| `yarn typecheck` | TypeScript, no emit                       |
| `yarn lint`      | ESLint (`lint:fix` to autofix)            |
| `yarn format`    | Prettier write (`format:check` to verify) |
| `yarn verify`    | Typecheck + lint + format check           |

Husky runs typecheck and lint-staged on commit. Before push it requires
`yarn verify`, `yarn build`, and `yarn test:smoke` (session, student-status, and
real-HTTP deadline/refresh regressions). Browser QA requires Node 22+ and Chrome;
set `CHROME_BIN` to override the executable.

`yarn test:browser` runs the fixture browser suites, transport checks and
automated accessibility scans sequentially. `yarn test:workflow` runs the actual
app against a disposable local Django/PostgreSQL database, including a temporary
file-based email mailbox. Set `SPAS_BACKEND_DIR` if the backend is not the sibling
`spas-backend` directory. It refuses remote PostgreSQL and never migrates the
configured application database. `yarn verify:release` runs verification, build,
all browser suites, the academic workflow, and AI draft E2E checks.

`yarn audit` checks all dependencies; `yarn audit:runtime` checks the runtime
group. Build/CLI tools are development dependencies. The ExcelJS UUID override
retains its CommonJS v4 API; spreadsheet generation is covered by browser checks.
Automated accessibility scans supplement manual screen-reader, keyboard/zoom,
and real Safari/Android testing. They do not certify WCAG conformance.

`yarn test:session` runs synthetic Chrome checks for session validation, account
isolation, revoked access, and student CSV import. It verifies that returning
from the file picker preserves the pending preview, errors remain in the dialog,
and only an explicit import writes rows. Run with Node 22+ and Chrome; set
`CHROME_BIN` to override the browser executable.

`yarn test:loading` checks the first-paint and workspace loaders, responsive
light/dark skeletons, slow-request feedback, retained table data and unsaved input
through refresh/retry, access-denied clearing, reduced motion, and the eight-second
tenant-discovery timeout. Shared lists keep their last loaded rows readable after
temporary failures and pause row actions until a successful refresh.

## AI assignment drafting

When AI drafting is enabled and configured, teachers can open
**Assignments → Add assignment → Draft with AI** to generate
instructions, practice questions and suggested evaluation criteria, preview the
result and edit it before explicitly saving. The Gateway key stays on the backend.
See [assignment drafting](docs/assignment-drafts.md) for configuration and the
real frontend/Django/PostgreSQL browser check, `yarn test:assignment-drafts`.

## Student portal

Students enter `/student`. Phones have five bottom-navigation shortcuts: Home,
Subjects, Tasks, My Record, and Calendar. Section selection is stored in the URL
(`section=subjects`, `assignments`, or `record`); subject and assignment details
also support browser Back. Subject records separate attendance, marks, tasks,
and class details. Phones use personal record cards, while larger screens retain
tables. Primary controls and modal close buttons have 44px touch targets.

Student identities take precedence over cached staff flags in navigation,
permission hooks, and route guards. The portal reads student endpoints only;
the backend independently checks current login policy, tenant, linked identity,
enrollment ownership, and resource access. Academic data is not persisted to
local storage, and account changes/logout clear the server-data cache.

`yarn test:student-portal` exercises the real layout with local HTTP fixtures,
including mobile/tablet/desktop and both themes, long names, direct task access,
history pagination, account switches, revoked access, and staff-route rejection.
Backend ownership, private feedback, guessed IDs, foreign-tenant tokens and
resource downloads are covered separately by its PostgreSQL regression suite.

## Calendar PDF downloads

Open **Academic Calendar → Download calendar** and choose the months to include.
Selections remain selected while moving between BS years. The PDF uses three
month columns, Nepali month/year headings, and red weekend/holiday dates,
followed by working-day totals and saved event/holiday tables. It contains no
letterhead or invented exam schedule. Working days cover the selected months,
excluding weekends and active holidays; several holidays on one date count as
one closed day. Long tables continue onto additional pages.

Exports use the authorized staff or student calendar response and perform no
independent BS conversion. Nepali text uses the bundled SIL Open Font License
Noto Sans Devanagari font. Pages are rendered at print resolution to preserve
Nepali text shaping across devices; PDF text is not selectable.

## Deployment

For the current VPS setup, follow [Deploy frontend changes](docs/deployment.md):
build locally, upload with SCP, activate a release, verify it, and roll back if
needed. It also records the manual certificate renewal steps.

`yarn build` emits static files to `dist/`. Any static host works, with two
requirements:

1. **SPA fallback** — rewrite all unmatched paths to `/index.html`, or client
   routes will 404 on refresh.
2. **Wildcard DNS and TLS** for `*.<app-domain>`, so every college subdomain
   resolves and is served over HTTPS.

Set these build-time environment variables in your host (they are inlined at
build time, so a change needs a rebuild):

```
VITE_PUBLIC_APP_HTTP_SCHEME=https://
VITE_PUBLIC_APP_BASE_URL=kayobadger.com.np/api
VITE_PUBLIC_APP_API_VERSION=v1/internal
VITE_PUBLIC_APP_DOMAIN=spas.kayobadger.com.np
```

With this configuration, `client1.spas.kayobadger.com.np` calls
`https://client1.kayobadger.com.np/api/v1/internal/`. Tenant discovery calls the
public API at `https://kayobadger.com.np/api/v1/external/tenant-resolution`.
Set the backend's `FRONTEND_DOMAIN=spas.kayobadger.com.np` so its CORS rules
accept these frontend origins, while keeping its API domain suffix unchanged.
The frontend needs DNS and a certificate for both `spas.kayobadger.com.np` and
`*.spas.kayobadger.com.np`; a `*.kayobadger.com.np` certificate does not cover the
extra tenant label. The same built `dist/` directory serves every frontend host.

`yarn test:tenant` verifies base/tenant resolution, tenant switching, public API
discovery, development overrides, and hostname isolation without a browser.

Leave `VITE_API_URL` and `VITE_TENANT_SLUG` unset — they are local overrides
that would pin production to a single college.

`vercel.json` already configures the SPA rewrite, security headers, and
immutable caching for hashed assets. On Vercel, add the wildcard domain and the
environment variables above, and deploys work as-is.
