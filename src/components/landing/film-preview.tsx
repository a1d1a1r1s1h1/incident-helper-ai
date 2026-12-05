import type { MouseEvent } from "react";
import { Play } from "lucide-react";
import filmPoster from "@/assets/landing/film-poster.webp";
import { PRODUCT_FILM } from "@/lib/media";

export function FilmPreview({ onOpen }: { onOpen: (event: MouseEvent<HTMLButtonElement>) => void }) {
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label="Play the IncidentGPT product film, 4 minutes 53 seconds"
      className="landing-film-glow group relative block aspect-video w-full overflow-hidden rounded-2xl border border-primary/30 bg-background text-left transition-shadow duration-700 hover:border-primary/60 hover:landing-film-glow-hover focus-visible:border-primary/60 focus-visible:landing-film-glow-hover"
    >
      <img
        src={filmPoster}
        width={1280}
        height={720}
        alt="IncidentGPT product film: the IncidentGPT console on a dark network background"
        fetchPriority="high"
        decoding="async"
        className="h-full w-full object-cover transition-transform duration-700 ease-out group-hover:scale-[1.03] group-focus-visible:scale-[1.03] motion-reduce:transform-none"
      />

      <span className="absolute left-3 top-3 hidden rounded-full border border-white/10 bg-background/65 px-3 py-1.5 font-mono text-[9px] uppercase tracking-[0.16em] text-foreground backdrop-blur-md sm:left-4 sm:top-4 sm:inline-flex sm:text-[10px]">
        Official Product Film
      </span>

      <span className="absolute inset-0 grid place-items-center" aria-hidden="true">
        <span className="relative grid size-[4.5rem] place-items-center rounded-full border border-primary/40 bg-white/[0.06] text-primary shadow-glow backdrop-blur-md transition-transform duration-500 group-hover:scale-[1.08] group-focus-visible:scale-[1.08] sm:size-[5.5rem]">
          <span className="landing-play-ring absolute inset-0 rounded-full border border-primary/40" />
          <Play className="ml-1 size-7 fill-current sm:size-8" strokeWidth={1.5} />
        </span>
      </span>

      <span className="landing-poster-scrim absolute inset-x-0 bottom-0 h-24" aria-hidden="true" />
      <span className="absolute bottom-3 left-3 rounded-full border border-white/10 bg-background/70 px-3 py-1.5 font-mono text-[10px] text-foreground backdrop-blur-md sm:bottom-4 sm:left-4">
        {PRODUCT_FILM.durationLabel}
      </span>
      <span className="absolute bottom-3 right-3 rounded-full border border-white/10 bg-background/70 px-3 py-1.5 font-mono text-[9px] text-foreground backdrop-blur-md sm:bottom-4 sm:right-4 sm:text-[10px]">
        {PRODUCT_FILM.qualityLabel} · {PRODUCT_FILM.frameRateLabel}
      </span>
    </button>
  );
}
