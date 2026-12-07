import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useOnboarding } from "@/hooks/useOnboarding";
import { useForumNotifications } from "@/hooks/useForumNotifications";

const state = vi.hoisted(() => ({
  user: { id: "community-test-a" } as { id: string } | null,
  refreshProfile: vi.fn().mockResolvedValue(undefined), from: vi.fn(), update: vi.fn(), eq: vi.fn(),
  channel: vi.fn(), removeChannel: vi.fn(), on: vi.fn(), subscribe: vi.fn(),
  notifications: vi.fn().mockResolvedValue([]), unread: vi.fn().mockResolvedValue(0),
  read: vi.fn().mockResolvedValue(undefined), all: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => state }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: state }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));
vi.mock("@/lib/forum/api", () => ({ fetchNotifications: state.notifications, fetchUnreadCount: state.unread, markNotificationRead: state.read, markAllNotificationsRead: state.all }));

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["onboarding-prefs", "community-test-a"], { onboarding_completed: false });
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { wrapper, invalidate };
}

describe("Community hook integration (mocked backend and external services)", () => {
  beforeEach(() => {
    vi.clearAllMocks(); state.user = { id: "community-test-a" };
    state.from.mockReturnValue({ update: state.update }); state.update.mockReturnValue({ eq: state.eq });
    state.eq.mockResolvedValue({ error: null });
    state.on.mockReturnValue({ subscribe: state.subscribe }); state.subscribe.mockReturnValue({ channel: "test" });
    state.channel.mockReturnValue({ on: state.on });
  });
  it("onboarding writes only the authenticated profile and refreshes shared state", async () => {
    const { wrapper, invalidate } = setup(); const { result } = renderHook(() => useOnboarding(), { wrapper });
    await act(async () => result.current.complete({ primary_goal: "learn", experience_level: "beginner", preferred_tracks: ["Frontend"] }));
    expect(state.from).toHaveBeenCalledWith("profiles");
    expect(state.update).toHaveBeenCalledWith({ primary_goal: "learn", experience_level: "beginner", preferred_tracks: ["Frontend"], onboarding_completed: true });
    expect(state.eq).toHaveBeenCalledWith("user_id", "community-test-a");
    expect(state.refreshProfile).toHaveBeenCalledOnce(); expect(invalidate).toHaveBeenCalledWith({ queryKey: ["onboarding-prefs", "community-test-a"] });
  });
  it("failed onboarding does not report a successful save or refresh", async () => {
    state.eq.mockResolvedValue({ error: new Error("denied") });
    const { wrapper } = setup(); const { result } = renderHook(() => useOnboarding(), { wrapper });
    await act(async () => { await expect(result.current.complete({ primary_goal: "learn" })).rejects.toThrow("denied"); });
    expect(state.refreshProfile).not.toHaveBeenCalled();
  });
  it("signed-out onboarding never writes a profile", async () => {
    state.user = null; const { wrapper } = setup(); const { result } = renderHook(() => useOnboarding(), { wrapper });
    await act(async () => { await expect(result.current.complete({})).rejects.toThrow("auth"); });
    expect(state.update).not.toHaveBeenCalled();
  });
  it("Realtime subscribes only to its recipient and invalidates both notification queries", async () => {
    const { wrapper, invalidate } = setup(); const { unmount } = renderHook(() => useForumNotifications(), { wrapper });
    await waitFor(() => expect(state.notifications).toHaveBeenCalledWith("community-test-a", 20));
    expect(state.on).toHaveBeenCalledWith("postgres_changes", { event: "INSERT", schema: "public", table: "user_notifications", filter: "user_id=eq.community-test-a" }, expect.any(Function));
    const callback = state.on.mock.calls[0]?.[2]; if (typeof callback !== "function") throw new Error("Realtime handler absent");
    act(() => callback());
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["forum-notifications", "community-test-a"] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["forum-notifications-unread", "community-test-a"] });
    unmount(); expect(state.removeChannel).toHaveBeenCalledWith({ channel: "test" });
  });
  it("two mounted consumers use distinct channels and clean up on account change", () => {
    const { wrapper } = setup();
    const hook = renderHook(() => { useForumNotifications(); useForumNotifications(); }, { wrapper });
    const names = state.channel.mock.calls.map(call => call[0]); expect(new Set(names).size).toBe(2);
    state.user = { id: "community-test-b" }; hook.rerender();
    expect(state.removeChannel).toHaveBeenCalledTimes(2);
    expect(state.on).toHaveBeenLastCalledWith("postgres_changes", expect.objectContaining({ filter: "user_id=eq.community-test-b" }), expect.any(Function));
    hook.unmount(); expect(state.removeChannel).toHaveBeenCalledTimes(4);
  });
  it("signed-out notifications never subscribe or query", () => {
    state.user = null; const { wrapper } = setup(); renderHook(() => useForumNotifications(), { wrapper });
    expect(state.channel).not.toHaveBeenCalled(); expect(state.notifications).not.toHaveBeenCalled(); expect(state.unread).not.toHaveBeenCalled();
  });
});
