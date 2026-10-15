/**
 * Who may use the IncidentGPT views: an explicit allowlist of verified emails.
 *
 * Pure and dependency-free so it can be tested exhaustively. It is the frontend
 * server's gate (the first of two: the backend separately requires a service token
 * and will verify the human itself before any remediation).
 *
 * Fail-closed by design: no allowlist configured means nobody is admitted, and an
 * unverified, anonymous or email-less account is never admitted whatever the list
 * says. Without the email_verified check, anyone could sign up with an
 * allowlisted address they do not own.
 */
export type OperatorClaims =
  | {
      email?: string | null;
      is_anonymous?: boolean;
      user_metadata?: { email_verified?: unknown } | null;
    }
  | null
  | undefined;

export function parseAllowlist(raw: string | undefined): Set<string> {
  return new Set(
    (raw ?? "")
      .split(",")
      .map((entry) => entry.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isOperator(claims: OperatorClaims, allowlist: string | undefined): boolean {
  const allowed = parseAllowlist(allowlist);
  if (allowed.size === 0 || !claims) return false;
  if (claims.is_anonymous === true) return false;
  const email = typeof claims.email === "string" ? claims.email.trim().toLowerCase() : "";
  if (!email) return false;
  // Strictly boolean true: the string "true" is not verification.
  if (claims.user_metadata?.email_verified !== true) return false;
  return allowed.has(email);
}
