import { lazy, Suspense, useRef, useState, type MouseEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PRODUCT_FILM } from "@/lib/media";
import { AmbientBackground } from "./ambient-background";
import { FilmPreview } from "./film-preview";
import { Reveal } from "./reveal";

const FilmModal = lazy(() => import("./film-modal").then((module) => ({ default: module.FilmModal })));

export function Hero() {
  const [filmOpen, setFilmOpen] = useState(false);
  const [hasOpenedFilm, setHasOpenedFilm] = useState(false);
  const openerRef = useRef<HTMLButtonElement | null>(null);

  const openFilm = (event: MouseEvent<HTMLButtonElement>) => {
    openerRef.current = event.currentTarget;
    setHasOpenedFilm(true);
    setFilmOpen(true);
  };

  return (
    <section className="relative isolate flex min-h-[calc(100svh-4.5rem)] items-center overflow-hidden py-16 sm:py-20 lg:py-24">
      <AmbientBackground />
      <div className="relative mx-auto grid w-full max-w-7xl min-w-0 items-center gap-12 px-4 sm:px-6 lg:grid-cols-[48fr_52fr] lg:gap-14 lg:px-8">
        <Reveal className="min-w-0">
          <div className="flex items-center gap-2.5 font-mono text-[10px] uppercase tracking-[0.2em] text-primary sm:text-xs">
            <span className="size-1.5 animate-pulse rounded-full bg-primary" aria-hidden="true" />
            <span>AI-assisted incident intelligence</span>
          </div>
          <h1 className="landing-display mt-6 text-balance text-[clamp(2.25rem,5vw,4.25rem)] font-semibold leading-[1.05] tracking-tight text-foreground">
            <span className="block">From signal to root cause.</span>
            <span className="mt-2 block text-primary">From incident to recovery.</span>
          </h1>
          <p className="mt-7 max-w-xl text-base leading-8 text-muted-foreground md:text-lg md:leading-8">
            IncidentGPT unifies metrics, logs, traces, and Kubernetes events to deliver evidence-backed incident diagnosis and controlled, human-authorized remediation for cloud-native infrastructure.
          </p>
          <div className="mt-9 flex flex-col gap-3 min-[400px]:flex-row">
            <Button size="lg" className="min-h-11 w-full shadow-glow min-[400px]:w-auto" onClick={openFilm}>
              <Play className="fill-current" aria-hidden="true" />
              Watch Product Film
            </Button>
            <Button asChild variant="outline" size="lg" className="min-h-11 w-full border-primary/30 bg-white/[0.03] min-[400px]:w-auto">
              <Link to="/auth">Sign In</Link>
            </Button>
          </div>
          <p className="mt-5 font-mono text-[10px] leading-5 text-muted-foreground sm:text-xs">
            Official product film · {PRODUCT_FILM.durationLabel} · {PRODUCT_FILM.qualityLabel} · {PRODUCT_FILM.frameRateLabel}
          </p>
        </Reveal>

        <Reveal className="min-w-0 lg:pl-2">
          <FilmPreview onOpen={openFilm} />
        </Reveal>
      </div>

      {hasOpenedFilm && (
        <Suspense fallback={null}>
          <FilmModal open={filmOpen} onOpenChange={setFilmOpen} returnFocusTo={openerRef.current} />
        </Suspense>
      )}
    </section>
  );
}
