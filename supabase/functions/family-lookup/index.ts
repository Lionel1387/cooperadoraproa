import { createClient } from "npm:@supabase/supabase-js@2";

const allowedOrigins = new Set(
  (Deno.env.get("ALLOWED_ORIGINS") ?? Deno.env.get("ALLOWED_ORIGIN") ?? "")
    .split(",")
    .map((origin) => origin.trim().replace(/\/+$/, ""))
    .filter(Boolean),
);

function corsHeadersFor(origin: string | null) {
  const headers: Record<string, string> = {
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
    "Vary": "Origin",
  };
  if (origin && allowedOrigins.has(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

function jsonResponse(status: number, body: Record<string, unknown>, origin: string | null) {
  return new Response(JSON.stringify(body), { status, headers: corsHeadersFor(origin) });
}

async function sha256(value: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256(secret: string, value: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(signature), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  const origin = request.headers.get("origin");
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeadersFor(origin) });
  }
  if (request.method !== "POST") {
    return jsonResponse(405, { error: "Método no permitido." }, origin);
  }

  if (!origin || !allowedOrigins.has(origin)) {
    return jsonResponse(403, { error: "Origen no autorizado." }, origin);
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > 2048) {
    return jsonResponse(413, { error: "Solicitud demasiado grande." }, origin);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const rateLimitSecret = Deno.env.get("RATE_LIMIT_HASH_SECRET");
  if (!supabaseUrl || !serviceRoleKey || !rateLimitSecret) {
    console.error("Faltan secretos requeridos para family-lookup.");
    return jsonResponse(500, { error: "La consulta no está disponible por el momento." }, origin);
  }

  const forwardedFor = request.headers.get("x-forwarded-for");
  const clientIp = forwardedFor?.split(",").pop()?.trim();
  if (!clientIp) {
    return jsonResponse(400, { error: "No se pudo validar la solicitud." }, origin);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  let input: { dni?: unknown; code?: unknown } = {};
  try {
    input = await request.json();
  } catch {
    // Count malformed requests against the IP limit before returning an error.
  }

  const dni = typeof input.dni === "string" ? input.dni.replace(/\D/g, "") : "";
  const code = typeof input.code === "string" ? input.code.trim() : "";
  const ipKeyHash = await hmacSha256(rateLimitSecret, `ip:${clientIp}`);
  const dniKeyHash = await hmacSha256(rateLimitSecret, `dni:${/^\d{7,9}$/.test(dni) ? dni : "invalid"}`);
  const { data: allowed, error: rateLimitError } = await supabase.rpc(
    "consume_family_lookup_rate_limit",
    { p_ip_key_hash: ipKeyHash, p_dni_key_hash: dniKeyHash },
  );

  if (rateLimitError) {
    console.error("Falló la validación del límite de consultas.", rateLimitError.message);
    return jsonResponse(503, { error: "La consulta no está disponible por el momento." }, origin);
  }
  if (!allowed) {
    return jsonResponse(429, { error: "Demasiados intentos. Esperá unos minutos y probá otra vez." }, origin);
  }
  if (!/^\d{7,9}$/.test(dni) || !/^[A-Za-z0-9-]{16,80}$/.test(code)) {
    return jsonResponse(400, { error: "Ingresá un DNI y código válidos." }, origin);
  }

  const codeHash = await sha256(code);
  const { data, error } = await supabase.rpc("lookup_student_payments", {
    p_dni: dni,
    p_code_hash: codeHash,
  });

  if (error) {
    console.error("Falló la consulta familiar.", error.message);
    return jsonResponse(503, { error: "La consulta no está disponible por el momento." }, origin);
  }
  if (!data) {
    return jsonResponse(404, { error: "No encontramos coincidencias. Revisá los datos o contactá a la cooperadora." }, origin);
  }

  return jsonResponse(200, data, origin);
});
