/**
 * Dev-only HTTP proxy for browser testing.
 *
 * The Flask backend deliberately does not send CORS headers, so a browser
 * refuses to read any response from it (the request arrives, the reply is
 * discarded). Native builds are unaffected — `fetch` on iOS/Android has no
 * same-origin policy — so this proxy only exists for `npm run web`.
 *
 * It also rewrites absolute redirects back to itself, otherwise the browser
 * would follow them straight to the backend and hit the same wall.
 *
 * Usage: node scripts/web-proxy.mjs [port] [target]
 */

import http from 'node:http';
import https from 'node:https';

const PORT = Number(process.argv[2] || process.env.STEENY_PROXY_PORT || 8001);
const TARGET = new URL(
  process.argv[3] || process.env.STEENY_PROXY_TARGET || 'http://127.0.0.1:8000',
);

const client = TARGET.protocol === 'https:' ? https : http;

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
]);

/**
 * Must match the host the web page is served from. The browser treats
 * `localhost` and `127.0.0.1` as different sites, so mixing them makes every
 * request cross-site and the `SameSite=Lax` session cookie is dropped. Ports
 * do not factor into the site, so sharing the host is enough.
 */
const ORIGIN = `http://localhost:${PORT}`;

const server = http.createServer((req, res) => {
  // Node emits 'request' for OPTIONS, so this must be handled inline. The
  // preflight has to answer with the exact requested headers, otherwise the
  // browser drops the real request afterwards.
  if (req.method === 'OPTIONS') {
    res.writeHead(204, {
      'access-control-allow-origin': req.headers.origin || '*',
      'access-control-allow-credentials': 'true',
      'access-control-allow-methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS,HEAD',
      'access-control-allow-headers':
        req.headers['access-control-request-headers'] || '*',
      'access-control-max-age': '600',
      vary: 'Origin, Access-Control-Request-Headers',
    });
    res.end();
    return;
  }

  const upstream = new URL(req.url || '/', TARGET);

  const headers = {};
  for (const [name, value] of Object.entries(req.headers)) {
    if (HOP_BY_HOP.has(name) || name === 'host') continue;
    if (value !== undefined) headers[name] = value;
  }

  // Send the real backend host so Flask's TRUSTED_HOSTS check sees the value
  // it expects, exactly like a direct request does.
  headers.host = TARGET.host;

  const proxyReq = client.request(
    {
      protocol: TARGET.protocol,
      hostname: TARGET.hostname,
      port: TARGET.port || (TARGET.protocol === 'https:' ? 443 : 80),
      method: req.method,
      path: upstream.pathname + upstream.search,
      headers,
    },
    (proxyRes) => {
      const outHeaders = {};
      for (const [name, value] of Object.entries(proxyRes.headers)) {
        if (HOP_BY_HOP.has(name)) continue;
        if (value === undefined) continue;

        if (name === 'location') {
          outHeaders[name] = rewriteLocation(value);
          continue;
        }

        if (name === 'set-cookie') {
          outHeaders[name] = value;
          continue;
        }

        outHeaders[name] = value;
      }

      // Same-origin from the browser's point of view, so cookies work.
      outHeaders['access-control-allow-origin'] = req.headers.origin || '*';
      outHeaders['access-control-allow-credentials'] = 'true';
      // `*` is taken literally for requests with cookies, so the names are listed.
      outHeaders['access-control-expose-headers'] = Object.keys(outHeaders).join(', ');
      outHeaders['access-control-allow-headers'] =
        req.headers['access-control-request-headers'] || '*';
      outHeaders['vary'] = 'Origin, Access-Control-Request-Headers';

      res.writeHead(proxyRes.statusCode || 502, outHeaders);
      proxyRes.pipe(res);
    },
  );

  proxyReq.on('error', (err) => {
    if (!res.headersSent) {
      res.writeHead(502, { 'content-type': 'application/json' });
    }
    res.end(
      JSON.stringify({
        error: 'proxy_error',
        detail: err.message,
        target: TARGET.origin,
      }),
    );
  });

  req.pipe(proxyReq);
});

function rewriteLocation(value) {
  if (!value) return value;
  if (!/^https?:\/\//i.test(value)) return value;
  return value.replace(
    new RegExp(`^${TARGET.origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i'),
    ORIGIN,
  );
}

server.listen(PORT, 'localhost', () => {
  console.log(`[web-proxy] ${ORIGIN} -> ${TARGET.origin}`);
  console.log('[web-proxy] open the web app on http://localhost:8081 (not 127.0.0.1)');
});