import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useAchievements } from "@/hooks/useAchievements";

const state = vi.hoisted(() => ({
  user: { id: "test-user" } as { id: string } | null,
  rpc: vi.fn(),
  refreshProfile: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/contexts/AuthContext", () => ({ useAuth: () => state }));
vi.mock("@/integrations/supabase/client", () => ({ supabase: { rpc: state.rpc } }));
vi.mock("@/hooks/use-toast", () => ({ toast: vi.fn() }));
vi.mock("@/lib/analytics", () => ({ trackEvent: vi.fn() }));

function setup() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(["achievement-definitions"], [{ slug: "first_reply", title: "Reply", description: "", points_reward: 10 }]);
  client.setQueryData(["user-achievements", "test-user"], []);
  const invalidate = vi.spyOn(client, "invalidateQueries");
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  return { ...renderHook(() => useAchievements(), { wrapper }), invalidate };
}

describe("Achievement balance synchronization (offline)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.user = { id: "test-user" };
  });

  it("refreshes the authoritative profile after a newly awarded achievement", async () => {
    state.rpc.mockResolvedValue({ data: { success: true, awarded: ["first_reply"] }, error: null });
    const { result, invalidate } = setup();
    await act(async () => { expect(await result.current.sync()).toEqual(["first_reply"]); });
    expect(state.rpc).toHaveBeenCalledExactlyOnceWith("sync_my_achievements");
    expect(state.refreshProfile).toHaveBeenCalledOnce();
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["user-achievements", "test-user"] }));
  });

  it("does not claim an award or refresh the balance after a failed sync", async () => {
    state.rpc.mockResolvedValue({ data: null, error: { message: "unavailable" } });
    const { result } = setup();
    await act(async () => { expect(await result.current.sync()).toEqual([]); });
    expect(state.refreshProfile).not.toHaveBeenCalled();
  });

  it("does not issue an earning request while signed out", async () => {
    state.user = null;
    const { result } = setup();
    await act(async () => { expect(await result.current.sync()).toEqual([]); });
    expect(state.rpc).not.toHaveBeenCalled();
  });
});