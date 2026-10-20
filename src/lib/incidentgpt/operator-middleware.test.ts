import { afterEach, describe, expect, it, vi } from "vitest";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { requireOperator } from "./operator-middleware";

// These call the middleware's real server callback with controlled claims, so they
// exercise the actual enforcement code, not a copy of it. (The HTTP layer, the
// Supabase token check and CSRF are the framework's; the decision is ours.)
type ServerCallback = (args: {
  next: (options: { context: Record<string, unknown> }) => Promise<unknown>;
  context: Record<string, unknown>;
}) => Promise<unknown>;

const internals = requireOperator as unknown as {
  options: { middleware: unknown[]; server: ServerCallback };
};

const verified = (email: string) => ({ email, user_metadata: { email_verified: true } });

async function call(claims: unknown, allowlist: string | undefined) {
  vi.stubEnv("INCIDENTGPT_OPERATOR_EMAILS", allowlist ?? "");
  const next = vi.fn(async (options: { context: Record<string, unknown> }) => options);
  const outcome = await internals.options.server({ next, context: { claims } });
  return { next, outcome };
}

afterEach(() => vi.unstubAllEnvs());

describe("the operator middleware", () => {
  it("requires a valid Supabase session first, before it looks at who the user is", () => {
    expect(internals.options.middleware).toContain(requireSupabaseAuth);
  });

  it("lets an allowlisted, verified operator through, passing on their email", async () => {
    const { next } = await call(verified("Operator@Example.com"), "operator@example.com");
    expect(next).toHaveBeenCalledOnce();
    expect(next.mock.calls[0]![0]).toEqual({ context: { operatorEmail: "operator@example.com" } });
  });

  it("turns away an account that is not on the allowlist, without calling the function", async () => {
    const next = vi.fn();
    vi.stubEnv("INCIDENTGPT_OPERATOR_EMAILS", "operator@example.com");
    await expect(
      internals.options.server({ next, context: { claims: verified("stranger@example.com") } }),
    ).rejects.toThrow(/Forbidden/);
    expect(next).not.toHaveBeenCalled();
  });

  it("turns everyone away when no allowlist is configured", async () => {
    await expect(call(verified("operator@example.com"), undefined)).rejects.toThrow(/Forbidden/);
  });

  it("turns away an unverified account even if its email is on the list", async () => {
    await expect(
      call({ email: "operator@example.com", user_metadata: {} }, "operator@example.com"),
    ).rejects.toThrow(/Forbidden/);
  });

  it("turns away an anonymous session", async () => {
    await expect(
      call({ ...verified("operator@example.com"), is_anonymous: true }, "operator@example.com"),
    ).rejects.toThrow(/Forbidden/);
  });

  it("does not reveal the allowlist or any address in its refusal", async () => {
    vi.stubEnv("INCIDENTGPT_OPERATOR_EMAILS", "secret.operator@example.com");
    const error = await internals.options
      .server({ next: vi.fn(), context: { claims: verified("stranger@example.com") } })
      .catch((e: Error) => e);
    expect((error as Error).message).not.toMatch(/secret\.operator|stranger@|allowlist/i);
  });
});
