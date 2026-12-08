import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"
import ts from "typescript"

const source = readFileSync(
  new URL("../src/lib/utils/tenant.ts", import.meta.url),
  "utf8"
).replaceAll("import.meta.env", "__testEnv")
const { outputText } = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2023,
  },
})

function load(url, env = {}, fetch = undefined) {
  const context = {
    exports: {},
    __testEnv: env,
    window: { location: new URL(url) },
    URL,
    AbortSignal,
    fetch,
  }
  vm.runInNewContext(outputText, context)
  return context.exports
}

const production = {
  VITE_PUBLIC_APP_DOMAIN: "spas.kayobadger.com.np",
  VITE_PUBLIC_APP_HTTP_SCHEME: "https://",
  VITE_PUBLIC_APP_BASE_URL: "kayobadger.com.np/api",
  VITE_PUBLIC_APP_API_VERSION: "v1/internal",
}

test("the configured frontend base is not a tenant", () => {
  const app = load("https://spas.kayobadger.com.np/", production)
  assert.equal(app.getTenantSlug(), null)
  assert.equal(app.isMissingTenant(), true)
  assert.equal(app.getPlatformAppUrl(), "https://spas.kayobadger.com.np/")
  assert.equal(
    app.urlForTenant("client1"),
    "https://client1.spas.kayobadger.com.np/"
  )
})

test("a tenant frontend calls the matching tenant on the backend domain", () => {
  const app = load("https://client1.spas.kayobadger.com.np/login", production)
  assert.equal(app.getTenantSlug(), "client1")
  assert.equal(app.isMissingTenant(), false)
  assert.equal(
    app.getApiUrl(),
    "https://client1.kayobadger.com.np/api/v1/internal/"
  )
  assert.equal(app.getPlatformAppUrl(), "https://spas.kayobadger.com.np/")
  assert.equal(
    app.urlForTenant("client2"),
    "https://client2.spas.kayobadger.com.np/"
  )
})

test("foreign, nested, reserved and malformed hosts cannot select a tenant", () => {
  const app = load("https://spas.kayobadger.com.np/", production)
  for (const host of [
    "kayobadger.com.np",
    "client1.kayobadger.com.np",
    "client1.spas.kayobadger.com.np.evil.test",
    "client1.evilspas.kayobadger.com.np",
    "extra.client1.spas.kayobadger.com.np",
    "admin.spas.kayobadger.com.np",
    "-client.spas.kayobadger.com.np",
    "127.0.0.1",
    "[::1]",
  ]) {
    assert.equal(app.getTenantSlug(host), null, host)
  }
})

test("DNS capitalization and trailing dots do not change the tenant", () => {
  const app = load("https://spas.kayobadger.com.np/", {
    ...production,
    VITE_PUBLIC_APP_DOMAIN: " SPAS.KAYOBADGER.COM.NP. ",
  })
  assert.equal(app.getTenantSlug("CLIENT1.SPAS.KAYOBADGER.COM.NP."), "client1")
  assert.equal(app.getTenantSlug("SPAS.KAYOBADGER.COM.NP."), null)
})

test("localhost development and tenant switches preserve their port", () => {
  for (const env of [{}, { VITE_PUBLIC_APP_DOMAIN: "localhost" }]) {
    const app = load("http://client1.localhost:3000/", env)
    assert.equal(app.getTenantSlug(), "client1")
    assert.equal(app.getTenantSlug("localhost"), null)
    assert.equal(
      app.getApiUrl(),
      "http://client1.localhost:8000/api/v1/internal/"
    )
    assert.equal(app.getPlatformAppUrl(), "http://localhost:3000/")
    assert.equal(app.urlForTenant("client2"), "http://client2.localhost:3000/")
  }
})

test("explicit development API overrides still work", () => {
  const app = load("http://localhost:3000/", {
    VITE_API_URL: "http://demo.localhost:8000/api/v1/internal/",
  })
  assert.equal(app.isMissingTenant(), false)
  assert.equal(app.getApiUrl(), "http://demo.localhost:8000/api/v1/internal/")
})

test("tenant discovery uses the public backend and the resolved slug", async () => {
  let requested
  const app = load(
    "https://client1.spas.kayobadger.com.np/",
    production,
    async (url) => {
      requested = new URL(url)
      return { ok: true, json: async () => ({ exists: true }) }
    }
  )
  assert.equal(await app.tenantExists(), true)
  assert.equal(requested.origin, "https://kayobadger.com.np")
  assert.equal(requested.pathname, "/api/v1/external/tenant-resolution")
  assert.equal(requested.searchParams.get("subdomain"), "client1")
})

test("the frontend base does not call tenant discovery", async () => {
  const app = load("https://spas.kayobadger.com.np/", production, () => {
    assert.fail("A bare frontend base must not resolve a tenant")
  })
  assert.equal(await app.tenantExists(), null)
})
