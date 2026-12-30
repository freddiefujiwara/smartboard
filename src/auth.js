// Sign-in client for /faceboard-widget/.
//
// Same shape as /presence/: Google sign-in is exchanged for a
// 30-day owner session, a magic link (#share=...) works without a
// Google account for one month, and no secret is embedded in this
// frontend. The statusboard-gas token itself is delivered by the
// GAS only after sign-in (action=smartboard_token) and kept in
// memory only, never in storage.

export function parseShareToken(hash) {
  if (typeof hash !== "string" || !hash) return "";
  const fragment = hash.startsWith("#") ? hash.slice(1) : hash;
  for (const part of fragment.split("&")) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq) === "share") {
      try {
        return decodeURIComponent(part.slice(eq + 1));
      } catch {
        return "";
      }
    }
  }
  return "";
}

export function buildShareUrl(baseUrl, token) {
  if (!token) return baseUrl;
  return `${baseUrl}#share=${encodeURIComponent(token)}`;
}

export function isPast(iso, nowMs) {
  const at = Date.parse(iso);
  return Number.isNaN(at) || at <= nowMs;
}

export function authErrorOf(json) {
  return json && (json.status === 401 || json.status === 403)
    ? json.status
    : null;
}

export function buildApiUrl(endpoint, params) {
  const url = new URL(endpoint);
  for (const [key, value] of Object.entries(params)) {
    if (value) url.searchParams.set(key, value);
  }
  return url.toString();
}

// Decide the starting auth mode from storage + URL hash, mirroring
// presence: a live owner session wins, else a magic-link token
// from the hash or sessionStorage, else the login gate. Returns
// the mode plus the side effects the caller must apply, so this
// stays pure and testable.
export function initialAuthState({ hash, sessionToken, sessionExpiresAt, shareToken, nowMs }) {
  const fromHash = parseShareToken(hash);
  if (sessionToken && !isPast(sessionExpiresAt, nowMs)) {
    return {
      mode: "owner",
      clearSession: false,
      clearHash: Boolean(fromHash),
      storeShareToken: "",
      expiredSession: false,
    };
  }
  const share = fromHash || shareToken || "";
  return {
    mode: share ? "share" : "none",
    clearSession: Boolean(sessionToken),
    clearHash: Boolean(fromHash),
    storeShareToken: fromHash,
    expiredSession: Boolean(sessionToken),
  };
}

// What an auth failure means for the current mode: a magic link
// lands on the expired-link screen, an owner session returns to
// the login gate.
export function authFailureState(mode) {
  if (mode === "share") return { mode: "none", shareExpired: true };
  return { mode: "none", shareExpired: false };
}
