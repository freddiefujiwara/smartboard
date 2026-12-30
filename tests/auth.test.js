import { describe, expect, it } from "vitest";
import {
  authErrorOf,
  authFailureState,
  buildApiUrl,
  buildShareUrl,
  initialAuthState,
  isPast,
  parseShareToken,
} from "../src/auth.js";

// All fixture values are dummy data.
describe("share token parsing", () => {
  it("extracts #share= and tolerates junk", () => {
    expect(parseShareToken("#share=dummy-token")).toBe("dummy-token");
    expect(parseShareToken("#x=1&share=a%20b")).toBe("a b");
    expect(parseShareToken("share=dummy")).toBe("dummy");
    expect(parseShareToken("#share=%E0%A4%A")).toBe("");
    expect(parseShareToken("#other=1")).toBe("");
    expect(parseShareToken("#share")).toBe("");
    expect(parseShareToken("")).toBe("");
    expect(parseShareToken(null)).toBe("");
  });

  it("builds share URLs", () => {
    expect(buildShareUrl("https://example.com/faceboard-widget/", "a b"))
      .toBe("https://example.com/faceboard-widget/#share=a%20b");
    expect(buildShareUrl("https://example.com/faceboard-widget/", ""))
      .toBe("https://example.com/faceboard-widget/");
  });
});

describe("initialAuthState", () => {
  const nowMs = Date.parse("2030-01-02T03:04:05Z");
  const live = "2030-02-01T00:00:00Z";
  const dead = "2029-01-01T00:00:00Z";

  it("a live owner session wins over a magic link", () => {
    expect(initialAuthState({
      hash: "#share=dummy", sessionToken: "s", sessionExpiresAt: live,
      shareToken: "", nowMs,
    })).toEqual({
      mode: "owner", clearSession: false, clearHash: true,
      storeShareToken: "", expiredSession: false,
    });
  });

  it("magic link from hash or storage", () => {
    expect(initialAuthState({
      hash: "#share=dummy", sessionToken: "", sessionExpiresAt: "",
      shareToken: "", nowMs,
    }).mode).toBe("share");
    expect(initialAuthState({
      hash: "", sessionToken: "", sessionExpiresAt: "",
      shareToken: "dummy", nowMs,
    }).mode).toBe("share");
  });

  it("expired session falls back to link or gate", () => {
    const withLink = initialAuthState({
      hash: "#share=dummy", sessionToken: "s", sessionExpiresAt: dead,
      shareToken: "", nowMs,
    });
    expect(withLink.mode).toBe("share");
    expect(withLink.clearSession).toBe(true);
    expect(withLink.storeShareToken).toBe("dummy");
    const gate = initialAuthState({
      hash: "", sessionToken: "s", sessionExpiresAt: dead,
      shareToken: "", nowMs,
    });
    expect(gate.mode).toBe("none");
    expect(gate.expiredSession).toBe(true);
    expect(initialAuthState({
      hash: "", sessionToken: "", sessionExpiresAt: "",
      shareToken: "", nowMs,
    })).toEqual({
      mode: "none", clearSession: false, clearHash: false,
      storeShareToken: "", expiredSession: false,
    });
  });
});

describe("helpers", () => {
  it("isPast / authErrorOf / authFailureState / buildApiUrl", () => {
    const nowMs = Date.parse("2030-01-02T03:04:05Z");
    expect(isPast("2030-02-01T00:00:00Z", nowMs)).toBe(false);
    expect(isPast("2029-01-01T00:00:00Z", nowMs)).toBe(true);
    expect(isPast("junk", nowMs)).toBe(true);
    expect(authErrorOf({ status: 401 })).toBe(401);
    expect(authErrorOf({ status: 403 })).toBe(403);
    expect(authErrorOf({ status: 200 })).toBeNull();
    expect(authErrorOf(null)).toBeNull();
    expect(authFailureState("share")).toEqual({ mode: "none", shareExpired: true });
    expect(authFailureState("owner")).toEqual({ mode: "none", shareExpired: false });
    expect(buildApiUrl("https://example.com/exec", { action: "x", token: "", t: "1" }))
      .toBe("https://example.com/exec?action=x&t=1");
  });
});
