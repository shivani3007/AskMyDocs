import { INGESTION_CONCURRENCY } from "../../config/constants";
import { ingestDocument } from "./ingestion.service";

type IngestionWorker = (documentId: string) => Promise<void>;
type IdleListener = (idle: boolean) => void;

export class IngestionQueue {
  private readonly pending: string[] = [];
  private readonly idleListeners = new Set<IdleListener>();
  private activeJobs = 0;

  constructor(
    private readonly worker: IngestionWorker,
    private readonly concurrency = INGESTION_CONCURRENCY
  ) {
    if (!Number.isInteger(concurrency) || concurrency < 1) {
      throw new Error("Ingestion concurrency must be a positive integer");
    }
  }

  enqueue(documentId: string): void {
    this.pending.push(documentId);
    this.pump();
  }

  waitForIdle(timeoutMs?: number): Promise<boolean> {
    if (this.pending.length === 0 && this.activeJobs === 0) {
      return Promise.resolve(true);
    }

    return new Promise((resolve) => {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      const finish = (idle: boolean) => {
        this.idleListeners.delete(finish);
        if (timeout) {
          clearTimeout(timeout);
        }
        resolve(idle);
      };

      this.idleListeners.add(finish);
      if (timeoutMs !== undefined) {
        timeout = setTimeout(() => finish(false), timeoutMs);
      }
    });
  }

  private pump(): void {
    while (
      this.activeJobs < this.concurrency &&
      this.pending.length > 0
    ) {
      const documentId = this.pending.shift();
      if (documentId === undefined) {
        continue;
      }

      this.activeJobs += 1;
      void this.run(documentId);
    }
    this.notifyWhenIdle();
  }

  private async run(documentId: string): Promise<void> {
    try {
      await this.worker(documentId);
    } catch (error) {
      const errorType =
        typeof error === "object" &&
        error !== null &&
        "constructor" in error &&
        typeof error.constructor === "function"
          ? error.constructor.name
          : typeof error;
      console.error("Ingestion queue job failed", { documentId, errorType });
    } finally {
      this.activeJobs -= 1;
      this.pump();
    }
  }

  private notifyWhenIdle(): void {
    if (this.pending.length !== 0 || this.activeJobs !== 0) {
      return;
    }

    for (const listener of this.idleListeners) {
      listener(true);
    }
  }
}

const ingestionQueue = new IngestionQueue(ingestDocument);

export function enqueueIngestion(documentId: string): void {
  ingestionQueue.enqueue(documentId);
}

export function waitForIngestionQueueIdle(timeoutMs?: number): Promise<boolean> {
  return ingestionQueue.waitForIdle(timeoutMs);
}
