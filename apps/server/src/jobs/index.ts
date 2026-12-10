// Every job the worker runs. Each job's logic lives in packages/app; this list only decides what the worker serves.
import { type Job, maintenanceJobs } from "@nido/app";

export const jobs: readonly Job<unknown>[] = [...maintenanceJobs];
