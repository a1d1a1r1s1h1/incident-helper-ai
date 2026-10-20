/**
 * The gate in front of every IncidentGPT server function.
 *
 * Two checks, in order: Lovable's own `requireSupabaseAuth` (a valid Supabase
 * session token), then `requireOperator` (the account is a verified email on the
 * INCIDENTGPT_OPERATOR_EMAILS allowlist -- see operator-policy.ts). Both fail
 * closed. This is the frontend server's gate; the backend independently requires
 * its own service token.
 *
 * Every IncidentGPT server function must be declared as
 * `createServerFn({ method: "POST" }).middleware([requireOperator])`, literally,
 * in its own *.functions.ts file. It cannot be wrapped in a helper: TanStack
 * Start's compiler only recognises `createServerFn` written in the same file, and
 * a wrapper makes it treat the handler as ordinary browser code (the handler body
 * ships to the browser and the middleware never attaches). guard.test.ts fails if
 * any function in this folder lacks the middleware, and scripts/check-bundle.mjs
 * checks what was actually built.
 */
import { createMiddleware } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { isOperator, type OperatorClaims } from "./operator-policy";

export const requireOperator = createMiddleware({ type: "function" })
  .middleware([requireSupabaseAuth])
  .server(async ({ next, context }) => {
    const claims = context.claims as OperatorClaims;
    if (!isOperator(claims, process.env.INCIDENTGPT_OPERATOR_EMAILS)) {
      // Deliberately generic: it must not reveal whether an allowlist exists.
      throw new Error("Forbidden: this account is not an authorized IncidentGPT operator");
    }
    // Passed on so the backend's audit trail can record who the server acted for
    // (a claim the backend carries but does not trust).
    return next({ context: { operatorEmail: String(claims?.email).trim().toLowerCase() } });
  });
