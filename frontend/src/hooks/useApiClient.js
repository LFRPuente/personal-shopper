import { V, Zs } from "../utils.js";
import { trackApiActivity } from "../apiActivity.js";

export function stripHtmlText(value) {
  return String(value || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getReadableServerMessage(
  value,
  fallback = "No se pudo completar la solicitud.",
) {
  const raw = String(value || "").trim();
  if (!raw) return fallback;
  if (/<!doctype html/i.test(raw) || /<html[\s>]/i.test(raw)) {
    const titleMatch = raw.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const title = stripHtmlText(titleMatch ? titleMatch[1] : "");
    if (/bad gateway|502/i.test(title) || /bad gateway|502/i.test(raw)) {
      return "El servidor respondio 502 Bad Gateway. Revisa que la URL de WAHA este activa y que no sea la URL de PS.";
    }
    return title
      ? `El servidor regreso HTML en lugar de JSON: ${title}`
      : "El servidor regreso una pagina HTML en lugar de JSON.";
  }
  return raw.length > 400 ? `${raw.slice(0, 400).trim()}...` : raw;
}

export function getApiErrorMessage(
  error,
  fallback = "No se pudo completar la solicitud.",
) {
  const payload = error && error.payload;
  return getReadableServerMessage(
    (payload && (payload.error || payload.detail || payload.message)) ||
      (error && error.message),
    fallback,
  );
}

async function parseApiResponse(response) {
  if (response.status === 204) return null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    try {
      return await response.json();
    } catch {
      return null;
    }
  }
  const text = await response.text();
  return text ? { detail: getReadableServerMessage(text) } : null;
}

function createApiError(response, payload) {
  const error = new Error(
    (payload && (payload.detail || payload.message)) || `HTTP ${response.status}`,
  );
  error.status = response.status;
  error.payload = payload;
  return error;
}

export const ACCESS_TOKEN_KEY = "access_token";
export const REFRESH_TOKEN_KEY = "refresh_token";

// One renewal at a time: requests that expire together wait for the same new session.
let renewalInFlight = null;

async function renewAccessToken() {
  const refresh = localStorage.getItem(REFRESH_TOKEN_KEY);
  if (!refresh) return null;
  if (!renewalInFlight) {
    renewalInFlight = (async () => {
      try {
        const response = await fetch(`${Zs}/token/refresh/`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ refresh }),
        });
        const payload = await parseApiResponse(response);
        if (!response.ok || !payload || !payload.access) {
          localStorage.removeItem(REFRESH_TOKEN_KEY);
          return null;
        }
        localStorage.setItem(ACCESS_TOKEN_KEY, payload.access);
        if (payload.refresh) localStorage.setItem(REFRESH_TOKEN_KEY, payload.refresh);
        return payload.access;
      } catch {
        return null;
      } finally {
        renewalInFlight = null;
      }
    })();
  }
  return renewalInFlight;
}

export function useApiClient(accessToken, handleUnauthorized, onAccessTokenRenewed = () => {}) {
  const apiFetch = V.useCallback(
    // Counted while it runs, so the app can show "Actualizando…".
    (path, options = {}) => trackApiActivity(async () => {
      const { skipUnauthorizedLogout = false, ...fetchOptions } = options;
      const send = (token) => {
        const headers = { "Content-Type": "application/json" };
        if (token) headers.Authorization = `Bearer ${token}`;
        if (fetchOptions.body instanceof FormData) delete headers["Content-Type"];
        return fetch(`${Zs}${path}`, { ...fetchOptions, headers });
      };
      // The saved session is the newest one, even if this copy of the client is older.
      const token = accessToken ? localStorage.getItem(ACCESS_TOKEN_KEY) || accessToken : null;
      let response = await send(token);
      let payload = await parseApiResponse(response);
      const sessionExpired = () =>
        response.status === 401 &&
        payload &&
        String(payload.code || "").toLowerCase() === "token_not_valid";
      if (token && sessionExpired()) {
        // A request that left before another one renewed only needs the newer session.
        const saved = localStorage.getItem(ACCESS_TOKEN_KEY);
        const renewed = saved && saved !== token ? saved : await renewAccessToken();
        if (renewed) {
          onAccessTokenRenewed(renewed);
          response = await send(renewed);
          payload = await parseApiResponse(response);
        }
      }
      if (response.status === 401) {
        if (!skipUnauthorizedLogout || sessionExpired()) handleUnauthorized();
        throw createApiError(response, payload);
      }
      if (!response.ok) throw createApiError(response, payload);
      return payload;
    }),
    [accessToken, handleUnauthorized, onAccessTokenRenewed],
  );

  const publicApiFetch = V.useCallback(async (path, options = {}) => {
    const headers = { "Content-Type": "application/json" };
    if (options.body instanceof FormData) delete headers["Content-Type"];
    const response = await fetch(`${Zs}${path}`, { ...options, headers });
    const payload = await parseApiResponse(response);
    if (!response.ok) throw createApiError(response, payload);
    return payload;
  }, []);

  return { apiFetch, publicApiFetch };
}
