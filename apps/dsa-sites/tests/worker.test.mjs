import assert from "node:assert/strict";
import test from "node:test";

const workerUrl = new URL("../dist/server/index.js", import.meta.url);
workerUrl.searchParams.set("worker-test", `${process.pid}-${Date.now()}`);
const { default: worker } = await import(workerUrl.href);

const context = {
  waitUntil() {},
  passThroughOnException() {},
};

function createAssetEnv(apiOrigin) {
  const requestedPaths = [];
  const env = {
    API_ORIGIN: apiOrigin,
    ASSETS: {
      async fetch(request) {
        const pathname = new URL(request.url).pathname;
        requestedPaths.push(pathname);
        if (pathname === "/index.html" || pathname === "/") {
          return new Response("<html><body>DSA SPA</body></html>", {
            headers: {
              "content-type": "text/html; charset=utf-8",
              "cache-control": "public, max-age=31536000",
            },
          });
        }
        if (pathname === "/assets/app.js") {
          return new Response("console.log('asset')", {
            headers: {
              "content-type": "text/javascript",
              "cache-control": "public, max-age=31536000, immutable",
            },
          });
        }
        if (pathname === "/manifest") {
          return new Response("dotless-static-asset", {
            headers: { "content-type": "text/plain" },
          });
        }
        return new Response("Not found", { status: 404 });
      },
    },
  };
  return { env, requestedPaths };
}

test("serves static assets directly and falls back to the SPA only for HTML navigation", async () => {
  const { env, requestedPaths } = createAssetEnv();

  const script = await worker.fetch(
    new Request("https://site.example/assets/app.js"),
    env,
    context,
  );
  assert.equal(script.status, 200);
  assert.equal(await script.text(), "console.log('asset')");
  assert.match(script.headers.get("cache-control") ?? "", /immutable/);

  const manifest = await worker.fetch(
    new Request("https://site.example/manifest"),
    env,
    context,
  );
  assert.equal(await manifest.text(), "dotless-static-asset");

  const deepLink = await worker.fetch(
    new Request("https://site.example/portfolio/account/7?tab=risk", {
      headers: { accept: "text/html,application/xhtml+xml" },
    }),
    env,
    context,
  );
  assert.equal(deepLink.status, 200);
  assert.match(await deepLink.text(), /DSA SPA/);
  assert.equal(deepLink.headers.get("cache-control"), "no-store, no-cache, must-revalidate, max-age=0");
  assert.deepEqual(requestedPaths.slice(-2), ["/portfolio/account/7", "/index.html"]);

  const missingAsset = await worker.fetch(
    new Request("https://site.example/assets/missing.js", {
      headers: { accept: "text/html" },
    }),
    env,
    context,
  );
  assert.equal(missingAsset.status, 404);

  const dataRequest = await worker.fetch(
    new Request("https://site.example/not-a-document", {
      headers: { accept: "application/json" },
    }),
    env,
    context,
  );
  assert.equal(dataRequest.status, 404);
});

test("degrades safely without API_ORIGIN and does not invoke an upstream fetch", async (t) => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => {
    upstreamCalls += 1;
    throw new Error("unexpected upstream request");
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  const { env } = createAssetEnv();

  const health = await worker.fetch(
    new Request("https://site.example/api/health"),
    env,
    context,
  );
  assert.equal(health.status, 200);
  assert.deepEqual((await health.json()).api_connected, false);

  const unavailable = await worker.fetch(
    new Request("https://site.example/api/v1/analysis/analyze", {
      method: "POST",
      body: "{}",
      headers: { "content-type": "application/json" },
    }),
    env,
    context,
  );
  assert.equal(unavailable.status, 503);
  assert.equal((await unavailable.json()).error, "api_proxy_not_configured");
  assert.equal(upstreamCalls, 0);
});

