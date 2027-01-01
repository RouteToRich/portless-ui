import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const health = vi.hoisted(() => ({ data: undefined as undefined | { status: string; service: string; test_system?: boolean } }));
vi.mock("@/api/hooks", () => ({ useGatewayHealth: () => health }));

import { TestSystemLine } from "../TestSystemLine";

describe("test system", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("says on every page that nothing is real", () => {
    health.data = { status: "ok", service: "portless", test_system: true };
    render(<TestSystemLine />);
    expect(screen.getByRole("status").textContent).toContain("Test system: nothing here is real");
  });

  it("shows nothing on the live system or before it answered", () => {
    health.data = { status: "ok", service: "portless" };
    const { container, rerender } = render(<TestSystemLine />);
    expect(container.textContent).toBe("");
    health.data = undefined;
    rerender(<TestSystemLine />);
    expect(container.textContent).toBe("");
  });

  it("talks to its own backend only when one is named", async () => {
    vi.stubEnv("VITE_API_BASE_URL", " https://test.invalid/ ");
    vi.resetModules();
    expect((await import("@/api/client")).API_BASE_PATH).toBe("https://test.invalid");
    vi.stubEnv("VITE_API_BASE_URL", "");
    vi.resetModules();
    expect((await import("@/api/client")).API_BASE_PATH).toBe("/api");
  });
});
