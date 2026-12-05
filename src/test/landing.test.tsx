import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { ComponentType, ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mediaState = vi.hoisted(() => ({ src: "", available: false }));

// jsdom does not implement the observer Motion uses for its once-only scroll reveals.
globalThis.IntersectionObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof IntersectionObserver;

vi.mock("@/lib/media", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/media")>();
  return {
    ...actual,
    PRODUCT_FILM: {
      ...actual.PRODUCT_FILM,
      get src() {
        return mediaState.src;
      },
    },
    hasProductFilm: () => mediaState.available,
  };
});

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => (options: unknown) => ({ options }),
  Link: ({ children, to }: { children?: ReactNode; to: string }) => <a href={to}>{children}</a>,
}));

async function landingPage(): Promise<ComponentType> {
  const module = await import("@/routes/index");
  return (module.Route as unknown as { options: { component: ComponentType } }).options.component;
}

async function renderLanding() {
  const Page = await landingPage();
  return render(<Page />);
}

const openThumbnail = async () => {
  fireEvent.click(
    screen.getByRole("button", { name: "Play the IncidentGPT product film, 4 minutes 53 seconds" }),
  );
  return screen.findByRole("dialog");
};

beforeEach(() => {
  mediaState.src = "";
  mediaState.available = false;
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("the public landing page", () => {
  it("renders the product story, navigation, sign-in and film action", async () => {
    await renderLanding();

    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "From signal to root cause.From incident to recovery.",
    );
    const nav = screen.getByRole("navigation", { name: "Primary" });
    for (const [name, href] of [
      ["Platform", "#platform"],
      ["Workflow", "#workflow"],
      ["Architecture", "#architecture"],
      ["Research", "#research"],
    ] as const) {
      expect(within(nav).getByRole("link", { name })).toHaveAttribute("href", href);
    }
    expect(screen.getAllByRole("link", { name: "Sign In" })[0]).toHaveAttribute("href", "/auth");
    expect(screen.getByRole("button", { name: "Watch Product Film" })).toBeInTheDocument();
  });

  it("renders the four verified credibility items", async () => {
    await renderLanding();
    for (const label of [
      "72 pre-registered trials",
      "Multi-signal correlation",
      "Kubernetes-native",
      "Human in the loop",
    ]) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    expect(
      screen.getByText("71 counted live trials; design fixed before the first run"),
    ).toBeInTheDocument();
  });

  it("has no console, cluster or chat links and renders no video in the thumbnail", async () => {
    const { container } = await renderLanding();
    const hrefs = Array.from(container.querySelectorAll("a")).map((link) =>
      link.getAttribute("href"),
    );
    expect(hrefs.some((href) => href?.startsWith("/clusters") || href?.startsWith("/chat"))).toBe(
      false,
    );
    expect(container.querySelector("video")).not.toBeInTheDocument();
  });

  it("opens an honest publishing state while the film URL is unset, then closes with Escape", async () => {
    await renderLanding();
    await openThumbnail();
    expect(screen.getByRole("status")).toHaveTextContent(
      "The film is being published. Please check back shortly.",
    );
    expect(document.querySelector("video")).not.toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("uses a controlled, non-autoplaying video and pauses it when the film closes", async () => {
    mediaState.src = "https://media.example.com/incidentgpt-product-film.mp4";
    mediaState.available = true;
    const pause = vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
    await renderLanding();
    await openThumbnail();

    const video = document.querySelector("video");
    expect(video).toHaveAttribute("controls");
    expect(video).toHaveAttribute("preload", "none");
    expect(video).not.toHaveAttribute("autoplay");
    expect(video).toHaveAttribute("src", mediaState.src);
    expect(video?.querySelector("source")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Close film" }));
    expect(pause).toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("the product film URL", () => {
  it("is empty or public HTTPS, never a local or private address", async () => {
    const { PRODUCT_FILM } = await vi.importActual<typeof import("@/lib/media")>("@/lib/media");
    expect(PRODUCT_FILM.src === "" || PRODUCT_FILM.src.startsWith("https://")).toBe(true);
    expect(PRODUCT_FILM.src).not.toMatch(/localhost|127\.0\.0\.1|(?:^|\/\/)(?:192\.168\.|10\.)/);
  });

  it("points at the published film file on the external media host", async () => {
    const { PRODUCT_FILM, hasProductFilm } =
      await vi.importActual<typeof import("@/lib/media")>("@/lib/media");
    expect(hasProductFilm()).toBe(true);
    expect(PRODUCT_FILM.src).toMatch(
      /^https:\/\/[^/]+\/film\/incidentgpt-product-film-v5-1080p60\.mp4$/,
    );
  });
});
