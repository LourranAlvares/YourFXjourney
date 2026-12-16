"use strict";

const { APIError } = require("../providers.cjs");

const markets = ["Forex", "Índices", "Metais", "Cripto", "Commodities", "Ações"];
const timeframes = ["M1", "M5", "M15", "M30", "H1", "H4", "D1", "W1"];
const statuses = ["pending", "active", "finalized", "not_triggered", "cancelled"];

function invalid(message = "Confira os dados da publicação.") {
  throw new APIError(400, "community_invalid", message);
}
function id(value) {
  if (typeof value !== "string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value))
    invalid("Identificador inválido.");
  return value.toLowerCase();
}
function text(value, min, max) {
  if (typeof value !== "string") invalid();
  const cleaned = value.trim();
  if (cleaned.length < min || cleaned.length > max) invalid();
  return cleaned;
}
function choice(value, options) {
  if (!options.includes(value)) invalid();
  return value;
}
function flag(value) {
  if (typeof value !== "boolean") invalid();
  return value;
}
function price(value) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0 || value >= 1e12)
    invalid("Informe preços positivos e válidos.");
  return value;
}
function optionalAnalysisR(value) {
  const normalized = text(value ?? "", 0, 12).replace(",", ".");
  if (!normalized) return null;
  const ratio = Number(normalized);
  if (!/^\d+(?:\.\d{1,2})?$/.test(normalized) || ratio < 0.01 || ratio > 1000)
    invalid("Informe um valor em R entre 0,01 e 1000, com até duas casas decimais.");
  return ratio;
}
function zoomLink(value) {
  let url;
  try {
    url = new URL(text(value, 1, 2048));
  } catch {
    invalid("Informe um link de participação do Zoom.");
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password ||
      !/(^|\.)(zoom\.us|zoomgov\.com|zoom\.com)$/.test(url.hostname) ||
      !/^\/(?:j\/\d+|my\/[a-z0-9._-]+|wc\/join\/\d+|(?:webinar|meeting)\/register\/[a-z0-9_./-]+)\/?$/i.test(url.pathname))
    invalid("Informe um link de participação do Zoom.");
  return url.href;
}
function imageBytes(value, purpose, maxBytes) {
  const match = typeof value === "string" && value.length <= 4 * Math.ceil(maxBytes / 3) + 24 &&
    /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
  if (!match) invalid(`Use ${purpose} PNG, JPG ou WebP de até ${maxBytes / 1000} KB.`);
  const [, format, encoded] = match;
  const bytes = Buffer.from(encoded, "base64");
  const png = bytes.subarray(0, 8).toString("hex") === "89504e470d0a1a0a";
  const jpeg = bytes.subarray(0, 3).toString("hex") === "ffd8ff";
  const webp = bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  if (bytes.length < 12 || bytes.length > maxBytes || bytes.toString("base64") !== encoded ||
      !{ png, jpeg, webp }[format]) invalid("Imagem inválida. Escolha outro arquivo.");
  return { bytes, type: "image/" + format };
}
const profileOptions = {
  level: ["Iniciante", "Intermediário", "Avançado"],
  duration: ["Menos de 1 ano", "1–2 anos", "3–5 anos", "Mais de 5 anos"],
  markets: ["Forex", "Índices", "Commodities", "Criptomoedas", "Ações", "Outros"],
  styles: ["Scalping", "Day Trading", "Swing Trading", "Position Trading"],
  strategies: ["SMC", "ICT", "Wyckoff", "Price Action", "Supply & Demand", "Análise Técnica Clássica", "Outras"],
};
function profileUsername(value) {
  const username = text(value, 3, 41).replace(/^@/, "").toLowerCase();
  if (!/^[a-z0-9_]{3,40}$/.test(username)) invalid("Use 3 a 40 letras A–Z, números ou sublinhados no username.");
  return username;
}
function profileDetails(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid("Confira os dados do perfil.");
  const details = {};
  for (const [key, limit] of Object.entries({ country: 80, city: 80, profession: 100, goal: 500 }))
    details[key] = text(value[key] ?? "", 0, limit);
  const birth = text(value.birthDate ?? "", 0, 10);
  if (birth) {
    const ms = Date.parse(birth + "T00:00:00Z");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(birth) || !Number.isFinite(ms) ||
        new Date(ms).toISOString().slice(0, 10) !== birth || ms > Date.now() || +birth.slice(0, 4) < 1900)
      invalid("Informe uma data de nascimento válida.");
  }
  details.birthDate = birth;
  for (const key of ["level", "duration"]) details[key] = value[key] ? choice(value[key], profileOptions[key]) : "";
  for (const key of ["markets", "styles", "strategies"]) {
    const values = value[key] ?? [];
    if (!Array.isArray(values) || values.length > profileOptions[key].length) invalid();
    details[key] = [...new Set(values.map((item) => choice(item, profileOptions[key])))];
  }
  details.privacy = {};
  for (const key of ["bio", "portrait", "country", "city", "profession", "birthday", "goal", "trading", "activity"])
    details.privacy[key] = flag(value.privacy?.[key] ?? ["bio", "portrait"].includes(key));
  const certificates = value.certificates ?? [];
  if (!Array.isArray(certificates) || certificates.length > 100) invalid();
  details.certificates = [...new Set(certificates.map((code) => {
    if (typeof code !== "string" || !/^SMC-[A-F0-9-]{36}$/i.test(code)) invalid();
    return code;
  }))];
  return details;
}
function readCommand(params) {
  const action = params.get("action") || "feed";
  if (["comments", "chart", "portrait"].includes(action))
    return { action, payload: { id: id(params.get("id")) } };
  if (action === "public_profile")
    return { action, payload: params.has("id") ? { id: id(params.get("id")) } : { username: profileUsername(params.get("username")) } };
  if (["profile_roles", "roles", "live", "live_settings", "my_profile", "notifications"].includes(action)) return { action, payload: {} };
  choice(action, ["feed"]);
  const optional = (key, parser) => params.get(key) ? parser(params.get(key)) : undefined;
  const offset = Number(params.get("offset") || 0);
  if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000) invalid("Página inválida.");
  return { action, payload: {
    view: choice(params.get("view") || "feed", ["feed", "following", "closed", "mine", "saved"]),
    id: optional("id", id), analyst: optional("analyst", id),
    market: optional("market", (value) => choice(value, markets)),
    timeframe: optional("timeframe", (value) => choice(value, timeframes)),
    status: optional("status", (value) => choice(value, statuses)), offset,
  } };
}
// The existing RPC reserves outcome for fills with prices. Keep the author's
// qualitative result and note together in the same atomic close operation.
const scenarioResults = { not_triggered: "Não configurou", stop: "Stop", target: "Take" };
function writeCommand(data) {
  const { action } = data;
  let payload;
  switch (action) {
    case "publish": {
      const symbol = text(data.symbol ?? "", 0, 20).toUpperCase() || null;
      if (symbol && !/^[A-Z0-9][A-Z0-9./:_-]*$/.test(symbol)) invalid("Informe um ativo válido.");
      const side = data.side ? choice(data.side, ["long", "short"]) : null;
      let entry = null, stop = null, target = null;
      if ([data.entry, data.stop, data.target].some((value) => value != null)) {
        entry = price(data.entry);
        stop = price(data.stop);
        target = price(data.target);
        if (!side || !(side === "long" ? stop < entry && entry < target : target < entry && entry < stop))
          invalid("Entrada, stop e alvo precisam estar na ordem correta para a direção do sinal.");
      }
      if (data.chart != null) imageBytes(data.chart, "um gráfico", 360000);
      payload = {
        id: id(data.id), symbol, side, entry, stop, target, chart: data.chart ?? null,
        minimumR: optionalAnalysisR(data.minimumR), targetR: optionalAnalysisR(data.targetR),
        market: data.market ? choice(data.market, markets) : null,
        timeframe: data.timeframe ? choice(data.timeframe, timeframes) : null,
        title: text(data.title, 1, 120), description: text(data.description, 1, 3000),
      };
      break;
    }
    case "delete":
      payload = { id: id(data.id) };
      break;
    case "status": {
      const status = choice(data.status, ["active", "finalized", "not_triggered", "cancelled"]);
      payload = { id: id(data.id), status, note: text(data.note ?? "", 0, 600) };
      if (data.scenarioResult != null) {
        if (status !== "finalized" || data.outcome) invalid();
        const key = choice(data.scenarioResult, Object.keys(scenarioResults));
        payload.note = ("Resultado do cenário: " + scenarioResults[key] + "\n" + payload.note).trimEnd();
      }
      if (status === "finalized" && data.outcome) {
        payload.outcome = choice(data.outcome, ["target", "stop", "breakeven", "manual"]);
        if (payload.outcome === "manual") payload.exit = price(data.exit);
      }
      break;
    }
    case "grant":
    case "follow":
      payload = { analyst: id(data.analyst), enabled: flag(data.enabled) };
      break;
    case "react":
      payload = { id: id(data.id), kind: choice(data.kind, ["like", "save"]), enabled: flag(data.enabled) };
      break;
    case "delete_comment":
      payload = { id: id(data.id), commentId: id(data.commentId) };
      break;
    case "comment":
      payload = { id: id(data.id), commentId: id(data.commentId), message: text(data.message, 1, 1000) };
      break;
    case "start_live": {
      const expires = Date.parse(data.expiresAt);
      const now = Date.now();
      if (!Number.isFinite(expires) || expires <= now || expires > now + 86400000)
        invalid("Escolha um encerramento nas próximas 24 horas.");
      payload = { zoomUrl: zoomLink(data.zoomUrl), expiresAt: new Date(expires).toISOString() };
      break;
    }
    case "end_live":
    case "presence":
      payload = {};
      break;
    case "grant_profile_role":
      payload = { analyst: id(data.analyst), role: choice(data.role, ["mentor", "student"]), enabled: flag(data.enabled) };
      break;
    case "save_profile": {
      const extended = Object.hasOwn(data, "details") || Object.hasOwn(data, "username");
      payload = { name: text(data.name, extended ? 1 : 0, 80) || null, bio: text(data.bio, 0, 300) };
      if (extended) {
        payload.username = profileUsername(data.username);
        payload.details = profileDetails(data.details);
      }
      if (Object.hasOwn(data, "portrait")) {
        if (data.portrait !== null) imageBytes(data.portrait, "uma foto", 32000);
        payload.portrait = data.portrait;
      }
      break;
    }
    case "set_portrait":
      if (data.portrait !== null) imageBytes(data.portrait, "uma foto", 32000);
      payload = { portrait: data.portrait };
      break;
    default:
      invalid("Ação da comunidade inválida.");
  }
  return { action, payload };
}
function createCommunity({ request, admin }) {
  return async function community(current, method, input) {
    const command = method === "GET" ? readCommand(input) : writeCommand(input);
    if (["profile_roles", "grant_profile_role", "roles", "grant", "live_settings", "start_live", "end_live"].includes(command.action)) admin(current);
    const result = await request("/rest/v1/rpc/elitex_community", {
      admin: true,
      method: "POST",
      data: { viewer: current.user.id, operation: command.action, payload: command.payload },
    });
    if (command.action === "chart") return { image: imageBytes(result?.chart, "um gráfico", 360000) };
    if (command.action === "portrait") return { image: imageBytes(result?.image, "uma foto", 32000) };
    for (const post of result?.posts || []) {
      if (post.entry != null || post.status !== "finalized") continue;
      const [header, ...lines] = (post.update_note || "").split("\n");
      const key = Object.keys(scenarioResults).find(k => header === "Resultado do cenário: " + scenarioResults[k]);
      if (key) {
        post.scenarioResult = key;
        post.update_note = lines.join("\n");
      }
    }
    return { result };
  };
}
module.exports = { createCommunity };
