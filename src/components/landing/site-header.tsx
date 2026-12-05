import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { Menu } from "lucide-react";
import { BrandMark } from "@/components/monitoring/primitives";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";

export const landingNavigation = [
  { label: "Platform", href: "#platform" },
  { label: "Workflow", href: "#workflow" },
  { label: "Architecture", href: "#architecture" },
  { label: "Research", href: "#research" },
] as const;

export function SiteHeader() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-background/75 backdrop-blur-md">
      <div className="mx-auto flex h-[4.5rem] max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
        <a href="/" className="flex min-h-11 items-center gap-3 rounded-sm" aria-label="IncidentGPT home">
          <BrandMark />
          <span className="text-sm font-semibold uppercase tracking-[0.24em]">
            Incident<span className="text-primary">GPT</span>
          </span>
        </a>

        <div className="flex items-center gap-2 sm:gap-3">
          <nav aria-label="Primary" className="flex items-center">
            <div className="hidden items-center gap-1 md:flex">
              {landingNavigation.map((item) => (
                <a
                  key={item.href}
                  href={item.href}
                  className="rounded-md px-3 py-3 text-sm text-muted-foreground transition-colors hover:text-foreground"
                >
                  {item.label}
                </a>
              ))}
            </div>

            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="size-11 md:hidden" aria-label="Open menu">
                  <Menu className="size-5" />
                </Button>
              </SheetTrigger>
              <SheetContent className="w-[min(22rem,88vw)] border-white/10 bg-background/95 p-6 backdrop-blur-md [&>button]:grid [&>button]:size-11 [&>button]:place-items-center">
                <SheetTitle className="pr-10 text-left font-mono text-xs uppercase tracking-[0.2em] text-primary">
                  Navigate IncidentGPT
                </SheetTitle>
                <SheetDescription className="sr-only">Public website navigation</SheetDescription>
                <div className="mt-8 grid gap-2">
                  {landingNavigation.map((item) => (
                    <SheetClose asChild key={item.href}>
                      <a
                        href={item.href}
                        className="flex min-h-12 items-center rounded-md border border-transparent px-4 text-base text-muted-foreground transition-colors hover:border-border hover:bg-white/[0.03] hover:text-foreground"
                      >
                        {item.label}
                      </a>
                    </SheetClose>
                  ))}
                </div>
              </SheetContent>
            </Sheet>
          </nav>

          <Button asChild variant="outline" size="sm" className="min-h-11 border-primary/30 bg-white/[0.03] px-4 sm:px-5">
            <Link to="/auth">Sign In</Link>
          </Button>
        </div>
      </div>
    </header>
  );
}
