import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { setFixtureMode, type ViewData } from "@/lib/incidentgpt/data-mode";
import { DataState } from "./primitives";

/** Renders the right state for a view; only renders children with fixture data in explicit demo mode. */
export function ViewGate<T>({ view, children }: { view: ViewData<T> | { status: "not_found" }; children: (data: T) => ReactNode }) {
  if (view.status === "fixture") return <>{children(view.data)}</>;
  if (view.status === "not_found") return <DataState kind="not_found" />;
  return (
    <div className="space-y-3">
      <DataState kind="disconnected" />
      <div className="flex justify-center">
        <Button variant="outline" size="sm" onClick={() => setFixtureMode(true)}>Preview layout with demo data</Button>
      </div>
    </div>
  );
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
