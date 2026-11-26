// Temporary dev page (N0-03): proves web → server wiring. N0-13 replaces it with the real shell.
import { type JSX, useEffect, useState } from "react";

type Health = { state: "loading" } | { state: "ok"; version: string } | { state: "down"; reason: string };

export function HealthPage(): JSX.Element {
  const [health, setHealth] = useState<Health>({ state: "loading" });

  useEffect(() => {
    fetch("/healthz")
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as { version: string };
        setHealth({ state: "ok", version: body.version });
      })
      .catch((err: unknown) => setHealth({ state: "down", reason: String(err) }));
  }, []);

  return (
    <main style={{ fontFamily: "system-ui, sans-serif", padding: "2rem" }}>
      <h1>Nido</h1>
      {health.state === "loading" && <p>Checking the server…</p>}
      {health.state === "ok" && <p data-testid="health">Server: ok (version {health.version})</p>}
      {health.state === "down" && <p data-testid="health">Server: down ({health.reason})</p>}
    </main>
  );
}
