import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router-dom";
import { NotificationBell, NotificationProvider } from "@/components/notifications/NotificationSystem";

const state = vi.hoisted(() => ({
  profile: { points: 10, badges: [] },
  markRead: vi.fn().mockResolvedValue(undefined),
  markAllRead: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => ({ profile: state.profile }) }));
vi.mock("@/hooks/useForumNotifications", () => ({
  useForumNotifications: () => ({
    notifications: [{ id: "forum-1", title: "رد جديد", body: "رد على موضوعك", created_at: "2026-11-22T11:00:00Z", is_read: false, link: "/forums/test" }],
    unread: 1,
    markRead: state.markRead,
    markAllRead: state.markAllRead,
  }),
}));

function Location() {
  return <output aria-label="المسار">{useLocation().pathname}</output>;
}

describe("Unified notification actions", () => {
  it("marks both sources read and preserves forum navigation", async () => {
    const user = userEvent.setup({ skipHover: true });
    vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
    const tree = () => <MemoryRouter><NotificationProvider><NotificationBell /><Location /></NotificationProvider></MemoryRouter>;
    const view = render(tree());
    state.profile = { points: 15, badges: [] };
    view.rerender(tree());
    await user.click(screen.getByRole("button", { name: "الإشعارات", exact: true }));
    await user.click(screen.getByRole("button", { name: "قراءة الكل" }));
    expect(state.markAllRead).toHaveBeenCalledOnce();
    // Local unread was cleared; the mocked forum count remains one.
    expect(screen.getByRole("button", { name: "الإشعارات", exact: true }).textContent).toBe("1");
    await user.click(screen.getByText("رد جديد"));
    expect(state.markRead).toHaveBeenCalledWith("forum-1");
    expect(screen.getByLabelText("المسار")).toHaveTextContent("/forums/test");
    vi.restoreAllMocks();
  });
});