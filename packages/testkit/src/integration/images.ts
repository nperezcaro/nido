// Integration tests use exactly the images the dev stack pins in docker/compose.yaml, so Renovate updates both at once.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));

const composeFile = (): string => readFileSync(`${REPO_ROOT}docker/compose.yaml`, "utf8");

/** The `image:` of a service in docker/compose.yaml (or in the given compose text). */
export function composeImage(service: string, compose: string = composeFile()): string {
  let inService = false;
  for (const line of compose.split("\n")) {
    const serviceHeader = /^ {2}([\w-]+):\s*$/.exec(line);
    if (serviceHeader) {
      inService = serviceHeader[1] === service;
      continue;
    }
    const image = /^ {4}image:\s*(\S+)\s*$/.exec(line);
    if (inService && image?.[1]) return image[1];
  }
  throw new Error(`no image for service "${service}" in docker/compose.yaml`);
}
