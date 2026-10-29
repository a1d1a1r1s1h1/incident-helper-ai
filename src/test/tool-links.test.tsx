import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ToolLinks } from "@/components/monitoring/tool-links";

// The three tools an operator reaches from the header. They run on the demo laptop behind
// `kubectl port-forward` (the same addresses the backend console's own tool links use), so they are plain
// links to other tools: nothing here reads the backend or acts on a cluster.

afterEach(() => cleanup());

const TOOLS = [
  ["Grafana", "http://localhost:3000"],
  ["Prometheus", "http://localhost:9090"],
  ["Chaos Mesh", "http://localhost:2333"],
] as const;

describe("the tool links in the header", () => {
  it("links to Grafana, Prometheus and Chaos Mesh, in that order", () => {
    render(<ToolLinks />);
    const links = within(screen.getByRole("navigation", { name: "Tools" })).getAllByRole("link");
    expect(links.map((a) => [a.textContent, a.getAttribute("href")])).toEqual(
      TOOLS.map(([name, href]) => [name, href]),
    );
  });

  it("opens each in a new tab that cannot reach back into the app", () => {
    render(<ToolLinks />);
    for (const [name] of TOOLS) {
      const link = screen.getByRole("link", { name });
      expect(link.getAttribute("target")).toBe("_blank");
      const rel = (link.getAttribute("rel") ?? "").split(/\s+/);
      expect(rel).toContain("noopener");
      expect(rel).toContain("noreferrer");
    }
  });

  it("says in each tooltip what the tool is for and that it opens on this laptop", () => {
    render(<ToolLinks />);
    for (const [name, href] of TOOLS) {
      const title = screen.getByRole("link", { name }).getAttribute("title") ?? "";
      expect(title).toContain(name);
      expect(title).toContain("this laptop");
      expect(title).toContain(href.replace("http://", ""));
    }
  });

  it("keeps each link's name for a screen reader when the label is hidden on a narrow screen", () => {
    render(<ToolLinks />);
    for (const [name] of TOOLS) {
      const label = screen.getByRole("link", { name }).querySelector("span")!;
      // `sr-only` hides it visually, never from assistive technology; wide screens show it.
      expect(label.className).toContain("sr-only");
      expect(label.className).toContain("lg:not-sr-only");
    }
  });

  it("offers nothing to approve, reject or run", () => {
    render(<ToolLinks />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("link", { name: /approve|reject|execute/i })).toBeNull();
  });
});
