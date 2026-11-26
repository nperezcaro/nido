// Readiness (`/readyz`): can this instance serve traffic right now? Each dependency is a named check; all run in
// parallel with a timeout. Once shutdown starts, the instance reports not ready so the load balancer drains it.

export interface ReadinessCheck {
  name: string;
  /** Resolves when the dependency answers; rejects (with a short reason) when it doesn't. */
  check(): Promise<void>;
}

export interface ReadinessReport {
  status: "ready" | "not_ready" | "shutting_down";
  checks: Record<string, string>;
}

export interface Readiness {
  run(): Promise<ReadinessReport>;
  markShuttingDown(): void;
}

export function createReadiness(checks: ReadinessCheck[], options: { timeoutMs?: number } = {}): Readiness {
  const timeoutMs = options.timeoutMs ?? 2_000;
  let shuttingDown = false;

  const probe = async ({ check }: ReadinessCheck): Promise<string> => {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no answer within ${timeoutMs} ms`)), timeoutMs);
    });
    try {
      await Promise.race([check(), timeout]);
      return "ok";
    } catch (error) {
      return `down: ${error instanceof Error ? error.message : String(error)}`;
    } finally {
      clearTimeout(timer);
    }
  };

  return {
    async run() {
      if (shuttingDown) return { status: "shutting_down", checks: {} };
      const results = await Promise.all(checks.map(async (c) => [c.name, await probe(c)] as const));
      const status = results.every(([, r]) => r === "ok") ? "ready" : "not_ready";
      return { status, checks: Object.fromEntries(results) };
    },
    markShuttingDown() {
      shuttingDown = true;
    },
  };
}
