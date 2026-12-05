import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Route } from "@/routes/index";

// Clicks through the demo: network → teams → event day → reoptimise → accept.
describe("demo flow", () => {
  it("runs from skill network to accepted reoptimised teams", () => {
    const Page = Route.options.component!;
    render(<Page />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Stockholm AI — Hack4Good");

    fireEvent.click(screen.getByRole("tab", { name: /Skill network/ }));
    const map = screen.getByRole("img", { name: /Skill-similarity network/ });
    expect(map.querySelectorAll("circle").length).toBeGreaterThanOrEqual(60);
    expect(map.querySelectorAll("line").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Assigned teams" }));
    fireEvent.click(screen.getByRole("button", { name: "Live attendance" }));
    expect(screen.getByText("No attendance yet.")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: "Teams" }));
    expect(screen.getByText("Skill coverage matrix")).toBeInTheDocument();
    expect(screen.getAllByText("Valid").length).toBe(10);

    fireEvent.click(screen.getByRole("tab", { name: /Event day/ }));
    fireEvent.click(screen.getByRole("button", { name: /Simulate event day/ }));
    expect(screen.getByText(/problem\(s\)/)).toBeInTheDocument();
    expect(screen.getAllByText(/lost its only software engineer/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /Reoptimise teams/ }));
    const proposal = screen.getByText("Proposed reoptimisation").closest("section")!;
    expect(within(proposal).getByText("Valid teams")).toBeInTheDocument();
    expect(within(proposal).getByText(/Participants moved/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Accept new teams/ }));
    expect(screen.queryByText("Proposed reoptimisation")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Teams" }));
    expect(screen.getByText(/reoptimised teams you accepted/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Event day/ }));
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.queryByText(/problem\(s\)/)).not.toBeInTheDocument();
  });
});
