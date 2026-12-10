// Same-origin API calls. Mutations carry `X-Nido: 1`, which the server requires (with a matching Origin) as CSRF
// protection for cookie sessions.
export function apiFetch(path: string, init: RequestInit = {}, fetchImpl: typeof fetch = fetch): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (!["GET", "HEAD", "OPTIONS"].includes(method)) headers.set("X-Nido", "1");
  return fetchImpl(path, { ...init, method, headers, credentials: "same-origin" });
}

export interface DeniedInfo {
  email: string;
  owner: string | null;
  partner: string | null;
  endSessionUrl: string | null;
}

export async function fetchDenied(fetchImpl: typeof fetch = fetch): Promise<DeniedInfo | null> {
  const res = await apiFetch("/api/auth/denied", {}, fetchImpl);
  return res.ok ? ((await res.json()) as DeniedInfo) : null;
}

export async function signOut(fetchImpl: typeof fetch = fetch): Promise<{ endSessionUrl: string | null }> {
  const res = await apiFetch("/api/auth/logout", { method: "POST" }, fetchImpl);
  return (await res.json()) as { endSessionUrl: string | null };
}
