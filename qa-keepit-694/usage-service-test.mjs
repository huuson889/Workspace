function createUsageHandler({ verify, rpc, fetchImpl = fetch }) {
  const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization,apikey,content-type", "Access-Control-Allow-Methods": "POST,OPTIONS", "Cache-Control": "no-store" };
  const reply = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, "Content-Type": "application/json" } });
  const uuid = (x) => typeof x === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
  const lang = (x) => typeof x === "string" && /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/i.test(x);
  const hash = async (text) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))), (b) => b.toString(16).padStart(2, "0")).join("");
  const safe = /* @__PURE__ */ new Set(["usage_not_ready", "usage_daily_limit", "usage_monthly_limit", "usage_gift_limit", "usage_lesson_length", "usage_expired", "usage_idempotency", "usage_invalid", "usage_rate_limit", "verified_login_required"]);
  async function limited(response, max, error = "usage_provider") {
    const reader = response.body?.getReader();
    if (!reader) throw Error("usage_provider");
    const parts = [], size = { n: 0 };
    try {
      for (; ; ) {
        const { done, value } = await reader.read();
        if (done) break;
        size.n += value.length;
        if (size.n > max) throw Error(error);
        parts.push(value);
      }
    } finally {
      await reader.cancel().catch(() => {
      });
      reader.releaseLock();
    }
    const out = new Uint8Array(size.n);
    let offset = 0;
    for (const p of parts) {
      out.set(p, offset);
      offset += p.length;
    }
    return out;
  }
  return async (request) => {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (request.method !== "POST") return reply({ error: "usage_invalid" }, 405);
    let user, body, reserved = false, requestId = "", committing = false;
    try {
      const token = request.headers.get("Authorization")?.match(/^Bearer ([^\s]+)$/)?.[1];
      if (!token) return reply({ error: "verified_login_required" }, 401);
      user = await verify(token);
      if (!uuid(user?.id) || !user?.email_confirmed_at) return reply({ error: "verified_login_required" }, 401);
      if (Number(request.headers.get("Content-Length") || 0) > 4e4) return reply({ error: "usage_invalid" }, 400);
      const bytes = await limited(request, 4e4, "usage_invalid");
      body = JSON.parse(new TextDecoder().decode(bytes));
      if (!body || typeof body !== "object" || Array.isArray(body)) return reply({ error: "usage_invalid" }, 400);
      if (!uuid(body.requestId) || !["translate", "tts"].includes(body.action) || typeof body.text !== "string" || !body.text.trim() || !lang(body.language) || body.text.length > (body.action === "tts" ? 500 : 4e3)) return reply({ error: "usage_invalid" }, 400);
      requestId = body.requestId;
      const fingerprint = await hash(JSON.stringify([body.action, body.text, body.language]));
      const held = await rpc("keepit_service_usage_reserve", { p_user: user.id, p_request: requestId, p_action: body.action, p_amount: Array.from(body.text).length, p_fingerprint: fingerprint });
      if (held.existing) {
        if (held.state === "committed") {
          const cached = await rpc("keepit_service_usage_result", { p_user: user.id, p_request: requestId });
          return cached ? reply(cached) : reply({ error: "usage_already_completed" }, 409);
        }
        return reply({ error: "usage_in_progress" }, 409);
      }
      if (held.state !== "held" || held.existing !== false) throw Error("usage_unavailable");
      reserved = true;
      let result;
      const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 18e3);
      try {
        if (body.action === "translate") {
          const url = new URL("https://translate.googleapis.com/translate_a/single");
          url.search = new URLSearchParams({ client: "gtx", sl: "auto", tl: body.language, dt: "t", q: body.text }).toString();
          const upstream = await fetchImpl(url, { signal: abort.signal, credentials: "omit", redirect: "error" });
          if (!upstream.ok) throw Error("usage_provider");
          const raw = JSON.parse(new TextDecoder().decode(await limited(upstream, 25e4))), translated = Array.isArray(raw?.[0]) ? raw[0].map((r) => r?.[0] || "").join("") : "";
          if (!translated) throw Error("usage_provider");
          result = { translated, detectedLang: typeof raw[2] === "string" ? raw[2] : "" };
        } else {
          const url = new URL("https://translate.google.com/translate_tts");
          url.search = new URLSearchParams({ ie: "UTF-8", q: body.text, tl: body.language, client: "tw-ob" }).toString();
          const upstream = await fetchImpl(url, { signal: abort.signal, credentials: "omit", redirect: "error", headers: { Referer: "https://translate.google.com/" } });
          if (!upstream.ok || !/^audio\//i.test(upstream.headers.get("Content-Type") || "")) throw Error("usage_provider");
          const audio = await limited(upstream, 512e3);
          if (!audio.length) throw Error("usage_provider");
          let binary = "";
          for (let i = 0; i < audio.length; i += 8192) binary += String.fromCharCode(...audio.subarray(i, i + 8192));
          result = { audioBase64: btoa(binary), cached: false };
        }
      } finally {
        clearTimeout(timer);
      }
      committing = true;
      const settled = await rpc("keepit_service_usage_settle", { p_user: user.id, p_request: requestId, p_commit: true, p_result: result });
      if (settled?.state !== "committed") throw Error("usage_unavailable");
      return reply(result);
    } catch (error) {
      if (reserved && !committing) await rpc("keepit_service_usage_settle", { p_user: user.id, p_request: requestId, p_commit: false, p_result: null }).catch(() => {
      });
      const message = String(error?.message || ""), code = safe.has(message) ? message : message === "usage_provider" ? "usage_provider" : "usage_unavailable";
      return reply({ error: code }, code === "verified_login_required" ? 401 : code.includes("limit") ? 429 : code === "usage_not_ready" ? 503 : code === "usage_invalid" ? 400 : 503);
    }
  };
}
if (typeof Deno !== "undefined") {
  const base = Deno.env.get("SUPABASE_URL"), service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"), anon = Deno.env.get("SUPABASE_ANON_KEY");
  const rpc = async (name, args) => {
    const r = await fetch(base + "/rest/v1/rpc/" + name, { signal: AbortSignal.timeout(1e4), method: "POST", headers: { apikey: service, Authorization: "Bearer " + service, "Content-Type": "application/json" }, body: JSON.stringify(args) });
    const d = await r.json();
    if (!r.ok) throw Error(d?.message || "usage_unavailable");
    return d;
  };
  Deno.serve(createUsageHandler({ rpc, verify: async (token) => {
    const r = await fetch(base + "/auth/v1/user", { signal: AbortSignal.timeout(1e4), headers: { apikey: anon, Authorization: "Bearer " + token } });
    if (!r.ok) return null;
    return r.json();
  } }));
}
export {
  createUsageHandler
};
