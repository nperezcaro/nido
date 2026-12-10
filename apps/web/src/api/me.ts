// GET /api/me: the signed-in user and their workspaces, or null when signed out (401).
import { Me } from "@nido/contracts";
import { queryOptions } from "@tanstack/react-query";

export async function fetchMe(fetchImpl: typeof fetch = fetch): Promise<Me | null> {
  const res = await fetchImpl("/api/me", { credentials: "same-origin", headers: { Accept: "application/json" } });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`GET /api/me failed with ${res.status}`);
  return Me.parse(await res.json());
}

export const meQuery = queryOptions({ queryKey: ["me"], queryFn: () => fetchMe(), staleTime: 60_000 });
