// Every job the worker runs. Each job's logic lives in packages/app; this list only decides what the worker serves.
// Partition maintenance (N0-08) is the first real entry.
import type { Job } from "@nido/app";

export const jobs: readonly Job<unknown>[] = [];