test("proxies methods, query, body, auth cookies, and SSE without leaking platform headers", async (t) => {
  const originalFetch = globalThis.fetch;
  const upstreamRequests = [];
  globalThis.fetch = async (request) => {
    upstreamRequests.push({
      url: request.url,
      method: request.method,
      redirect: request.redirect,
      headers: new Headers(request.headers),
      body: request.method === "GET" || request.method === "HEAD" ? "" : await request.text(),
    });
    return new Response("data: ping\n\n", {
      headers: {
        "content-type": "text/event-stream",
        "set-cookie": "session=updated; Path=/; HttpOnly",
        server: "private-upstream",
      },
    });
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  const { env } = createAssetEnv("https://api.example.test/backend/");

  for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]) {
    const body = method === "GET" ? undefined : JSON.stringify({ method });
    const response = await worker.fetch(
      new Request("https://site.example/api/v1/agent/chat/stream?cursor=a%2Fb&limit=5", {
        method,
        body,
        headers: {
          authorization: "Bearer token",
          cookie: "session=abc; preference=compact",
          "content-type": "application/json",
          "cf-connecting-ip": "203.0.113.8",
          "oai-authenticated-user-email": "private@example.com",
          "x-forwarded-for": "198.51.100.4",
        },
      }),
      env,
      context,
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "text/event-stream");
    assert.equal(response.headers.get("set-cookie"), "session=updated; Path=/; HttpOnly");
    assert.equal(response.headers.get("server"), null);
    assert.equal(await response.text(), "data: ping\n\n");
  }

  assert.equal(upstreamRequests.length, 6);
  for (const [index, upstream] of upstreamRequests.entries()) {
    const method = ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"][index];
    assert.equal(upstream.url, "https://api.example.test/backend/api/v1/agent/chat/stream?cursor=a%2Fb&limit=5");
    assert.equal(upstream.method, method);
    assert.equal(upstream.redirect, "manual");
    assert.equal(upstream.headers.get("authorization"), "Bearer token");
    assert.equal(upstream.headers.get("cookie"), "session=abc; preference=compact");
    assert.equal(upstream.headers.get("x-forwarded-host"), "site.example");
    assert.equal(upstream.headers.get("x-forwarded-proto"), "https");
    assert.equal(upstream.headers.get("cf-connecting-ip"), null);
    assert.equal(upstream.headers.get("oai-authenticated-user-email"), null);
    assert.equal(upstream.headers.get("x-forwarded-for"), null);
    assert.equal(upstream.body, method === "GET" ? "" : JSON.stringify({ method }));
  }
});

test("rejects invalid API origins without exposing their values", async (t) => {
  const originalFetch = globalThis.fetch;
  let upstreamCalls = 0;
  globalThis.fetch = async () => {
    upstreamCalls += 1;
    return new Response("unexpected");
  };
  t.after(() => {
    globalThis.fetch = originalFetch;
  });

  for (const apiOrigin of ["javascript:alert(1)", "https://user:secret@api.example.test/"]) {
    const { env } = createAssetEnv(apiOrigin);
    const response = await worker.fetch(
      new Request("https://site.example/api/v1/history"),
      env,
      context,
    );
    assert.equal(response.status, 503);
    const body = await response.text();
    assert.match(body, /api_proxy_invalid_configuration/);
    assert.doesNotMatch(body, /secret|javascript|api\.example\.test/);
  }
  assert.equal(upstreamCalls, 0);
});

test("rewrites same-origin API redirects and blocks external redirects", async (t) => {
  const originalFetch = globalThis.fetch;
  const responses = [
    new Response(null, {
      status: 307,
      headers: { location: "https://api.example.test/backend/api/v1/history?page=2" },
    }),
    new Response(null, {
      status: 302,
      headers: { location: "https://evil.example/collect?token=secret" },
    }),
  ];
  globalThis.fetch = async () => responses.shift();
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
  const { env } = createAssetEnv("https://api.example.test/backend/");

  const safeRedirect = await worker.fetch(
    new Request("https://site.example/api/v1/history"),
    env,
    context,
  );
  assert.equal(safeRedirect.status, 307);
  assert.equal(safeRedirect.headers.get("location"), "/api/v1/history?page=2");

  const blockedRedirect = await worker.fetch(
    new Request("https://site.example/api/v1/history"),
    env,
    context,
  );
  assert.equal(blockedRedirect.status, 502);
  assert.equal(blockedRedirect.headers.get("location"), null);
  const blockedBody = await blockedRedirect.text();
  assert.match(blockedBody, /upstream_redirect_blocked/);
  assert.doesNotMatch(blockedBody, /evil|secret/);
});
