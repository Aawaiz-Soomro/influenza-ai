import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, cancelJob, getJob, normalizeHandle, startMatch, type MatchFilters, type MatchResult } from "@/lib/api";

export type MatchJobStatus = "idle" | "starting" | "running" | "done" | "error" | "cancelled";

const STORAGE_KEY = "influenza.matchJob";
const POLL_MS = 4000;
const MAX_WAIT_MS = 20 * 60 * 1000; // first run on the free CPU can take a few minutes, plus queue
const MAX_CONSECUTIVE_FAILS = 8;

interface SavedJob {
  jobId: string;
  handle: string;
  startedAt: number;
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function loadJob(): SavedJob | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as SavedJob) : null;
  } catch {
    return null;
  }
}

function saveJob(job: SavedJob | null) {
  try {
    if (job) localStorage.setItem(STORAGE_KEY, JSON.stringify(job));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage can be blocked, resume just won't work */
  }
}

/**
 * Runs a v2 match job on the backend: start -> poll every 4s -> result.
 * - survives page reloads (job id kept in localStorage)
 * - stops polling when the component unmounts
 * - gives up after MAX_WAIT_MS or repeated connection failures
 */
export function useMatchJob() {
  const [status, setStatus] = useState<MatchJobStatus>("idle");
  const [stage, setStage] = useState("");
  const [result, setResult] = useState<MatchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [handle, setHandle] = useState("");

  // Identity token of the active run. Anything holding an old token must stop.
  const runRef = useRef<object | null>(null);
  const jobIdRef = useRef<string | null>(null);

  const fail = useCallback((message: string) => {
    runRef.current = null;
    jobIdRef.current = null;
    saveJob(null);
    setError(message);
    setStatus("error");
    setStage("");
  }, []);

  const poll = useCallback(
    async (saved: SavedJob, run: object) => {
      let fails = 0;
      while (runRef.current === run) {
        if (Date.now() - saved.startedAt > MAX_WAIT_MS) {
          fail("Matching took too long. Please try again.");
          return;
        }
        try {
          const s = await getJob(saved.jobId);
          if (runRef.current !== run) return;
          fails = 0;

          if (s.status === "done") {
            if (!s.result) {
              fail("Matching finished but returned no results.");
              return;
            }
            runRef.current = null;
            jobIdRef.current = null;
            saveJob(null);
            setResult(s.result);
            setStage("");
            setStatus("done");
            return;
          }
          if (s.status === "error") {
            fail(s.error || "Matching failed on the server.");
            return;
          }
          if (s.status === "cancelled") {
            runRef.current = null;
            jobIdRef.current = null;
            saveJob(null);
            setStage("");
            setStatus("cancelled");
            return;
          }

          setStatus("running");
          setStage(s.stage || s.status);
        } catch (e) {
          if (runRef.current !== run) return;
          if (e instanceof ApiError && e.status === 404) {
            fail("The server restarted and lost this job. Please try again.");
            return;
          }
          fails += 1;
          if (fails >= MAX_CONSECUTIVE_FAILS) {
            fail("Lost connection to the matching server. Please try again.");
            return;
          }
          setStage(`Connection interrupted, retrying (${fails})...`);
        }
        await sleep(POLL_MS);
      }
    },
    [fail],
  );

  const start = useCallback(
    async (rawHandle: string, filters: MatchFilters = {}) => {
      const h = normalizeHandle(rawHandle);
      if (!h) return;

      const run = {};
      runRef.current = run;
      setHandle(h);
      setResult(null);
      setError(null);
      setStatus("starting");
      setStage("Waking up the matching server...");

      try {
        const { job_id } = await startMatch({ instagram_username: h, ...filters });
        if (runRef.current !== run) return; // cancelled or unmounted meanwhile
        const saved: SavedJob = { jobId: job_id, handle: h, startedAt: Date.now() };
        jobIdRef.current = job_id;
        saveJob(saved);
        setStatus("running");
        setStage("Queued...");
        void poll(saved, run);
      } catch (e) {
        if (runRef.current !== run) return;
        fail(e instanceof Error ? e.message : "Could not start matching.");
      }
    },
    [poll, fail],
  );

  const cancel = useCallback(async () => {
    const id = jobIdRef.current;
    runRef.current = null;
    jobIdRef.current = null;
    saveJob(null);
    setStage("");
    setStatus("cancelled");
    if (id) await cancelJob(id);
  }, []);

  const reset = useCallback(() => {
    runRef.current = null;
    jobIdRef.current = null;
    saveJob(null);
    setResult(null);
    setError(null);
    setStage("");
    setStatus("idle");
  }, []);

  // Resume a job that was running when the page was closed or reloaded.
  useEffect(() => {
    const saved = loadJob();
    if (saved && Date.now() - saved.startedAt < MAX_WAIT_MS) {
      const run = {};
      runRef.current = run;
      jobIdRef.current = saved.jobId;
      setHandle(saved.handle);
      setStatus("running");
      setStage("Resuming your last request...");
      void poll(saved, run);
    } else if (saved) {
      saveJob(null);
    }
    // Unmount: stop polling. The server job keeps running and can be resumed later.
    return () => {
      runRef.current = null;
    };
  }, [poll]);

  return { status, stage, result, error, handle, start, cancel, reset };
}
