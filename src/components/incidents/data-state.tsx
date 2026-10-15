import type { ApiFailureKind, DataSource } from "@/lib/incidentgpt/schemas";
import { cn } from "@/lib/utils";

/**
 * Says where the data on screen came from. Recorded sample data is labelled loudly
 * so it can never be mistaken for the live cluster.
 */
export function SourceBanner({ source, fetchedAt }: { source: DataSource; fetchedAt?: string }) {
  if (source === "fixture") {
    return (
      <div
        role="status"
        className="rounded-md border border-warning/50 bg-warning/10 px-3 py-2 text-sm text-warning"
      >
        <strong>Recorded sample data — not live.</strong> This server is in fixture mode, so this is
        a saved copy of a past incident, not the cluster&apos;s current state.
      </div>
    );
  }
  return (
    <div role="status" className="flex items-center gap-2 font-mono text-xs text-muted-foreground">
      <span className="inline-block size-2 rounded-full bg-success" aria-hidden="true" />
      Live data from IncidentGPT
      {fetchedAt ? ` · updated ${new Date(fetchedAt).toISOString().slice(11, 19)} UTC` : ""}
    </div>
  );
}

const HINTS: Record<ApiFailureKind, string> = {
  not_configured:
    "On the server, set INCIDENTGPT_API_URL and INCIDENTGPT_API_TOKEN (see AGENTS.md). To look at recorded sample data on purpose, set INCIDENTGPT_API_MODE=fixture.",
  unreachable:
    "Check that the IncidentGPT backend is running and that this server can reach it (locally: start the port-forward with ./scripts/host.sh in the backend repo).",
  unauthorized:
    "This server's IncidentGPT token was rejected. Check INCIDENTGPT_API_TOKEN against the backend's INCIDENTGPT_API_TOKENS.",
  forbidden: "This server's IncidentGPT token does not have the scope this needs.",
  not_found: "There is no incident with that id.",
  bad_request: "That request was not valid.",
  bad_response:
    "The backend and this app disagree about the API contract. Update whichever one is older.",
  upstream: "The backend reported an error. Check its logs.",
};

/** A failed request, with what to check. Never offers sample data in its place. */
export function LoadError({ error }: { error: { kind: ApiFailureKind; message: string } }) {
  return (
    <div
      role="alert"
      className={cn("rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm")}
    >
      <p className="font-medium">{error.message}</p>
      <p className="mt-1 text-muted-foreground">{HINTS[error.kind]}</p>
    </div>
  );
}

/** The account is signed in but is not an allowlisted operator. */
export function AccessDenied({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="rounded-md border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm"
    >
      <p className="font-medium">{message}</p>
      <p className="mt-1 text-muted-foreground">
        You are signed in, but this account is not an authorized IncidentGPT operator. Ask for your
        email to be added to INCIDENTGPT_OPERATOR_EMAILS on the server.
      </p>
    </div>
  );
}
