import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

import { OwnWords } from "@/components/directory/CompanyViews";

afterEach(cleanup);

it("shows what the company wrote, newest first, each with its sentence", () => {
  render(<OwnWords relations={[
    { kind: "sells", what: "turmeric", sentence: "We also sell turmeric.", hs_code: "091030", at: "2027-01-01T10:00:00Z" },
    { kind: "stopped", what: "groundnuts", sentence: "We stopped groundnuts last year.", at: "2027-01-02T10:00:00Z" },
  ]} />);
  const text = screen.getByTestId("own-words").textContent ?? "";
  expect(text).toContain("sells turmeric (HS 091030)");
  expect(text).toContain("We stopped groundnuts last year.");
  expect(text.indexOf("groundnuts")).toBeLessThan(text.indexOf("turmeric"));
});

it("shows nothing for a company that said nothing", () => {
  const { container } = render(<OwnWords relations={[]} />);
  expect(container.textContent).toBe("");
});
