/**
 * Netlify Function: Airtable Proxy
 * - Hides Airtable secrets from the browser
 * - Whitelists allowed tables
 * - Supports GET, POST, PATCH
 * 
 * Required Netlify environment variables:
 * - AIRTABLE_API_KEY
 * - AIRTABLE_BASE_ID
 * - (optional) AIRTABLE_ALLOWED_TABLES: comma-separated table IDs (e.g. "tblA,...")
 */
exports.handler = async (event) => {
  const allowedMethods = new Set(["GET", "POST", "PATCH", "OPTIONS"]);
  const origin = event.headers.origin || "*";

  // CORS preflight
  if (event.httpMethod === "OPTIONS") {
    return {
      statusCode: 200,
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
        "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
      },
      body: "",
    };
  }

  if (!allowedMethods.has(event.httpMethod)) {
    return {
      statusCode: 405,
      headers: { "Access-Control-Allow-Origin": origin },
      body: "Method Not Allowed",
    };
  }

  try {
    const { AIRTABLE_API_KEY, AIRTABLE_BASE_ID, AIRTABLE_ALLOWED_TABLES } = process.env;

    if (!AIRTABLE_API_KEY || !AIRTABLE_BASE_ID) {
      return {
        statusCode: 500,
        headers: { "Access-Control-Allow-Origin": origin },
        body: "Server not configured: missing Airtable env vars",
      };
    }

    const qs = new URLSearchParams(event.queryStringParameters || {});
    const table = qs.get("table") || "";
    const recordId = qs.get("recordId");

    // Basic allowlist
    const allowed = (AIRTABLE_ALLOWED_TABLES || "").split(",").map(s => s.trim()).filter(Boolean);
    if (allowed.length && !allowed.includes(table)) {
      return {
        statusCode: 400,
        headers: { "Access-Control-Allow-Origin": origin },
        body: "Table not allowed",
      };
    }

    if (!table) {
      return {
        statusCode: 400,
        headers: { "Access-Control-Allow-Origin": origin },
        body: "Missing required query parameter: table",
      };
    }

    if (recordId && !/^rec[0-9A-Za-z]+$/.test(recordId)) {
      return {
        statusCode: 400,
        headers: { "Access-Control-Allow-Origin": origin },
        body: "Invalid recordId",
      };
    }

    // Build Airtable URL
    const baseUrl = new URL(`https://api.airtable.com/v0/${encodeURIComponent(AIRTABLE_BASE_ID)}/${encodeURIComponent(table)}`);

    // Forward all client query params except control params
    qs.delete("table");
    qs.delete("recordId");
    for (const [k, v] of qs.entries()) {
      baseUrl.searchParams.append(k, v);
    }

    const url = recordId ? `${baseUrl.href}/${encodeURIComponent(recordId)}` : baseUrl.href;

    // Prepare request
    const init = {
      method: event.httpMethod,
      headers: {
        "Authorization": `Bearer ${AIRTABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
    };

    // Only send body for POST/PATCH
    if ((event.httpMethod === "POST" || event.httpMethod === "PATCH") && event.body) {
      init.body = event.body;
    } else {
      delete init.body;
    }

    const res = await fetch(url, init);
    const contentType = res.headers.get("content-type") || "application/json";
    const text = await res.text();

    return {
      statusCode: res.status,
      headers: {
        "Content-Type": contentType,
        "Access-Control-Allow-Origin": origin,
      },
      body: text,
    };
  } catch (e) {
    return {
      statusCode: 500,
      headers: { "Access-Control-Allow-Origin": origin },
      body: `Proxy error: ${e.message}`,
    };
  }
};
