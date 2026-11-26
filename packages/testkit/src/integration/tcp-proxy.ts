// A TCP proxy in front of a real service, so a test can simulate the service going away (stop() closes the
// listener and cuts every open connection) without stopping a container that other test files share.
import { connect, createServer, type Socket } from "node:net";

export interface TcpProxy {
  port: number;
  /** Same URL with host and port pointing at the proxy. */
  url(target: string): string;
  stop(): Promise<void>;
}

export function startTcpProxy(targetHost: string, targetPort: number): Promise<TcpProxy> {
  const sockets = new Set<Socket>();
  const server = createServer((client) => {
    const upstream = connect(targetPort, targetHost);
    for (const s of [client, upstream]) {
      sockets.add(s);
      s.on("close", () => sockets.delete(s));
      s.on("error", () => {
        client.destroy();
        upstream.destroy();
      });
    }
    client.pipe(upstream).pipe(client);
  });

  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      resolve({
        port,
        url(target) {
          const u = new URL(target);
          u.hostname = "127.0.0.1";
          u.port = String(port);
          return u.toString();
        },
        stop: () =>
          new Promise((done) => {
            server.close(() => done());
            for (const s of sockets) s.destroy();
          }),
      });
    });
  });
}
