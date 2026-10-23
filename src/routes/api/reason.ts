import { createFileRoute } from "@tanstack/react-router";
import { handleReasonRequest } from "@/lib/server/reason-proxy";

// The IncidentGPT backend's reasoning proxy (backend repo, ADR-009): a shared-token route that forwards a
// chat-completions request to the Lovable AI gateway with this project's own key. All the rules live in
// `reason-proxy.ts`, which is tested; this file only hands it the request and the server environment.
export const Route = createFileRoute("/api/reason")({
  server: {
    handlers: {
      GET: ({ request }) => handleReasonRequest(request, { env: process.env }),
      POST: ({ request }) => handleReasonRequest(request, { env: process.env }),
    },
  },
});
