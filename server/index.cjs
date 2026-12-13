"use strict";
const http = require("node:http"),
  crypto = require("node:crypto"),
  fs = require("node:fs/promises"),
  path = require("node:path");
const { createProviders, APIError } = require("./providers.cjs");
const { createSMCEngine } = require("./smc-engine.cjs");
const ROOT = path.resolve(__dirname, "..");
function createApp(options = {}) {
  const env = options.env || process.env,
    engine = options.engine || require("../public/plan-engine.js"),
    providers = createProviders({
      env,
      engine,
      fetchFn: options.fetchFn || global.fetch,
      now: options.now || (() => new Date()),
    }),
    smc = createSMCEngine({ env, fetchFn: options.smcFetchFn || global.fetch }),
    revokedSessions = new Map(),
    attempts = new Map(),
    requests = new Map(),
    password = env.TRADE_ASSISTANT_PASSWORD || "",
    configured = password.length >= 12,
    salt = crypto.randomBytes(32),
    passwordHash = configured ? crypto.scryptSync(password, salt, 64) : null,
    allowedOrigin = env.TRADE_ALLOWED_ORIGIN || null,
    sessionSeconds = 30 * 24 * 3600,
    sessionKey = configured
      ? crypto.scryptSync(
          password,
          "EliteX remembered session v1|" +
            (env.TRADE_SESSION_SECRET || "") +
            "|" +
            (allowedOrigin || "local"),
          32,
        )
      : null;
  function sessionSignature(value) {
    return crypto
      .createHmac("sha256", sessionKey)
      .update(value)
      .digest("base64url");
  }
  function revokeSession(current) {
    if (current) {
      revokedSessions.set(current.token, current.expires);
    }
  }
  let secure = env.TRADE_COOKIE_SECURE === "true";
  if (allowedOrigin) {
    const u = new URL(allowedOrigin);
    if (!["https:", "http:"].includes(u.protocol) || u.origin !== allowedOrigin)
      throw new Error(
        "TRADE_ALLOWED_ORIGIN deve ser uma origem HTTP/HTTPS, sem caminho.",
      );
    if (
      !["localhost", "127.0.0.1", "[::1]"].includes(u.hostname) &&
      u.protocol !== "https:"
    )
      throw new Error("Origens públicas exigem HTTPS.");
    if (u.protocol === "https:") secure = true;
  }
  const cloud = require("./cloud/accounts.cjs").createCloud({
    env,
    fetchFn: options.fetchFn || global.fetch,
    secure,
  });
  const notificationEmail = require("./cloud/notification-email.cjs").createNotificationEmail({
    env, cloud, providers, fetchFn: options.emailFetchFn || global.fetch,
  });
  const timingEqual = (a, b) =>
      a.length === b.length && crypto.timingSafeEqual(a, b),
    json = (res, status, data) => {
      res.writeHead(status, {
        "content-type": "application/json; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(JSON.stringify(data));
    },
    cookie = (value, maxAge) =>
      `trade_session=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAge}${secure ? "; Secure" : ""}`;
  function session(req) {
    if (!configured) return null;
    const match = (req.headers.cookie || "").match(
        /(?:^|;\s*)trade_session=([A-Za-z0-9_-]{43}\.\d{13}\.[A-Za-z0-9_-]{43})(?:;|$)/,
      ),
      token = match?.[1];
    if (!token) return null;
    const now = Date.now();
    for (const [key, expires] of revokedSessions)
      if (expires <= now) revokedSessions.delete(key);
    if (revokedSessions.has(token)) return null;
    const [id, rawExpires, signature] = token.split("."),
      expires = Number(rawExpires);
    if (
      expires <= now ||
      expires > now + sessionSeconds * 1000 + 60000 ||
      !timingEqual(
        Buffer.from(signature),
        Buffer.from(sessionSignature(id + "." + rawExpires)),
      )
    )
      return null;
    return {
      token,
      expires,
      csrf: sessionSignature("csrf|" + id + "." + rawExpires),
    };
  }
  function trustOrigin(req, allowNavigation = false) {
    let host;
    try {
      host = new URL("http://" + req.headers.host);
    } catch {
      return false;
    }
    if (allowedOrigin) {
      const target = new URL(allowedOrigin);
      if (host.host !== target.host) return false;
      if (
        req.headers.origin &&
        req.headers.origin !== allowedOrigin &&
        !allowNavigation
      )
        return false;
    } else {
      if (!["localhost", "127.0.0.1", "[::1]"].includes(host.hostname))
        return false;
      if (
        req.headers.origin &&
        req.headers.origin !==
          (req.socket.encrypted ? "https:" : "http:") + "//" + host.host
      )
        return false;
    }
    return allowNavigation || req.headers["sec-fetch-site"] !== "cross-site";
  }
  function rate(map, key, limit, window) {
    const now = Date.now();
    let entry = map.get(key);
    if (!entry || entry.until < now) {
      entry = { n: 0, until: now + window };
      map.set(key, entry);
    }
    entry.n++;
    if (map.size > 2000)
      for (const [k, v] of map) if (v.until < now) map.delete(k);
    if (entry.n > limit) {
      const error = new APIError(
        429,
        "rate_limited",
        "Muitas tentativas. Aguarde antes de tentar novamente.",
      );
      error.retryAfterSeconds = Math.max(
        1,
        Math.ceil((entry.until - now) / 1000),
      );
      throw error;
    }
  }
  async function body(req, limit = 9 * 1024 * 1024) {
    if (req.headers["content-type"]?.split(";")[0] !== "application/json")
      throw new APIError(415, "invalid_content_type", "Use JSON.");
    if (Number(req.headers["content-length"]) > limit)
      throw new APIError(
        413,
        "body_too_large",
        "Arquivo excedeu o limite de upload.",
      );
    let size = 0,
      chunks = [];
    for await (const chunk of req) {
      size += chunk.length;
      if (size > limit)
        throw new APIError(
          413,
          "body_too_large",
          "Arquivo excedeu o limite de upload.",
        );
      chunks.push(chunk);
    }
    let result;
    try {
      result = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    } catch {
      throw new APIError(400, "invalid_json", "JSON inválido.");
    }
    if (!result || typeof result !== "object" || Array.isArray(result))
      throw new APIError(400, "invalid_json", "Objeto JSON obrigatório.");
    return result;
  }
  const communityStreams = new Set();
  function openCommunityStream(res, viewer) {
    if ([...communityStreams].filter((stream) => stream.viewer === viewer).length >= 6)
      throw new APIError(429, "stream_limit", "Já há várias abas recebendo notificações.");
    res.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      "x-accel-buffering": "no",
    });
    res.write("retry: 5000\n: connected\n\n");
    const stream = { res, viewer };
    communityStreams.add(stream);
    const heartbeat = setInterval(() => res.write(": heartbeat\n\n"), 20000);
    const expires = setTimeout(() => res.end(), 5 * 60e3);
    res.once("close", () => {
      clearInterval(heartbeat);
      clearTimeout(expires);
      communityStreams.delete(stream);
    });
  }
  const handler = async (req, res) => {
    res.setHeader("x-content-type-options", "nosniff");
    res.setHeader("referrer-policy", "no-referrer");
    res.setHeader("x-frame-options", "DENY");
    res.setHeader(
      "permissions-policy",
      "camera=(), microphone=(), geolocation=()",
    );
    let url;
    try {
      url = new URL(req.url, "http://localhost");
    } catch {
      json(res, 400, {
        error: { code: "invalid_url", message: "URL inválida." },
      });
      return;
    }
    try {
      if (
        !trustOrigin(
          req,
          !!cloud &&
            ["/", "/account"].includes(url.pathname) &&
            ["GET", "HEAD"].includes(req.method) &&
            req.headers["sec-fetch-mode"] === "navigate",
        )
      )
        throw new APIError(403, "invalid_origin", "Origem não autorizada.");
      if (url.pathname.startsWith("/api/")) {
        let current = cloud ? await cloud.session(req, res) : session(req);
        if (cloud && url.pathname.startsWith("/api/auth/")) {
          if (req.method !== "POST")
            throw new APIError(405, "method_not_allowed", "Use POST.");
          const action = url.pathname.slice("/api/auth/".length);
          // Reverse proxies may share one socket address across the whole site.
          // Keep a network cap, but isolate normal auth limits by action and identity.
          rate(
            attempts,
            "cloud-network:" + req.socket.remoteAddress,
            1000,
            15 * 60e3,
          );
          const input = await body(req, 16384),
            identity = crypto
              .createHash("sha256")
              .update(
                String(
                  input.email ||
                    input.token_hash ||
                    current?.user?.id ||
                    "anonymous",
                )
                  .trim()
                  .toLowerCase(),
              )
              .digest("hex");
          rate(
            attempts,
            "cloud:" + action + ":" + identity,
            ["signup", "recover", "resend"].includes(action) ? 6 : 30,
            15 * 60e3,
          );
          if (
            ["password", "logout"].includes(action) &&
            current &&
            !timingEqual(
              Buffer.from(req.headers["x-csrf-token"] || ""),
              Buffer.from(current.csrf),
            )
          )
            throw new APIError(
              403,
              "invalid_csrf",
              "Atualize a sessão antes de continuar.",
            );
          json(res, 200, await cloud.auth(action, input, res, current));
          return;
        }
        if (cloud && req.method === "GET" && url.pathname === "/api/account") {
          json(res, 200, {
            cloud: true,
            user: current?.user || null,
            csrf: current?.csrf || null,
          });
          return;
        }
        if (cloud && url.pathname === "/api/login")
          throw new APIError(
            400,
            "email_login_required",
            "Entre com e-mail e senha na página de acesso.",
          );
        if (req.method === "GET" && url.pathname === "/api/status") {
          if (
            !cloud &&
            current &&
            current.expires - Date.now() < 7 * 24 * 3600e3
          ) {
            const id = current.token.split(".")[0],
              expires = Date.now() + sessionSeconds * 1000,
              unsigned = id + "." + expires;
            current = {
              token: unsigned + "." + sessionSignature(unsigned),
              expires,
              csrf: sessionSignature("csrf|" + unsigned),
            };
            res.setHeader("set-cookie", cookie(current.token, sessionSeconds));
          }
          json(res, 200, {
            authenticated:
              !!current && (!cloud || current.user.status === "active"),
            ...(cloud ? { cloud: true, user: current?.user || null } : {}),
            csrf: current?.csrf || null,
            authConfigured: !!cloud || configured,
            services: {
              smc: smc.configured,
              ai: !!env.TRADE_AI_KEY,
              economicCalendar:
                ["forexfactory", "showmytrades"].includes(
                  env.TRADE_ECONOMIC_PROVIDER,
                ) || !!env.TRADE_ECONOMIC_KEY,
              economicProvider: ["forexfactory", "showmytrades"].includes(
                env.TRADE_ECONOMIC_PROVIDER,
              )
                ? env.TRADE_ECONOMIC_PROVIDER
                : "fmp",
              marketConditions: !!env.TRADE_MARKET_KEY,
            },
            mode: cloud ? "multi-user-cloud" : "single-owner-local",
            serverTime: new Date().toISOString(),
          });
          return;
        }
        if (req.method === "POST" && url.pathname === "/api/login") {
          if (!configured)
            throw new APIError(
              503,
              "auth_unconfigured",
              "Configure TRADE_ASSISTANT_PASSWORD com pelo menos 12 caracteres no servidor.",
            );
          const ip = req.socket.remoteAddress || "unknown";
          rate(attempts, ip, 8, 15 * 60e3);
          const data = await body(req);
          if (
            typeof data.password !== "string" ||
            data.password.length > 1024 ||
            !timingEqual(
              crypto.scryptSync(data.password, salt, 64),
              passwordHash,
            )
          )
            throw new APIError(401, "invalid_credentials", "Senha inválida.");
          attempts.delete(ip);
          if (current) revokeSession(current);
          const id = crypto.randomBytes(32).toString("base64url"),
            expires = Date.now() + sessionSeconds * 1000,
            unsigned = id + "." + expires,
            token = unsigned + "." + sessionSignature(unsigned),
            s = { token, expires, csrf: sessionSignature("csrf|" + unsigned) };
          res.setHeader("set-cookie", cookie(token, sessionSeconds));
          json(res, 200, { authenticated: true, csrf: s.csrf });
          return;
        }
        if (!current)
          throw new APIError(
            401,
            "authentication_required",
            "Entre no assistente para acessar serviços online.",
          );
        if (
          req.method !== "GET" &&
          !timingEqual(
            Buffer.from(req.headers["x-csrf-token"] || ""),
            Buffer.from(current.csrf),
          )
        )
          throw new APIError(
            403,
            "invalid_csrf",
            "Sessão de segurança inválida. Atualize o login.",
          );
        if (cloud) {
          if (req.method === "POST" && url.pathname === "/api/logout") {
            await cloud.auth("logout", {}, res, current);
            json(res, 200, { authenticated: false });
            return;
          }
          cloud.active(current);
          rate(
            requests,
            current.user.id + ":cloud:" + url.pathname,
            url.pathname === "/api/community" ? 600 : 120,
            60 * 60e3,
          );
          if (url.pathname === "/api/community/stream" && req.method === "GET") {
            openCommunityStream(res, current.user.id);
            return;
          }
          if (url.pathname === "/api/community") {
            if (!["GET", "POST"].includes(req.method))
              throw new APIError(405, "method_not_allowed", "Use GET ou POST.");
            const input = req.method === "GET" ? url.searchParams : await body(req, 510000);
            const { result, image } = await cloud.community(current, req.method, input);
            if (req.method === "POST" && input.action === "publish" && result?.id) {
              void notificationEmail.tick(true);
              for (const stream of communityStreams)
                if (stream.viewer !== current.user.id && !stream.res.writableEnded && !stream.res.writableNeedDrain)
                  stream.res.write("event: publication\ndata: {}\n\n");
            }
            if (image) {
              res.setHeader("content-type", image.type);
              res.setHeader("cache-control", "private, no-cache");
              res.setHeader("x-content-type-options", "nosniff");
              res.end(image.bytes);
            } else json(res, 200, result);
            return;
          }
          if (
            url.pathname === "/api/workspace" &&
            ["GET", "PUT"].includes(req.method)
          ) {
            json(
              res,
              200,
              await cloud.workspace(
                current,
                req.method,
                req.method === "PUT" ? await body(req, 25 * 1024 * 1024) : null,
              ),
            );
            return;
          }
          if (
            req.method === "GET" &&
            url.pathname === "/api/workspace/history"
          ) {
            json(res, 200, {
              versions: await cloud.history(
                current,
                url.searchParams.get("revision"),
              ),
            });
            return;
          }
          if (
            url.pathname === "/api/admin/registration-health" &&
            req.method === "GET"
          ) {
            json(res, 200, cloud.registrationHealth(current));
            return;
          }
          if (url.pathname === "/api/admin/management") {
            if (req.method === "GET") {
              json(
                res,
                200,
                await cloud.management.list(current, url.searchParams),
              );
              return;
            }
            if (req.method === "PATCH") {
              json(
                res,
                200,
                await cloud.management.update(current, await body(req, 16384)),
              );
              return;
            }
          }
          if (url.pathname === "/api/admin/audit" && req.method === "GET") {
            json(res, 200, {
              events: await cloud.management.audit(
                current,
                url.searchParams.get("id"),
              ),
            });
            return;
          }

          if (url.pathname === "/api/admin/accounts") {
            if (req.method === "GET") {
              json(res, 200, { accounts: await cloud.listAccounts(current) });
              return;
            }
            if (req.method === "PATCH") {
              json(
                res,
                200,
                await cloud.setAccess(current, await body(req, 16384)),
              );
              return;
            }
          }
        }
        if (req.method === "POST" && url.pathname === "/api/logout") {
          revokeSession(current);
          res.setHeader("set-cookie", cookie("", 0));
          json(res, 200, { authenticated: false });
          return;
        }
        const aiRoute = [
          "/api/analyse",
          "/api/briefing",
          "/api/extract-trade",
          "/api/smc/evidence",
        ].includes(url.pathname);
        rate(
          requests,
          aiRoute
            ? cloud
              ? current.user.id + ":ai"
              : "owner:ai"
            : current.token + ":" + url.pathname,
          aiRoute ? 20 : 120,
          60 * 60e3,
        );
        if (req.method === "GET" && url.pathname === "/api/smc/status") {
          json(res, 200, await smc.status(current.user));
          return;
        }
        if (req.method === "GET" && url.pathname === "/api/smc/analyses") {
          json(
            res,
            200,
            await smc.history(current.user, url.searchParams.get("before")),
          );
          return;
        }
        if (req.method === "POST" && url.pathname === "/api/smc/evidence") {
          json(res, 200, await smc.upload(current.user, await body(req)));
          return;
        }
        const smcRoute = url.pathname.match(
          /^\/api\/smc\/analyses\/([a-f0-9-]{36})(?:\/(review|cancel))?$/,
        );
        if (smcRoute) {
          if (req.method === "GET" && !smcRoute[2]) {
            json(res, 200, await smc.get(current.user, smcRoute[1]));
            return;
          }
          if (req.method === "POST" && smcRoute[2] === "review") {
            json(
              res,
              200,
              await smc.review(
                current.user,
                smcRoute[1],
                await body(req, 16384),
              ),
            );
            return;
          }
          if (req.method === "POST" && smcRoute[2] === "cancel") {
            json(res, 200, await smc.cancel(current.user, smcRoute[1]));
            return;
          }
        }
        const smcDerived = url.pathname.match(
          /^\/api\/smc\/analyses\/([a-f0-9-]{36})\/images\/([0-3])$/,
        );
        if (req.method === "GET" && smcDerived) {
          const image = await smc.derived(
            current.user,
            smcDerived[1],
            smcDerived[2],
          );
          res.writeHead(200, {
            "content-type": image.type,
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
            "content-length": image.bytes.length,
          });
          res.end(image.bytes);
          return;
        }
        const smcImage = url.pathname.match(
          /^\/api\/smc\/evidence\/([a-f0-9-]{36})$/,
        );
        if (req.method === "GET" && smcImage) {
          const image = await smc.image(current.user, smcImage[1]);
          res.writeHead(200, {
            "content-type": image.type,
            "cache-control": "no-store",
            "x-content-type-options": "nosniff",
            "content-length": image.bytes.length,
          });
          res.end(image.bytes);
          return;
        }
        if (req.method === "POST" && url.pathname === "/api/briefing") {
          json(
            res,
            200,
            await providers.briefing(await body(req), current.token),
          );
          return;
        }
        if (req.method === "POST" && url.pathname === "/api/extract-trade") {
          json(
            res,
            200,
            await providers.extractTrade(await body(req), current.token),
          );
          return;
        }
        if (req.method === "POST" && url.pathname === "/api/analyse") {
          const payload = await body(req);
          if (payload?.engine === "smc-elite-v1") {
            json(res, 202, await smc.analyse(current.user, payload));
            return;
          }
          const result = await providers.analyse(payload, current.token);
          json(res, 200, result);
          return;
        }
        if (req.method === "GET" && url.pathname === "/api/economic-calendar") {
          json(res, 200, await providers.economic(url.searchParams));
          return;
        }
        if (req.method === "GET" && url.pathname === "/api/market-conditions") {
          json(res, 200, await providers.market(url.searchParams));
          return;
        }
        throw new APIError(404, "not_found", "Endpoint não encontrado.");
      }
      if (!["GET", "HEAD"].includes(req.method))
        throw new APIError(405, "method_not_allowed", "Método não permitido.");
      let pathname;
      try {
        pathname = decodeURIComponent(url.pathname);
      } catch {
        throw new APIError(400, "invalid_path", "Caminho inválido.");
      }
      let publicPath = pathname === "/" ? "/YourFXjourney.html" : pathname;
      if (pathname === "/account") publicPath = "/public/account.html";
      if (
        cloud &&
        ["/", "/YourFXjourney.html", "/YourFXjourney-standalone.html"].includes(
          pathname,
        )
      ) {
        const account = await cloud.session(req, res);
        if (!account || account.user.status !== "active")
          publicPath = "/public/account.html";
      }
      const allowed =
        [
          "/YourFXjourney.html",
          "/YourFXjourney-standalone.html",
          "/public/account.html",
          "/public/apresentacao/SMC-Elite-Apresentacao.pdf",
          "/public/apresentacao/SMC-Elite-Apresentacao.pptx",
        ].includes(publicPath) ||
        /^\/public\/[A-Za-z0-9_./-]+\.(?:js|css|svg|png|webp|ico|woff2)$/.test(
          publicPath,
        ) ||
        /^\/vendor\/ocr\/[A-Za-z0-9_./-]+\.(?:js|gz|wasm)$/.test(publicPath);
      if (
        !allowed ||
        publicPath.split("/").some((p) => p === ".." || p.startsWith("."))
      )
        throw new APIError(404, "not_found", "Arquivo não encontrado.");
      const file = path.resolve(ROOT, "." + publicPath);
      if (!file.startsWith(ROOT + path.sep))
        throw new APIError(404, "not_found", "Arquivo não encontrado.");
      const real = await fs.realpath(file).catch(() => null);
      if (!real || real !== file || !real.startsWith(ROOT + path.sep))
        throw new APIError(404, "not_found", "Arquivo não encontrado.");
      const stat = await fs.stat(real);
      if (!stat.isFile())
        throw new APIError(404, "not_found", "Arquivo não encontrado.");
      const types = {
        ".pdf": "application/pdf",
        ".pptx":
          "application/vnd.openxmlformats-officedocument.presentationml.presentation",
        ".html": "text/html; charset=utf-8",
        ".js": "text/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".wasm": "application/wasm",
        ".gz": "application/octet-stream",
        ".svg": "image/svg+xml",
        ".png": "image/png",
        ".webp": "image/webp",
        ".ico": "image/x-icon",
        ".woff2": "font/woff2",
      };
      res.setHeader(
        "content-type",
        types[path.extname(real)] || "application/octet-stream",
      );
      const appDocument =
        cloud &&
        ["/YourFXjourney.html", "/YourFXjourney-standalone.html"].includes(
          publicPath,
        );
      let payload = appDocument
        ? (await fs.readFile(real, "utf8")).replace(
            "<head>",
            '<head><meta name="elitex-cloud" content="1">',
          )
        : await fs.readFile(real);
      if (
        ["/YourFXjourney.html", "/YourFXjourney-standalone.html"].includes(
          publicPath,
        )
      ) {
        const enabled = env.SMC_WORLD_ENABLED === "true";
        payload = Buffer.from(
          String(payload).replace(
            "<head>",
            '<head><meta name="smc-world-enabled" content="' + enabled + '">',
          ),
        );
      }
      res.setHeader("content-length", Buffer.byteLength(payload));
      res.setHeader(
        "cache-control",
        publicPath.startsWith("/vendor/") ? "public,max-age=86400" : "no-cache",
      );
      res.setHeader("referrer-policy", "no-referrer");
      res.setHeader(
        "content-security-policy",
        "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' blob:; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; connect-src 'self' blob:; font-src 'self' data:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'",
      );
      if (req.method === "HEAD") {
        res.end();
        return;
      }
      res.end(payload);
    } catch (e) {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      const status =
          e instanceof APIError
            ? e.status
            : e?.name === "TimeoutError" || e?.name === "AbortError"
              ? 504
              : 500,
        code =
          e instanceof APIError
            ? e.code
            : status === 504
              ? "provider_timeout"
              : "internal_error",
        message =
          e instanceof APIError
            ? e.message
            : status === 504
              ? "O serviço demorou para responder. Tente novamente."
              : "Não foi possível concluir a solicitação.";
      const retryAfterSeconds =
        Number.isSafeInteger(e.retryAfterSeconds) && e.retryAfterSeconds > 0
          ? e.retryAfterSeconds
          : null;
      if (retryAfterSeconds)
        res.setHeader("Retry-After", String(retryAfterSeconds));
      json(res, status, {
        error: {
          code,
          message,
          ...(retryAfterSeconds ? { retryAfterSeconds } : {}),
        },
      });
    }
  };
  const server = http.createServer(handler);
  server.once("listening", () => notificationEmail.start());
  server.once("close", () => notificationEmail.stop());
  server.requestTimeout = 90000;
  server.headersTimeout = 15000;
  server.keepAliveTimeout = 5000;
  return { server, handler };
}
if (require.main === module) {
  const host = process.env.HOST || "127.0.0.1",
    port = Number(process.env.PORT || 8080);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("PORT inválida.");
  if (
    !["127.0.0.1", "localhost", "::1"].includes(host) &&
    (!process.env.TRADE_ALLOWED_ORIGIN ||
      !process.env.TRADE_ALLOWED_ORIGIN.startsWith("https://"))
  )
    throw new Error(
      "Para expor o servidor, configure TRADE_ALLOWED_ORIGIN com HTTPS.",
    );
  const { server } = createApp();
  server.listen(port, host, () => {
    console.log(`Trade Assistant ativo na porta ${port}.`);
    if (
      !process.env.SUPABASE_URL &&
      (!process.env.TRADE_ASSISTANT_PASSWORD ||
        process.env.TRADE_ASSISTANT_PASSWORD.length < 12)
    )
      console.log(
        "Serviços online bloqueados: configure TRADE_ASSISTANT_PASSWORD com pelo menos 12 caracteres.",
      );
    if (process.env.SUPABASE_URL)
      console.log(
        "EliteX: contas individuais e nuvem ativadas. Consulte server/cloud/SETUP.md.",
      );
    console.log(
      "Credenciais ficam somente no servidor. Consulte server/SETUP.md.",
    );
  });
}
module.exports = { createApp };
