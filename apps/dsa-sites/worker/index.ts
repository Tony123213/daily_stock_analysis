/** Sites adapter for the existing Vite SPA and optional Python API origin. */
import {
  DEFAULT_DEVICE_SIZES,
  DEFAULT_IMAGE_SIZES,
  handleImageOptimization,
} from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";

interface Env {
  ASSETS: Fetcher;
  API_ORIGIN?: string;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}

interface ExecutionContext {
  waitUntil(promise: Promise<unknown>): void;
  passThroughOnException(): void;
}

const SPA_CACHE_HEADERS = {
  "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
  Pragma: "no-cache",
  Expires: "0",
};

const STRIPPED_PROXY_REQUEST_HEADERS = [
  "connection",
  "host",
  "keep-alive",
  "proxy-authenticate",
  "proxy-authorization",
  "te",
  "trailer",
  "transfer-encoding",
  "upgrade",
  "forwarded",
  "x-forwarded-for",
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-real-ip",
  "cf-connecting-ip",
  "cf-ipcountry",
  "cf-ray",
  "cf-visitor",
  "oai-authenticated-user-email",
  "oai-authenticated-user-full-name",
  "oai-authenticated-user-full-name-encoding",
];

const STRIPPED_PROXY_RESPONSE_HEADERS = [
  "alt-svc",
  "nel",
  "report-to",
  "server",
  "via",
  "x-powered-by",
];

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}

function disconnectedApiFallback(request: Request): Response {
  const { pathname } = new URL(request.url);

  if (request.method === "GET" && pathname === "/api/health") {
    return json({ status: "degraded", api_connected: false, timestamp: new Date().toISOString() });
  }
  if (request.method === "GET" && pathname === "/api/v1/auth/status") {
    return json({
      authEnabled: false,
      loggedIn: true,
      passwordSet: false,
      passwordChangeable: false,
      setupState: "no_password",
      currentUser: null,
      registrationEnabled: false,
      registrationInviteRequired: false,
    });
  }
  if (request.method === "GET" && pathname === "/api/v1/agent/skills") {
    return json({ skills: [], default_skill_id: "" });
  }
  if (request.method === "GET" && pathname === "/api/v1/history") {
    return json({ total: 0, page: 1, limit: 20, items: [] });
  }
  if (request.method === "GET" && pathname === "/api/v1/analysis/tasks") {
    return json({ total: 0, pending: 0, processing: 0, tasks: [] });
  }
  if (request.method === "GET" && pathname === "/api/v1/system/config/setup/status") {
    return json({
      is_complete: false,
      ready_for_smoke: false,
      required_missing_keys: ["API_ORIGIN"],
      next_step_key: "API_ORIGIN",
      checks: [],
    });
  }
  if (request.method === "GET" && pathname === "/api/v1/portfolio/accounts") {
    return json({ accounts: [] });
  }
  if (request.method === "GET" && pathname === "/api/v1/portfolio/snapshot") {
    return json({
      as_of: new Date().toISOString().slice(0, 10),
      cost_method: "fifo",
      currency: "CNY",
      account_count: 0,
      total_cash: 0,
      total_market_value: 0,
      total_equity: 0,
      realized_pnl: 0,
      unrealized_pnl: 0,
      fee_total: 0,
      tax_total: 0,
      fx_stale: false,
      accounts: [],
    });
  }
  if (request.method === "GET" && pathname === "/api/v1/portfolio/risk") {
    return json({
      as_of: new Date().toISOString().slice(0, 10),
      cost_method: "fifo",
      currency: "CNY",
      thresholds: {},
      concentration: { total_market_value: 0, top_weight_pct: 0, alert: false, top_positions: [] },
      sector_concentration: {
        total_market_value: 0,
        top_weight_pct: 0,
        alert: false,
        top_sectors: [],
        coverage: {},
        errors: [],
      },
      drawdown: {
        max_drawdown_pct: 0,
        current_drawdown_pct: 0,
        alert: false,
        series_points: 0,
        fx_stale: false,
      },
      stop_loss: { near_alert: false, triggered_count: 0, near_count: 0, items: [] },
    });
  }

  return json(
    {
      error: "api_proxy_not_configured",
      message: "站点界面已上线，但完整分析 API 尚未连接。请为 Sites 配置 API_ORIGIN。",
    },
    503,
  );
}

function parseApiOrigin(value: string): URL | null {
  try {
    const origin = new URL(value);
    if (origin.protocol !== "http:" && origin.protocol !== "https:") return null;
    if (origin.username || origin.password || origin.search || origin.hash) return null;
    origin.pathname = origin.pathname.replace(/\/+$/, "");
    return origin;
  } catch {
    return null;
  }
}

