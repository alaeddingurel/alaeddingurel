/**
 * Live updates: one Server-Sent Events connection to /api/events.
 * Server events invalidate React Query caches (batched), and run steps are
 * pushed to subscribers so timelines stream in real time.
 */
import { useEffect, useSyncExternalStore } from "react";
import type { QueryClient } from "@tanstack/react-query";
import type { RunEvent } from "./types";

type Listener = (event: RunEvent) => void;

const KIND_TO_KEYS: Record<string, string[]> = {
  activity: ["overview", "activity", "monitor"],
  project: ["projects", "project", "overview", "monitor"],
  idea: ["ideas", "monitor", "projects"],
  experiment: ["experiments", "experiment", "monitor"],
  metric: ["experiment", "monitor", "experiments"],
  paper: ["papers", "projects"],
  note: ["notes"],
  report: ["reports", "monitor", "overview"],
  run: ["runs", "run", "monitor", "overview", "agents", "projects"],
  pipeline: ["pipelineRuns", "monitor", "overview"],
  agent: ["agents"],
  settings: ["settings", "health"],
  pipeline_template: ["pipelineTemplates"],
};

const runListeners = new Map<number, Set<Listener>>();
let connected = false;
const statusSubs = new Set<() => void>();

function setConnected(value: boolean) {
  if (connected !== value) {
    connected = value;
    statusSubs.forEach((fn) => fn());
  }
}

export function useLiveStatus() {
  return useSyncExternalStore(
    (fn) => {
      statusSubs.add(fn);
      return () => statusSubs.delete(fn);
    },
    () => connected,
  );
}

export function onRunEvent(runId: number, fn: Listener) {
  if (!runListeners.has(runId)) runListeners.set(runId, new Set());
  runListeners.get(runId)!.add(fn);
  return () => {
    runListeners.get(runId)?.delete(fn);
  };
}

export function useLiveUpdates(queryClient: QueryClient) {
  useEffect(() => {
    let source: EventSource | null = null;
    let retry: number | undefined;
    const pending = new Set<string>();
    let flushTimer: number | undefined;

    const flush = () => {
      flushTimer = undefined;
      pending.forEach((key) => queryClient.invalidateQueries({ queryKey: [key] }));
      pending.clear();
    };

    const connect = () => {
      source = new EventSource("/api/events");
      source.onopen = () => {
        setConnected(true);
        queryClient.invalidateQueries(); // catch up on anything missed while offline
      };
      source.onerror = () => {
        setConnected(false);
        source?.close();
        retry = window.setTimeout(connect, 2500);
      };
      source.onmessage = (msg) => {
        let data: any;
        try {
          data = JSON.parse(msg.data);
        } catch {
          return;
        }
        if (data.kind === "run_event") {
          runListeners.get(data.run_id)?.forEach((fn) => fn(data as RunEvent));
          return;
        }
        (KIND_TO_KEYS[data.kind] ?? []).forEach((key) => pending.add(key));
        if (!flushTimer) flushTimer = window.setTimeout(flush, 250);
      };
    };
    connect();
    return () => {
      source?.close();
      window.clearTimeout(retry);
      window.clearTimeout(flushTimer);
    };
  }, [queryClient]);
}
