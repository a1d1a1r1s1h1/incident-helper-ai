import { useRef, useState, type KeyboardEvent } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import filmPoster from "@/assets/landing/film-poster.webp";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { hasProductFilm, PRODUCT_FILM } from "@/lib/media";

interface FilmModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  returnFocusTo: HTMLElement | null;
}

export function FilmModal({ open, onOpenChange, returnFocusTo }: FilmModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [hasError, setHasError] = useState(false);

  const close = (nextOpen: boolean) => {
    if (!nextOpen) {
      videoRef.current?.pause();
      setHasError(false);
    }
    onOpenChange(nextOpen);
  };

  const handleKeyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const video = videoRef.current;
    if (!video || hasError) return;

    const target = event.target as HTMLElement;
    if (target !== video && target.closest("button, a, input, textarea, select")) return;

    const key = event.key.toLowerCase();
    if (key !== " " && key !== "k" && key !== "arrowleft" && key !== "arrowright" && key !== "arrowup" && key !== "arrowdown" && key !== "m" && key !== "f") return;

    event.preventDefault();
    if (key === " " || key === "k") {
      if (video.paused) {
        void video.play().catch((error: unknown) => {
          if (error instanceof DOMException && error.name === "AbortError") return;
          setHasError(true);
        });
      } else video.pause();
    } else if (key === "arrowleft" || key === "arrowright") {
      const end = Number.isFinite(video.duration) ? video.duration : Number.POSITIVE_INFINITY;
      video.currentTime = Math.max(0, Math.min(end, video.currentTime + (key === "arrowleft" ? -5 : 5)));
    } else if (key === "arrowup" || key === "arrowdown") {
      video.volume = Math.max(0, Math.min(1, video.volume + (key === "arrowup" ? 0.1 : -0.1)));
    } else if (key === "m") {
      video.muted = !video.muted;
    } else if (key === "f") {
      if (document.fullscreenElement) void document.exitFullscreen();
      else if (video.requestFullscreen) void video.requestFullscreen().catch(() => undefined);
    }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 motion-reduce:animate-none" />
        <DialogPrimitive.Content
          className="landing-film-glow fixed left-1/2 top-1/2 z-50 max-h-[92dvh] w-[96vw] max-w-[min(1200px,96vw)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-primary/30 bg-black p-2 shadow-2xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=open]:fade-in-0 data-[state=closed]:fade-out-0 motion-reduce:animate-none sm:p-4"
          onOpenAutoFocus={(event) => {
            if (videoRef.current) {
              event.preventDefault();
              videoRef.current.focus();
            }
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocusTo?.focus();
          }}
          onKeyDown={handleKeyboard}
        >
          <DialogTitle className="sr-only">{PRODUCT_FILM.title}</DialogTitle>
          <DialogDescription className="sr-only">
            Official IncidentGPT product film, 4 minutes 53 seconds, Full HD, 60 frames per second
          </DialogDescription>

          <DialogPrimitive.Close
            aria-label="Close film"
            className="absolute right-3 top-3 z-10 grid size-11 place-items-center rounded-full border border-white/10 bg-background/80 text-foreground backdrop-blur-md transition-colors hover:bg-accent sm:right-5 sm:top-5"
          >
            <X className="size-5" aria-hidden="true" />
          </DialogPrimitive.Close>

          {!hasProductFilm() ? (
            <div className="relative aspect-video max-h-[calc(92dvh-5.5rem)] w-full overflow-hidden rounded-lg bg-black">
              <img src={filmPoster} width={1280} height={720} alt="IncidentGPT product film poster" className="h-full w-full object-cover opacity-60" />
              <p role="status" className="absolute inset-0 grid place-items-center p-8 text-center text-sm text-foreground sm:text-base">
                The film is being published. Please check back shortly.
              </p>
            </div>
          ) : hasError ? (
            <div role="alert" className="flex aspect-video w-full flex-col items-center justify-center gap-5 rounded-lg bg-black p-8 text-center">
              <p className="text-sm text-foreground sm:text-base">The film could not be loaded.</p>
              <Button variant="outline" className="min-h-11" onClick={() => { setHasError(false); setAttempt((value) => value + 1); }}>
                Try again
              </Button>
            </div>
          ) : (
            <video
              key={attempt}
              ref={videoRef}
              controls
              playsInline
              preload="none"
              poster={filmPoster}
              src={PRODUCT_FILM.src}
              tabIndex={0}
              className="aspect-video max-h-[calc(92dvh-5.5rem)] w-full rounded-lg bg-black"
              onError={() => setHasError(true)}
            />
          )}

          <p className="hidden px-2 pb-1 pt-4 text-center font-mono text-[10px] leading-relaxed text-muted-foreground sm:block">
            Space play/pause · ← → seek 5 s · ↑ ↓ volume · M mute · F fullscreen · Esc close
          </p>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </Dialog>
  );
}
