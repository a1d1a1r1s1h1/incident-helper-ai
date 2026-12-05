import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";

interface LazySectionProps {
  children: ReactNode;
  placeholderHeight: number;
  as?: "div" | "section";
  id?: string;
  className?: string;
  "aria-labelledby"?: string;
}

export function LazySection({ children, placeholderHeight, as: Tag = "div", id, className, "aria-labelledby": labelledBy }: LazySectionProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [nearViewport, setNearViewport] = useState(false);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    if (!("IntersectionObserver" in window)) {
      setNearViewport(true);
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setNearViewport(true);
        observer.disconnect();
      },
      { rootMargin: "300px" },
    );
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const placeholder = <div aria-hidden="true" style={{ height: placeholderHeight }} />;

  return (
    <Tag ref={containerRef} id={id} className={className} aria-labelledby={labelledBy}>
      {nearViewport ? <Suspense fallback={placeholder}>{children}</Suspense> : placeholder}
    </Tag>
  );
}
