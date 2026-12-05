import type { CSSProperties } from "react";

const particles = [
  [7, 18], [15, 68], [22, 35], [29, 82], [36, 13], [42, 55],
  [49, 28], [55, 76], [61, 42], [67, 17], [72, 64], [78, 34],
  [84, 79], [89, 22], [94, 54], [12, 46], [58, 8], [81, 48],
] as const;

export function AmbientBackground() {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div className="absolute -left-40 -top-48 size-[34rem] rounded-full bg-primary/10 blur-[120px]" />
      <div className="absolute -right-48 top-[-8rem] size-[38rem] rounded-full bg-info/10 blur-[140px]" />
      <div className="absolute bottom-[-20rem] left-1/3 size-[36rem] rounded-full bg-primary/[0.06] blur-[140px]" />
      <div className="landing-dot-grid absolute inset-0 opacity-60" />

      <div className="absolute inset-0 hidden sm:block">
        <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 100">
          <path d="M7 18 L22 35 L42 55 L61 42 L78 34 L94 54" fill="none" stroke="var(--primary)" strokeOpacity="0.07" strokeWidth="0.12" />
          <path d="M15 68 L29 82 L55 76 L72 64 L84 79" fill="none" stroke="var(--primary)" strokeOpacity="0.06" strokeWidth="0.12" />
          <path d="M36 13 L49 28 L67 17 L89 22" fill="none" stroke="var(--primary)" strokeOpacity="0.06" strokeWidth="0.12" />
        </svg>
        {particles.map(([left, top], index) => (
          <span
            key={`${left}-${top}`}
            className="landing-data-particle absolute size-1 rounded-full bg-primary/50"
            style={{
              left: `${left}%`,
              top: `${top}%`,
              animationDelay: `${-(index % 7) * 1.7}s`,
              animationDuration: `${10 + (index % 5) * 2}s`,
            } as CSSProperties}
          />
        ))}
      </div>
    </div>
  );
}
