"use client";

/* eslint-disable @next/next/no-img-element */
import { RefreshCw, RotateCcw } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type {
  Analysis,
  Attempt,
  Result,
  Stage,
  StreamEvent,
} from "@/lib/types";
import Dropzone from "./dropzone";
import Pipeline from "./pipeline";
import {
  AnalysisCard,
  CostCard,
  CritiqueCard,
  TemplateCard,
} from "./results";

type Phase = "idle" | "working" | "done" | "error";

const MAX_SIDE = 1600;

/** Shrinks any photo to a JPEG that is quick to upload and cheap for the model to read. */
async function prepare(blob: Blob): Promise<{ base64: string; url: string }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    throw new Error(
      "That file could not be opened as an image. Use a JPEG, PNG or WebP photo.",
    );
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const url = canvas.toDataURL("image/jpeg", 0.86);
  return { base64: url.slice(url.indexOf(",") + 1), url };
}

export default function Studio() {
  const [phase, setPhase] = useState<Phase>("idle");
  const [preview, setPreview] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>("read");
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [template, setTemplate] = useState("");
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [repairing, setRepairing] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seconds, setSeconds] = useState(0);

  const abort = useRef<AbortController | null>(null);
  const lastImage = useRef<string | null>(null);

  const generate = useCallback(async (base64: string) => {
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;

    setPhase("working");
    setStage("read");
    setAnalysis(null);
    setTemplate("");
    setAttempts([]);
    setRepairing(false);
    setResult(null);
    setError(null);
    setSeconds(0);
    window.scrollTo({ top: 0 });

    const fail = (message: string) => {
      setError(message);
      setRepairing(false);
      setPhase("error");
    };

    const handle = (e: StreamEvent) => {
      switch (e.type) {
        case "stage":
          setStage(e.stage);
          break;
        case "analysis":
          setAnalysis(e.analysis);
          break;
        case "template":
          setTemplate(e.text);
          setRepairing(false);
          break;
        case "attempt":
          setAttempts((a) => [...a, e.attempt]);
          setRepairing(false);
          break;
        case "repairing":
          setRepairing(true);
          break;
        case "result":
          setResult(e.result);
          setAnalysis(e.result.analysis);
          setTemplate(e.result.template);
          setAttempts(e.result.validation.attempts);
          setRepairing(false);
          setPhase("done");
          break;
        case "error":
          fail(e.message);
          break;
      }
    };

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: base64, format: "jpeg" }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => null);
        fail(body?.error ?? `The server answered with status ${res.status}.`);
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf("\n")) !== -1) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line) continue;
          const event = JSON.parse(line) as StreamEvent;
          if (event.type === "result" || event.type === "error")
            finished = true;
          handle(event);
        }
      }
      if (!finished)
        fail("The connection closed before the result arrived. Try again.");
    } catch (err) {
      if (controller.signal.aborted) return;
      fail(
        err instanceof Error
          ? `Could not reach the server: ${err.message}`
          : "Could not reach the server.",
      );
    }
  }, []);

  const onImage = useCallback(
    async (blob: Blob) => {
      try {
        const { base64, url } = await prepare(blob);
        lastImage.current = base64;
        setPreview(url);
        await generate(base64);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Could not read that image.");
      }
    },
    [generate],
  );

  const reset = () => {
    abort.current?.abort();
    lastImage.current = null;
    setPreview(null);
    setError(null);
    setPhase("idle");
  };

  // Paste a screenshot or photo straight from the clipboard.
  useEffect(() => {
    if (phase !== "idle") return;
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files ?? []).find((f) =>
        f.type.startsWith("image/"),
      );
      if (file) onImage(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [phase, onImage]);

  useEffect(() => {
    if (phase !== "working") return;
    const t = setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  useEffect(() => () => abort.current?.abort(), []);

  const working = phase === "working";
  const reviewed = stage === "validate" || stage === "done";
  const elapsed = result ? Math.round(result.ms / 1000) : seconds;

  return (
    <>
      <header className="mx-auto flex w-full max-w-7xl items-center justify-between gap-4 px-5 py-5 sm:px-8">
        <button
          type="button"
          onClick={reset}
          className="flex items-center gap-3"
          aria-label="Napkin to Cloud, start over"
        >
          <img
            src="/logo.png"
            alt=""
            width={40}
            height={40}
            className="rounded-xl ring-1 ring-line"
          />
          <span className="text-left leading-tight">
            <span className="block font-hand text-2xl text-paper">Napkin</span>
            <span className="-mt-1 block font-mono text-[11px] tracking-widest whitespace-nowrap text-accent uppercase">
              to Cloud
            </span>
          </span>
        </button>
        <div className="flex items-center gap-2 rounded-full border border-line bg-panel/80 py-1.5 pr-3.5 pl-2 text-xs text-dim">
          <img src="/aws-icons/bedrock.svg" alt="" width={22} height={22} className="rounded" />
          <span className="hidden sm:inline">Amazon Nova Pro on</span> Bedrock
          <span aria-hidden className="text-line">|</span>
          <img src="/aws-icons/cloudformation.svg" alt="" width={22} height={22} className="rounded" />
          CloudFormation
        </div>
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 px-5 pt-6 pb-20 sm:px-8 sm:pt-10">
        {phase === "idle" || !preview ? (
          <Dropzone onImage={onImage} error={error} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[22rem_1fr]">
            <aside className="space-y-5 lg:sticky lg:top-6 lg:self-start">
              <div className="relative overflow-hidden rounded-2xl border border-line bg-panel">
                <img
                  src={preview}
                  alt="Your sketch"
                  className="max-h-72 w-full object-cover"
                />
                {working && stage === "read" && (
                  <span
                    aria-hidden
                    className="absolute inset-x-0 h-0.5 animate-scan bg-accent shadow-[0_0_18px_4px_rgb(255_153_0/0.55)]"
                  />
                )}
              </div>

              <div className="rounded-2xl border border-line bg-panel p-5">
                <div className="mb-5 flex items-center justify-between">
                  <p className="font-mono text-[11px] tracking-widest text-faint uppercase">
                    {phase === "done"
                      ? "Finished"
                      : phase === "error"
                        ? "Stopped"
                        : "Working"}
                  </p>
                  <p
                    className="font-mono text-xs tabular-nums text-dim"
                    aria-label={`${elapsed} seconds elapsed`}
                  >
                    {elapsed}s
                  </p>
                </div>
                <Pipeline
                  stage={stage}
                  failed={phase === "error"}
                  attempts={attempts}
                  repairing={repairing}
                  validation={result?.validation ?? null}
                />
                <p className="sr-only" role="status">
                  {phase === "done"
                    ? "Finished. The template and review are ready."
                    : phase === "error"
                      ? "Stopped with an error."
                      : `Working on step: ${stage}`}
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-2xl border border-bad/40 bg-bad/10 p-4 text-sm leading-relaxed text-bad"
                >
                  {error}
                </div>
              )}

              <div className="flex gap-3">
                {(phase === "error" || phase === "done") && lastImage.current && (
                  <button
                    type="button"
                    onClick={() => generate(lastImage.current!)}
                    className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl border border-line bg-raised text-sm font-semibold transition hover:border-faint"
                  >
                    <RefreshCw className="h-4 w-4" aria-hidden />
                    Run again
                  </button>
                )}
                <button
                  type="button"
                  onClick={reset}
                  className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-accent text-sm font-semibold text-ink transition hover:brightness-110"
                >
                  <RotateCcw className="h-4 w-4" aria-hidden />
                  {working ? "Cancel" : "New sketch"}
                </button>
              </div>
            </aside>

            <div className="min-w-0 space-y-6">
              {(analysis || working) && <AnalysisCard analysis={analysis} />}
              {(template || (working && analysis)) && (
                <TemplateCard
                  template={template}
                  streaming={working && stage === "draft"}
                  checking={working && stage === "validate"}
                  validation={result?.validation ?? null}
                  attempts={attempts}
                />
              )}
              {(result || (working && reviewed)) && (
                <div className="grid gap-6 xl:grid-cols-2">
                  <CritiqueCard findings={result ? result.critique : null} />
                  <CostCard cost={result?.cost ?? null} pending={!result} />
                </div>
              )}
              {result && (
                <p className="text-center font-mono text-[11px] text-faint">
                  {result.model} · {(result.ms / 1000).toFixed(1)}s ·{" "}
                  {result.validation.attempts.length} CloudFormation check
                  {result.validation.attempts.length === 1 ? "" : "s"}
                </p>
              )}
            </div>
          </div>
        )}
      </main>

      <footer className="border-t border-line/70 px-5 py-6 text-center text-xs text-faint">
        Built for the re:Invent 2026 Attendee Hackathon, The Scramble. Sample
        sketches are AI-generated.
      </footer>
    </>
  );
}
