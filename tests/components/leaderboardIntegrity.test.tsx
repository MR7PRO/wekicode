import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import Leaderboard from "@/pages/Leaderboard";

const state = vi.hoisted(() => ({
  auth: { user: { id: "current" }, profile: { points: 999, level: 1, full_name: "Ayham", avatar_url: null } },
  rows: [
    ...Array.from({ length: 11 }, (_, i) => ({ id: `p-${i}`, user_id: `u-${i}`, full_name: `User ${i}`, points: 200 - i, level: 1, badges: [], avatar_url: null, skills: [] })),
    { id: "p-current", user_id: "current", full_name: "Ayham", points: 90, level: 1, badges: [], avatar_url: null, skills: [] },
  ],
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => state.auth }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { from: () => ({ select: () => ({ order: () => ({ limit: async () => ({ data: state.rows, error: null }) }) }) }) } }));
vi.mock("@/components/layout/Navbar", () => ({ Navbar: () => null }));
vi.mock("@/components/layout/Footer", () => ({ Footer: () => null }));
vi.mock("@/components/seo/SEOHead", () => ({ SEOHead: () => null }));
vi.mock("@/lib/media/userAvatars", () => ({ getUserAvatarByName: () => "" }));
vi.mock("@/components/levels/LevelBadge", () => ({ LevelBadge: () => null, StyledUsername: ({ name }: { name: string }) => <span>{name}</span> }));

describe("Leaderboard data integrity (offline)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("uses the queried score rather than a stale profile balance for the current-user ranking", async () => {
    render(<MemoryRouter><Leaderboard /></MemoryRouter>);
    const row = await screen.findByRole("link", { name: /Ayham/ });
    expect(within(row).getByText("90")).toBeInTheDocument();
    expect(screen.getAllByText("90")).toHaveLength(2);
    expect(screen.queryByText("999")).not.toBeInTheDocument();
  });

  it("keeps rank 12 when search filters out higher-ranked users", async () => {
    render(<MemoryRouter><Leaderboard /></MemoryRouter>);
    await screen.findByRole("link", { name: /Ayham/ });
    await userEvent.setup().type(screen.getByRole("textbox"), "Ayham");
    const row = screen.getByRole("link", { name: /Ayham/ });
    expect(within(row).getByText("12", { exact: true })).toBeInTheDocument();
    expect(screen.getAllByRole("link")).toHaveLength(1);
  });
});