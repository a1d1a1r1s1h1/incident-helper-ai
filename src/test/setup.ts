import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";
import { vi } from "vitest";

// The first test to render a page imports the whole view layer (the router stubs, recharts, the
// mapper). On a cold, busy CI runner that can take longer than Testing Library's 1 s default wait
// and vitest's 5 s test limit, which made two page tests fail once in a clean checkout and pass
// on the rerun. A higher ceiling costs nothing when the machine is fast.
configure({ asyncUtilTimeout: 5000 });
vi.setConfig({ testTimeout: 20000 });

Object.defineProperty(window, "scrollTo", {
  writable: true,
  value: () => {},
});

Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: (query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => {},
  }),
});
