import { describe, expect, it } from "vitest";
import { isOperator, parseAllowlist } from "./operator-policy";

const verified = (email: string) => ({ email, user_metadata: { email_verified: true } });

describe("who may use the IncidentGPT views", () => {
  it("admits a verified email on the allowlist", () => {
    expect(isOperator(verified("operator@example.com"), "operator@example.com")).toBe(true);
  });

  it("is case-insensitive and ignores whitespace around entries", () => {
    expect(
      isOperator(verified("Operator@Example.COM"), "  other@example.com ,  operator@example.com  "),
    ).toBe(true);
  });

  it("refuses an email that is not on the list", () => {
    expect(isOperator(verified("stranger@example.com"), "operator@example.com")).toBe(false);
  });

  it("matches the whole address, never a substring or a lookalike", () => {
    const list = "operator@example.com";
    for (const email of [
      "xoperator@example.com",
      "operator@example.com.evil.test",
      "operator@example.co",
      "operator+tag@example.com",
    ]) {
      expect(isOperator(verified(email), list)).toBe(false);
    }
  });
});

describe("it fails closed", () => {
  it("admits nobody when no allowlist is configured", () => {
    for (const unset of [undefined, "", "   ", ",", " , ,"]) {
      expect(isOperator(verified("operator@example.com"), unset)).toBe(false);
    }
  });

  it("admits nobody whose email is not verified", () => {
    const list = "operator@example.com";
    expect(isOperator({ email: "operator@example.com" }, list)).toBe(false);
    expect(isOperator({ email: "operator@example.com", user_metadata: {} }, list)).toBe(false);
    expect(
      isOperator({ email: "operator@example.com", user_metadata: { email_verified: false } }, list),
    ).toBe(false);
    expect(
      isOperator(
        { email: "operator@example.com", user_metadata: { email_verified: "true" } },
        list,
      ),
    ).toBe(false);
  });

  it("admits nobody anonymous, even if the claims carry an allowlisted email", () => {
    expect(
      isOperator(
        { ...verified("operator@example.com"), is_anonymous: true },
        "operator@example.com",
      ),
    ).toBe(false);
  });

  it("admits nobody without an email, or without claims", () => {
    expect(isOperator({ user_metadata: { email_verified: true } }, "operator@example.com")).toBe(
      false,
    );
    expect(
      isOperator({ email: "", user_metadata: { email_verified: true } }, "operator@example.com"),
    ).toBe(false);
    expect(isOperator(undefined, "operator@example.com")).toBe(false);
    expect(isOperator(null, "operator@example.com")).toBe(false);
  });

  it("does not treat a wildcard as a wildcard", () => {
    expect(isOperator(verified("anyone@example.com"), "*")).toBe(false);
    expect(isOperator(verified("anyone@example.com"), "*@example.com")).toBe(false);
  });
});

describe("parseAllowlist", () => {
  it("splits, trims, lowercases and drops blanks", () => {
    expect([...parseAllowlist(" A@x.com ,, b@Y.com , ")]).toEqual(["a@x.com", "b@y.com"]);
  });

  it("is empty for nothing", () => {
    expect(parseAllowlist(undefined).size).toBe(0);
  });
});
