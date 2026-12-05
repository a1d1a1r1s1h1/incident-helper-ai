import { Link } from "@tanstack/react-router";
import { BrandMark } from "@/components/monitoring/primitives";
import { landingNavigation } from "./site-header";

export function SiteFooter() {
  return (
    <footer className="relative border-t border-white/10 bg-background/60">
      <div className="landing-footer-line absolute inset-x-0 top-0 h-px" aria-hidden="true" />
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6 sm:py-16 lg:px-8">
        <div className="grid gap-10 md:grid-cols-2 md:items-start">
          <div>
            <div className="flex items-center gap-3">
              <BrandMark />
              <span className="text-sm font-semibold uppercase tracking-[0.24em]">
                Incident<span className="text-primary">GPT</span>
              </span>
            </div>
            <p className="mt-5 max-w-md text-sm leading-7 text-muted-foreground">
              AI-assisted incident intelligence for cloud-native infrastructure.
            </p>
          </div>
          <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-3 md:justify-end">
            {landingNavigation.map((item) => (
              <a key={item.href} href={item.href} className="flex min-h-11 items-center text-sm text-muted-foreground transition-colors hover:text-foreground">
                {item.label}
              </a>
            ))}
            <Link to="/auth" className="flex min-h-11 items-center text-sm text-muted-foreground transition-colors hover:text-foreground">
              Sign In
            </Link>
          </nav>
        </div>

        <div className="mt-12 border-t border-white/10 pt-10 text-center">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-muted-foreground">Designed and Developed by</p>
          <div className="mx-auto mt-6 grid max-w-2xl gap-8 sm:grid-cols-2 sm:gap-12">
            {["Adarsh Kumar", "Akanksha Gawarepatil"].map((name) => (
              <div key={name}>
                <p className="text-base font-medium text-foreground">{name}</p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">Master of Science in Computer Science</p>
                <p className="mt-1 text-sm text-muted-foreground">Clark University</p>
              </div>
            ))}
          </div>
        </div>

        <p className="mx-auto mt-12 max-w-3xl text-center text-xs leading-6 text-muted-foreground">
          IncidentGPT is a capstone research project. Evaluation results describe synthetic faults injected into a single test cluster.
        </p>
      </div>
    </footer>
  );
}
