"use client";

import { useEffect, useRef, useState } from "react";
import type { FinanceRequest, Underwriting } from "../../../src/finance/types";
import { postJson } from "../ui";

const cache = new Map<string, Underwriting>();
const remember = (key: string, value: Underwriting) => {
  cache.set(key, value);
  if (cache.size > 40) cache.delete(cache.keys().next().value!);
};
const DEBOUNCE_MS = 450;

export interface Live<T> {
  /** Always one single engine response, so every number shown together belongs together. */
  data?: Underwriting;
  /** What describes the assumptions that produced `data`; may lag behind the current ones. */
  tag?: T;
  /** True while `data` belongs to an earlier set of assumptions. */
  stale: boolean;
  /** Reverse underwriting and counteroffers are included in `data`. */
  complete: boolean;
  working: boolean;
  error?: string;
  retry: () => void;
}

/**
 * Underwrites a request in two passes: first without reverse underwriting (all metrics, gates and
 * rankings are already final), then with it. Superseded work is aborted and its answer ignored.
 */
export function useUnderwriting<T>(request: FinanceRequest | undefined, tag: T): Live<T> {
  const key = request ? JSON.stringify(request) : "";
  const [state, setState] = useState<{ data?: Underwriting; tag?: T; key: string; complete: boolean; working: boolean; error?: string }>({ key: "", complete: false, working: false });
  const [attempt, setAttempt] = useState(0);
  const first = useRef(true);

  useEffect(() => {
    // No scenario: forget the last one, so it can never reappear under different assumptions.
    if (!request) return setState({ key: "", complete: false, working: false });
    const abort = new AbortController();
    const pass = async (reverse: boolean) => {
      const body = { request: { ...request, options: { ...request.options, includeReverseDcf: reverse } } };
      const id = `${reverse}:${key}`;
      const hit = cache.get(id);
      if (hit) return hit;
      const result = await postJson<Underwriting>("/api/underwrite", body, abort.signal);
      remember(id, result);
      return result;
    };
    const run = async () => {
      try {
        const done = cache.get(`true:${key}`);
        if (done) return setState({ data: done, tag, key, complete: true, working: false });
        setState((s) => ({ ...s, working: true, error: undefined }));
        const quick = await pass(false);
        if (abort.signal.aborted) return;
        setState({ data: quick, tag, key, complete: false, working: true });
        const full = await pass(true);
        if (abort.signal.aborted) return;
        setState({ data: full, tag, key, complete: true, working: false });
      } catch (e) {
        if (!abort.signal.aborted) setState((s) => ({ ...s, working: false, error: e instanceof Error ? e.message : "Underwriting failed" }));
      }
    };
    const timer = setTimeout(run, first.current || cache.has(`true:${key}`) ? 0 : DEBOUNCE_MS);
    first.current = false;
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
    // The request is identified by its serialised content.
  }, [key, attempt]);

  if (!request) return { stale: false, complete: false, working: false, retry: () => {} };
  const stale = state.key !== key;
  return { data: state.data, tag: state.tag, stale, complete: !stale && state.complete, working: state.working || (stale && !state.error), error: state.error, retry: () => setAttempt((n) => n + 1) };
}
