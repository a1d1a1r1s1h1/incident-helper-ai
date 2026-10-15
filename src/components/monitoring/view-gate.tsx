import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { setFixtureMode, type ViewState } from "@/lib/incidentgpt/data-mode";
import { DataState } from "./primitives";

const HINTS: Record<string, string> = {
  not_configured:
    "On the server, set INCIDENTGPT_API_URL and INCIDENTGPT_API_TOKEN (see AGENTS.md).",
  unreachable:
    "Check that the IncidentGPT backend is running and that this server can reach it (locally: ./scripts/host.sh in the backend repo). If this app is hosted, also check that your laptop is on and that the port-forward, the gateway and the tunnel are running.",
  unauthorized:
    "This server's IncidentGPT token was rejected. Check INCIDENTGPT_API_TOKEN against the backend's INCIDENTGPT_API_TOKENS.",
  forbidden: "This server's IncidentGPT token does not have the scope this needs.",
  bad_request: "That request was not valid.",
  bad_response:
    "The backend and this app disagree about the API contract. Update whichever one is older.",
  upstream: "The backend reported an error. Check its logs.",
  request_failed: "The request to this app's server failed.",
};

function DemoPreview() {
  return (
    <div className="flex justify-center">
      <Button variant="outline" size="sm" onClick={() => setFixtureMode(true)}>
        Preview layout with demo data
      </Button>
    </div>
  );
}

/**
 * Renders the right state for a view. Only "live" and "fixture" render the page;
 * every other state says what is wrong and never shows data in its place. The demo
 * preview is an explicit button, never an automatic fallback.
 */
export function ViewGate<T>({
  view,
  children,
}: {
  view: ViewState<T>;
  children: (data: T) => ReactNode;
}) {
  switch (view.status) {
    case "live":
    case "fixture":
      return <>{children(view.data)}</>;
    case "loading":
      return <DataState kind="loading" />;
    case "not_found":
      return <DataState kind="not_found" />;
    case "forbidden":
      return (
        <DataState
          kind="forbidden"
          body={
            <>
              {view.message}. Ask for your email to be added to{" "}
              <code className="font-mono">INCIDENTGPT_OPERATOR_EMAILS</code> on the server.
            </>
          }
        />
      );
    case "unavailable":
      return (
        <div className="space-y-3">
          <DataState
            kind="unavailable"
            body={`${view.what} is not provided by the IncidentGPT backend API yet. Nothing is estimated or simulated here.`}
          />
          <DemoPreview />
        </div>
      );
    case "disconnected":
      return (
        <div className="space-y-3">
          <DataState
            kind="disconnected"
            body={
              <>
                {view.message}. {HINTS[view.kind]}
              </>
            }
          />
          <DemoPreview />
        </div>
      );
    case "error":
      return (
        <DataState
          kind="error"
          body={
            <>
              {view.message}. {HINTS[view.kind]} Demo data is never substituted.
            </>
          }
        />
      );
  }
}

export function pageHead(title: string, description: string) {
  return {
    meta: [
      { title: `${title} — incidentGPT` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} — incidentGPT` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  };
}
