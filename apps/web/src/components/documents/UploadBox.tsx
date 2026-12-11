"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, uploadDocument } from "@/lib/api";
import {
  ALLOWED_EXTENSIONS,
  BYTES_PER_MEGABYTE,
  MAX_UPLOAD_MB,
  UPLOAD_NOTIFICATION_DURATION_MS,
} from "@/lib/constants";
import type { UploadResponse } from "@/lib/types";

type UploadBoxProps = {
  onUploaded: (result: UploadResponse) => Promise<void>;
};

type UploadStatus = "queued" | "uploading" | "failed";

type UploadItem = {
  id: string;
  filename: string;
  status: UploadStatus;
  message: string;
};

type UploadJob = {
  id: string;
  file: File;
};

type UploadNotification = {
  id: string;
  message: string;
};

function getUploadErrorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "Something went wrong. Please try again.";
}

function getValidationError(file: File): string | null {
  const extensionIndex = file.name.lastIndexOf(".");
  const extension =
    extensionIndex < 0 ? "" : file.name.slice(extensionIndex).toLowerCase();

  if (!ALLOWED_EXTENSIONS.some((allowed) => allowed === extension)) {
    return "Only PDF, DOCX, TXT and MD files are supported";
  }
  if (file.size === 0) {
    return "file is empty";
  }
  if (file.size > MAX_UPLOAD_MB * BYTES_PER_MEGABYTE) {
    return `file exceeds ${MAX_UPLOAD_MB} MB limit`;
  }

  return null;
}

function getSuccessMessage(result: UploadResponse): string {
  if (result.duplicate) {
    return "This exact file is already uploaded";
  }
  if (result.document.version > 1) {
    return `New version uploaded (v${result.document.version}). Older version replaced.`;
  }

  return "Uploaded";
}

export function UploadBox({ onUploaded }: UploadBoxProps) {
  const [items, setItems] = useState<UploadItem[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [notification, setNotification] = useState<UploadNotification | null>(
    null,
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const queueRef = useRef<UploadJob[]>([]);
  const isProcessingQueueRef = useRef(false);
  const nextIdRef = useRef(0);

  useEffect(() => {
    if (!notification) {
      return;
    }

    const timer = window.setTimeout(
      () => setNotification(null),
      UPLOAD_NOTIFICATION_DURATION_MS,
    );
    return () => window.clearTimeout(timer);
  }, [notification]);

  const processQueue = useCallback(async () => {
    if (isProcessingQueueRef.current) {
      return;
    }

    isProcessingQueueRef.current = true;
    try {
      let job = queueRef.current.shift();
      while (job) {
        const currentJob = job;
        setItems((current) =>
          current.map((item) =>
            item.id === currentJob.id
              ? { ...item, status: "uploading", message: "" }
              : item,
          ),
        );

        let result: UploadResponse;
        try {
          result = await uploadDocument(currentJob.file);
        } catch (error) {
          setItems((current) =>
            current.map((item) =>
              item.id === currentJob.id
                ? {
                    ...item,
                    status: "failed",
                    message: getUploadErrorMessage(error),
                  }
                : item,
            ),
          );
          job = queueRef.current.shift();
          continue;
        }

        setItems((current) =>
          current.filter((item) => item.id !== currentJob.id),
        );
        setNotification({
          id: currentJob.id,
          message: `${currentJob.file.name}: ${getSuccessMessage(result)}`,
        });
        await onUploaded(result);
        job = queueRef.current.shift();
      }
    } finally {
      isProcessingQueueRef.current = false;
      if (queueRef.current.length > 0) {
        void processQueue();
      }
    }
  }, [onUploaded]);

  const enqueueFiles = useCallback(
    (files: File[]) => {
      const newItems: UploadItem[] = [];
      const validJobs: UploadJob[] = [];

      for (const file of files) {
        const id = String(nextIdRef.current++);
        const reason = getValidationError(file);
        newItems.push({
          id,
          filename: file.name,
          status: reason ? "failed" : "queued",
          message: reason ? `${file.name}: ${reason}` : "",
        });
        if (!reason) {
          validJobs.push({ id, file });
        }
      }

      setItems((current) => [...current, ...newItems]);
      queueRef.current.push(...validJobs);
      if (validJobs.length > 0) {
        void processQueue();
      }
    },
    [processQueue],
  );

  function handleInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const files = event.currentTarget.files;
    if (files) {
      enqueueFiles(Array.from(files));
    }
    event.currentTarget.value = "";
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    enqueueFiles(Array.from(event.dataTransfer.files));
  }

  function handleDropZoneKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (
      event.target === event.currentTarget &&
      (event.key === "Enter" || event.key === " ")
    ) {
      event.preventDefault();
      inputRef.current?.click();
    }
  }

  return (
    <section aria-labelledby="upload-heading" className="space-y-4">
      <div
        role="group"
        aria-label="Document file drop zone"
        aria-describedby="upload-help"
        tabIndex={0}
        className={`rounded-xl border-2 border-dashed p-5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-indigo-700 focus-visible:ring-offset-2 sm:p-6 ${
          isDragging
            ? "border-indigo-700 bg-indigo-50"
            : "border-slate-300 bg-white"
        }`}
        onKeyDown={handleDropZoneKeyDown}
        onDragEnter={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (
            !(event.relatedTarget instanceof Node) ||
            !event.currentTarget.contains(event.relatedTarget)
          ) {
            setIsDragging(false);
          }
        }}
        onDrop={handleDrop}
      >
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 id="upload-heading" className="text-base font-semibold text-slate-900">
              Upload documents
            </h2>
            <p id="upload-help" className="mt-1 text-sm text-slate-600">
              Drop files here or choose files. PDF, DOCX, TXT and MD files up to{" "}
              {MAX_UPLOAD_MB} MB each.
            </p>
          </div>
          <button
            type="button"
            className="shrink-0 rounded-lg bg-indigo-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-800"
            onClick={() => inputRef.current?.click()}
          >
            Choose files
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.docx,.txt,.md"
          aria-label="Choose document files"
          className="sr-only"
          tabIndex={-1}
          onChange={handleInputChange}
        />
      </div>

      {notification && (
        <p
          key={notification.id}
          role="status"
          aria-live="polite"
          className="rounded-lg border border-emerald-300 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-950"
        >
          {notification.message}
        </p>
      )}

      {items.length > 0 && (
        <ul
          aria-label="Upload results"
          aria-live="polite"
          className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white"
        >
          {items.map((item) => (
            <li
              key={item.id}
              className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4"
            >
              <span
                title={item.filename}
                className="min-w-0 break-all text-sm font-medium text-slate-900"
              >
                {item.filename}
              </span>
              <span
                className={`shrink-0 text-sm ${
                  item.status === "failed"
                    ? "text-rose-800"
                    : "text-slate-700"
                }`}
              >
                {item.status === "queued" && "Queued"}
                {item.status === "uploading" && "Uploading..."}
                {item.status === "failed" && item.message}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
