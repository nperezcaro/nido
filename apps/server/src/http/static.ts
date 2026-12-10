// The built web app (apps/web/dist), served by nido-server in the image (architecture.md §2). Vite's hashed files
// under /assets never change, so browsers keep them for a year; everything else (index.html, the service worker, the
// manifest) is revalidated on every load so a deploy shows up at once. App routes (`/sign-in`, `/w/…`: no file
// extension) get index.html; a missing file is a plain 404, never the app page served as JavaScript or an image.
import { serveStatic } from "@hono/node-server/serve-static";
import type { MiddlewareHandler } from "hono";
import type { AppEnv } from "../auth/middleware.ts";

const IMMUTABLE = "public, max-age=31536000, immutable";
const REVALIDATE = "no-cache";

export function webApp(dir: string): MiddlewareHandler<AppEnv> {
  const files = serveStatic<AppEnv>({ root: dir });
  const page = serveStatic<AppEnv>({ root: dir, path: "index.html" });
  return async (c, next) => {
    const path = c.req.path;
    if (path === "/api" || path.startsWith("/api/")) return next();
    const last = path.slice(path.lastIndexOf("/") + 1);
    const res = await (last.includes(".") ? files : page)(c, next);
    // serveStatic returns a response only when it found the file (otherwise it calls next: a JSON 404).
    if (res instanceof Response && res.ok) {
      res.headers.set("Cache-Control", path.startsWith("/assets/") ? IMMUTABLE : REVALIDATE);
    }
    return res;
  };
}
