import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Route } from "@/routes/index";
import { fakeN8n } from "./n8n-workflow";

const BASE = "https://n8n.test/webhook/matchathon";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

// Clicks through the demo: network → teams → event day → reoptimise → accept.
// Every calculation goes to "n8n", answered here by running the workflow's Code nodes.
describe("demo flow", () => {
  it("asks for n8n when the engine is not configured", () => {
    vi.stubEnv("VITE_N8N_URL", "");
    const Page = Route.options.component!;
    render(<Page />);
    expect(screen.getByText("Connect the n8n engine")).toBeInTheDocument();
  });

  it("runs from skill network to accepted reoptimised teams", async () => {
    vi.stubEnv("VITE_N8N_URL", BASE);
    const fetchFn = vi.fn(fakeN8n(BASE));
    vi.stubGlobal("fetch", fetchFn);
    const Page = Route.options.component!;
    render(<Page />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Stockholm AI — Hack4Good");
    await screen.findByText("Engine: n8n (connected).");
    expect(fetchFn).toHaveBeenCalledWith(`${BASE}/plan`, expect.anything());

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
    expect(await screen.findByText(/problem\(s\)/)).toBeInTheDocument();
    expect(screen.getAllByText(/lost its only software engineer/).length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /Reoptimise teams/ }));
    const proposal = (await screen.findByText("Proposed reoptimisation")).closest("section")!;
    expect(within(proposal).getByText("Valid teams")).toBeInTheDocument();
    expect(within(proposal).getByText(/Participants moved/)).toBeInTheDocument();
    expect(fetchFn).toHaveBeenCalledWith(`${BASE}/reoptimise`, expect.anything());

    fireEvent.click(screen.getByRole("button", { name: /Accept new teams/ }));
    expect(screen.queryByText("Proposed reoptimisation")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Teams" }));
    expect(screen.getByText(/reoptimised teams you accepted/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /Event day/ }));
    fireEvent.click(screen.getByRole("button", { name: "Reset" }));
    expect(screen.queryByText(/problem\(s\)/)).not.toBeInTheDocument();
  });
});
