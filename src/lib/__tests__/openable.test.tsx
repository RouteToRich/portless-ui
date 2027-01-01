import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { openable } from "../openable";

describe("openable", () => {
  it("opens by click, Enter and Space, and leaves other keys alone", () => {
    const open = vi.fn();
    render(<div data-testid="row" {...openable(open)}>Deal</div>);
    const row = screen.getByTestId("row");
    expect(row.tabIndex).toBe(0);
    fireEvent.click(row);
    fireEvent.keyDown(row, { key: "Enter" });
    fireEvent.keyDown(row, { key: " " });
    fireEvent.keyDown(row, { key: "a" });
    expect(open).toHaveBeenCalledTimes(3);
  });

  it("a key on a button inside belongs to that button", () => {
    const open = vi.fn();
    render(<div {...openable(open)}><button>Check</button></div>);
    fireEvent.keyDown(screen.getByText("Check"), { key: "Enter" });
    expect(open).not.toHaveBeenCalled();
  });
});