function createProxyTarget(incomingUrl: URL, apiOrigin: URL): URL {
  const targetUrl = new URL(apiOrigin);
  const basePath = apiOrigin.pathname === "/" ? "" : apiOrigin.pathname;
  targetUrl.pathname = `${basePath}${incomingUrl.pathname}`;
  targetUrl.search = incomingUrl.search;
  targetUrl.hash = "";
  return targetUrl;
}

function invalidApiOriginResponse(): Response {
  return json(
    {
      error: "api_proxy_invalid_configuration",
      message: "API proxy configuration is invalid.",
    },
    503,
  );
}

function blockedRedirectResponse(): Response {
  return json(
    {
      error: "upstream_redirect_blocked",
      message: "The upstream API returned an unsafe redirect.",
    },
    502,
  );
}

function sanitizeUpstreamResponse(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const header of STRIPPED_PROXY_RESPONSE_HEADERS) headers.delete(header);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function rewriteUpstreamRedirect(
  response: Response,
  targetUrl: URL,
  apiOrigin: URL,
): Response {
  if (response.status < 300 || response.status >= 400) return response;

  const location = response.headers.get("location");
  if (!location) return response;

  let redirectUrl: URL;
  try {
    redirectUrl = new URL(location, targetUrl);
  } catch {
    return blockedRedirectResponse();
  }

  if (redirectUrl.origin !== apiOrigin.origin) return blockedRedirectResponse();

  const basePath = apiOrigin.pathname === "/" ? "" : apiOrigin.pathname;
  const publicPath = basePath && redirectUrl.pathname.startsWith(`${basePath}/`)
    ? redirectUrl.pathname.slice(basePath.length)
    : redirectUrl.pathname;
  if (publicPath !== "/api" && !publicPath.startsWith("/api/")) {
    return blockedRedirectResponse();
  }

  const headers = new Headers(response.headers);
  headers.set("location", `${publicPath}${redirectUrl.search}${redirectUrl.hash}`);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function proxyApi(request: Request, apiOrigin: string): Promise<Response> {
  const incomingUrl = new URL(request.url);
  const parsedApiOrigin = parseApiOrigin(apiOrigin);
  if (!parsedApiOrigin) return invalidApiOriginResponse();

  const targetUrl = createProxyTarget(incomingUrl, parsedApiOrigin);
  const headers = new Headers(request.headers);
  for (const header of STRIPPED_PROXY_REQUEST_HEADERS) headers.delete(header);
  headers.set("x-forwarded-host", incomingUrl.host);
  headers.set("x-forwarded-proto", incomingUrl.protocol.slice(0, -1));

  const upstreamRequest = new Request(new Request(targetUrl, request), {
    headers,
    redirect: "manual",
  });
  const response = sanitizeUpstreamResponse(await fetch(upstreamRequest));
  return rewriteUpstreamRedirect(response, targetUrl, parsedApiOrigin);
}

function withSpaCacheHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SPA_CACHE_HEADERS)) headers.set(key, value);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function serveSpa(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const assetResponse = await env.ASSETS.fetch(request);
  if (assetResponse.status !== 404) {
    const contentType = assetResponse.headers.get("content-type") || "";
    return contentType.includes("text/html")
      ? withSpaCacheHeaders(assetResponse)
      : assetResponse;
  }

  const lastPathSegment = url.pathname.split("/").pop() ?? "";
  const acceptsHtml = (request.headers.get("accept") || "").includes("text/html");
  const isDocument = request.method === "GET" && acceptsHtml && !lastPathSegment.includes(".");
  if (!isDocument) return assetResponse;

  const indexRequest = new Request(new URL("/index.html", request.url), request);
  const response = await env.ASSETS.fetch(indexRequest);
  return withSpaCacheHeaders(response);
}

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      const apiOrigin = env.API_ORIGIN?.trim();
      return apiOrigin ? proxyApi(request, apiOrigin) : disconnectedApiFallback(request);
    }

    if (!url.pathname.startsWith("/_vinext/") && !url.pathname.startsWith("/_next/")) {
      return serveSpa(request, env);
    }

    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(
        request,
        {
          fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
          transformImage: async (body, { width, format, quality }) => {
            const result = await env.IMAGES.input(body)
              .transform(width > 0 ? { width } : {})
              .output({ format, quality });
            return result.response();
          },
        },
        allowedWidths,
      );
    }

    return handler.fetch(request, env, ctx);
  },
};

export default worker;
