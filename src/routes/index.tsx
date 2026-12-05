import { lazy } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArchitectureSection } from "@/components/landing/architecture-section";
import { CredibilitySection } from "@/components/landing/credibility-strip";
import { Hero } from "@/components/landing/hero";
import { LazySection } from "@/components/landing/lazy-section";
import { PlatformSection } from "@/components/landing/platform-section";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";

const WorkflowSection = lazy(() =>
  import("@/components/landing/workflow-section").then((module) => ({ default: module.WorkflowSection })),
);
const ResearchSection = lazy(() =>
  import("@/components/landing/research-section").then((module) => ({ default: module.ResearchSection })),
);

const title = "IncidentGPT: AI-assisted incident intelligence for cloud-native infrastructure";
const description = "IncidentGPT unifies metrics, logs, traces and Kubernetes events to deliver evidence-backed incident diagnosis and controlled, human-authorized remediation.";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

function Index() {
  return (
    <div data-public-landing className="relative min-h-screen overflow-x-clip">
      <a
        href="#main-content"
        className="fixed left-4 top-3 z-[60] -translate-y-20 rounded-md bg-primary px-4 py-3 text-sm font-medium text-primary-foreground transition-transform focus:translate-y-0"
      >
        Skip to content
      </a>
      <SiteHeader />
      <main id="main-content" tabIndex={-1}>
        <Hero />
        <CredibilitySection />
        <PlatformSection />
        <LazySection as="section" id="workflow" aria-labelledby="workflow-title" className="relative scroll-mt-24" placeholderHeight={1050}>
          <WorkflowSection />
        </LazySection>
        <ArchitectureSection />
        <LazySection as="section" id="research" aria-labelledby="research-title" className="relative scroll-mt-24" placeholderHeight={3600}>
          <ResearchSection />
        </LazySection>
      </main>
      <SiteFooter />
    </div>
  );
}
