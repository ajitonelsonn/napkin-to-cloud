"use client";

import { Check, LoaderCircle, TriangleAlert, Wrench, X } from "lucide-react";
import type { Attempt, Stage, Validation } from "@/lib/types";

const ORDER: Stage[] = ["read", "draft", "review", "validate", "done"];

const STEPS: { stage: Stage; title: string; text: string }[] = [
  {
    stage: "read",
    title: "Read the sketch",
    text: "Nova Pro finds the boxes, labels and arrows.",
  },
  {
    stage: "draft",
    title: "Write the template",
    text: "Every arrow becomes a permission or an integration.",
  },
  {
    stage: "review",
    title: "Review and cost",
    text: "Well-Architected findings and a monthly estimate.",
  },
  {
    stage: "validate",
    title: "Check with CloudFormation",
    text: "The ValidateTemplate API has the final say.",
  },
];

type State = "pending" | "active" | "done" | "failed" | "skipped";

function Dot({ state }: { state: State }) {
  const base =
    "relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border";
  if (state === "active")
    return (
      <span className={`${base} border-accent bg-accent/15 text-accent`}>
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden />
      </span>
    );
  if (state === "done")
    return (
      <span className={`${base} border-ok/60 bg-ok/15 text-ok`}>
        <Check className="h-4 w-4" aria-hidden />
      </span>
    );
  if (state === "failed")
    return (
      <span className={`${base} border-bad/60 bg-bad/15 text-bad`}>
        <X className="h-4 w-4" aria-hidden />
      </span>
    );
  if (state === "skipped")
    return (
      <span className={`${base} border-warn/60 bg-warn/15 text-warn`}>
        <TriangleAlert className="h-3.5 w-3.5" aria-hidden />
      </span>
    );
  return <span className={`${base} border-line bg-panel`} />;
}

export default function Pipeline({
  stage,
  failed,
  attempts,
  repairing,
  validation,
}: {
  stage: Stage;
  failed: boolean;
  attempts: Attempt[];
  repairing: boolean;
  validation: Validation | null;
}) {
  const current = ORDER.indexOf(stage);

  const stateOf = (s: Stage): State => {
    const i = ORDER.indexOf(s);
    if (s === "validate" && validation) {
      if (validation.status === "valid") return "done";
      return validation.status === "invalid" ? "failed" : "skipped";
    }
    if (i < current) return "done";
    if (i === current) return failed ? "failed" : "active";
    return "pending";
  };

  return (
    <ol className="relative space-y-5" aria-label="Progress">
      <span
        aria-hidden
        className="absolute top-3 bottom-3 left-[13px] w-px bg-line"
      />
      {STEPS.map((step) => {
        const state = stateOf(step.stage);
        return (
          <li key={step.stage} className="relative flex gap-3">
            <Dot state={state} />
            <div className="min-w-0 pt-0.5">
              <p
                className={`text-sm font-medium ${state === "pending" ? "text-faint" : "text-fg"}`}
              >
                {step.title}
              </p>
              <p className="mt-0.5 text-xs leading-relaxed text-dim">
                {step.text}
              </p>

              {step.stage === "validate" &&
                (attempts.length > 0 || validation?.note) && (
                  <ul className="mt-2.5 space-y-1.5">
                    {attempts.map((a) => (
                      <li
                        key={a.attempt}
                        className="flex items-start gap-2 text-xs"
                      >
                        {a.ok ? (
                          <Check
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok"
                            aria-hidden
                          />
                        ) : (
                          <X
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bad"
                            aria-hidden
                          />
                        )}
                        <span className={a.ok ? "text-ok" : "text-dim"}>
                          <span className="font-mono">
                            Attempt {a.attempt}
                          </span>
                          {a.ok ? " accepted" : " rejected"}
                          {a.error && (
                            <span className="mt-0.5 block font-mono text-[11px] break-words text-bad/90">
                              {a.error}
                            </span>
                          )}
                        </span>
                      </li>
                    ))}
                    {repairing && (
                      <li className="flex items-center gap-2 text-xs text-accent">
                        <Wrench className="h-3.5 w-3.5" aria-hidden />
                        Nova is repairing the template…
                      </li>
                    )}
                    {validation?.note && (
                      <li className="text-xs leading-relaxed text-warn">
                        {validation.note}
                      </li>
                    )}
                  </ul>
                )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
