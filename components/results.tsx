"use client";

/* eslint-disable @next/next/no-img-element */
import {
  ArrowRight,
  Check,
  CircleAlert,
  CircleCheck,
  Copy,
  Download,
  LoaderCircle,
  Terminal,
  TriangleAlert,
  User,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type {
  Analysis,
  Attempt,
  Cost,
  Finding,
  ServiceNode,
  Validation,
} from "@/lib/types";
import CodeView from "./code-view";

function Card({
  title,
  kicker,
  action,
  children,
}: {
  title: string;
  kicker: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="animate-rise overflow-hidden rounded-2xl border border-line bg-panel">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div>
          <p className="font-mono text-[11px] tracking-widest text-faint uppercase">
            {kicker}
          </p>
          <h2 className="mt-0.5 text-base font-semibold">{title}</h2>
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-3 p-5" aria-hidden>
      {Array.from({ length: lines }, (_, i) => (
        <div
          key={i}
          className="h-4 animate-pulse rounded bg-raised"
          style={{ width: `${88 - i * 17}%` }}
        />
      ))}
    </div>
  );
}

function ServiceIcon({ node, size = 36 }: { node: ServiceNode; size?: number }) {
  if (node.icon)
    return (
      <img
        src={`/aws-icons/${node.icon}.svg`}
        alt=""
        width={size}
        height={size}
        className="shrink-0 rounded-md"
      />
    );
  return (
    <span
      className="flex shrink-0 items-center justify-center rounded-md bg-raised text-dim"
      style={{ width: size, height: size }}
    >
      <User className="h-1/2 w-1/2" aria-hidden />
    </span>
  );
}

export function AnalysisCard({ analysis }: { analysis: Analysis | null }) {
  return (
    <Card kicker="Step 1" title={analysis?.title || "Reading the sketch…"}>
      {!analysis ? (
        <Skeleton />
      ) : (
        <div className="p-5">
          <p className="text-sm leading-relaxed text-dim">{analysis.summary}</p>

          <ul className="mt-5 grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
            {analysis.services.map((s) => (
              <li
                key={s.id}
                className="flex items-center gap-3 rounded-xl border border-line bg-raised/60 px-3 py-2.5"
              >
                <ServiceIcon node={s} />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium">
                    {s.service}
                  </span>
                  <span className="block truncate font-hand text-[17px] leading-tight text-paper/80">
                    “{s.label}”
                  </span>
                </span>
              </li>
            ))}
          </ul>

          {analysis.connections.length > 0 && (
            <>
              <p className="mt-6 font-mono text-[11px] tracking-widest text-faint uppercase">
                Arrows found
              </p>
              <ul className="mt-2.5 flex flex-wrap gap-2">
                {analysis.connections.map((c, i) => {
                  const from = analysis.services.find((s) => s.id === c.from);
                  const to = analysis.services.find((s) => s.id === c.to);
                  if (!from || !to) return null;
                  return (
                    <li
                      key={i}
                      className="flex items-center gap-2 rounded-full border border-line bg-ink/60 py-1 pr-3 pl-1.5 text-xs text-dim"
                    >
                      <ServiceIcon node={from} size={20} />
                      {from.label}
                      <ArrowRight
                        className="h-3.5 w-3.5 text-accent"
                        aria-label="to"
                      />
                      <ServiceIcon node={to} size={20} />
                      {to.label}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      )}
    </Card>
  );
}

function ValidationBadge({
  validation,
  checking,
}: {
  validation: Validation | null;
  checking: boolean;
}) {
  const base =
    "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium";
  if (validation?.status === "valid") {
    const repairs = validation.attempts.length - 1;
    return (
      <span className={`${base} border-ok/40 bg-ok/10 text-ok`}>
        <CircleCheck className="h-3.5 w-3.5" aria-hidden />
        Accepted by CloudFormation
        {repairs > 0 &&
          ` after ${repairs} repair${repairs === 1 ? "" : "s"}`}
      </span>
    );
  }
  if (validation?.status === "invalid")
    return (
      <span className={`${base} border-bad/40 bg-bad/10 text-bad`}>
        <CircleAlert className="h-3.5 w-3.5" aria-hidden />
        Still rejected after {validation.attempts.length - 1} repairs
      </span>
    );
  if (validation?.status === "unavailable")
    return (
      <span className={`${base} border-warn/40 bg-warn/10 text-warn`}>
        <TriangleAlert className="h-3.5 w-3.5" aria-hidden />
        Not checked
      </span>
    );
  if (checking)
    return (
      <span className={`${base} border-accent/40 bg-accent/10 text-accent`}>
        <LoaderCircle className="h-3.5 w-3.5 animate-spin" aria-hidden />
        Checking with CloudFormation
      </span>
    );
  return null;
}

function IconButton({
  onClick,
  label,
  children,
}: {
  onClick: () => void;
  label: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line bg-raised px-2.5 text-xs font-medium text-dim transition hover:border-faint hover:text-fg"
    >
      {children}
      {label}
    </button>
  );
}

export function TemplateCard({
  template,
  streaming,
  checking,
  validation,
  attempts,
}: {
  template: string;
  streaming: boolean;
  checking: boolean;
  validation: Validation | null;
  attempts: Attempt[];
}) {
  const [copied, setCopied] = useState<"template" | "command" | null>(null);

  const copy = async (text: string, what: "template" | "command") => {
    await navigator.clipboard.writeText(text);
    setCopied(what);
    setTimeout(() => setCopied(null), 1600);
  };

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([template + "\n"], { type: "text/yaml" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "template.yaml";
    a.click();
    URL.revokeObjectURL(url);
  };

  const caps = validation?.capabilities ?? [];
  const command = `aws cloudformation deploy --template-file template.yaml --stack-name napkin-stack${
    caps.length ? ` --capabilities ${caps.join(" ")}` : ""
  }`;
  const rejected = attempts.filter((a) => !a.ok);
  const lines = template ? template.split("\n").length : 0;

  return (
    <Card
      kicker="Step 2"
      title="CloudFormation template"
      action={<ValidationBadge validation={validation} checking={checking} />}
    >
      {!template ? (
        <Skeleton lines={6} />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 border-b border-line bg-raised/40 px-4 py-2">
            <span className="font-mono text-xs text-dim">
              template.yaml
              <span className="ml-2 text-faint">{lines} lines</span>
            </span>
            <div className="flex gap-2">
              <IconButton
                onClick={() => copy(template, "template")}
                label={copied === "template" ? "Copied" : "Copy"}
              >
                {copied === "template" ? (
                  <Check className="h-3.5 w-3.5 text-ok" aria-hidden />
                ) : (
                  <Copy className="h-3.5 w-3.5" aria-hidden />
                )}
              </IconButton>
              <IconButton onClick={download} label="Download">
                <Download className="h-3.5 w-3.5" aria-hidden />
              </IconButton>
            </div>
          </div>

          <CodeView code={template} streaming={streaming} />

          {rejected.length > 0 && (
            <details className="border-t border-line px-5 py-3 text-sm">
              <summary className="cursor-pointer text-dim hover:text-fg">
                Repair history: {rejected.length} rejection
                {rejected.length === 1 ? "" : "s"} from CloudFormation
              </summary>
              <ol className="mt-3 space-y-2">
                {rejected.map((a) => (
                  <li
                    key={a.attempt}
                    className="rounded-lg border border-line bg-ink/60 p-3"
                  >
                    <p className="font-mono text-[11px] text-faint">
                      Attempt {a.attempt}
                    </p>
                    <p className="mt-1 font-mono text-xs break-words text-bad/90">
                      {a.error}
                    </p>
                  </li>
                ))}
              </ol>
            </details>
          )}

          {validation && (
            <div className="border-t border-line px-5 py-4">
              {validation.status === "valid" ? (
                <>
                  <p className="flex items-center gap-2 text-xs text-dim">
                    <Terminal className="h-3.5 w-3.5" aria-hidden />
                    Deploy it from your terminal
                  </p>
                  <div className="mt-2 flex items-start gap-2 rounded-lg border border-line bg-ink/70 p-2 pl-3">
                    <code className="min-w-0 flex-1 py-1.5 font-mono text-xs leading-relaxed break-words text-slate-200">
                      {command}
                    </code>
                    <IconButton
                      onClick={() => copy(command, "command")}
                      label={copied === "command" ? "Copied" : "Copy"}
                    >
                      {copied === "command" ? (
                        <Check className="h-3.5 w-3.5 text-ok" aria-hidden />
                      ) : (
                        <Copy className="h-3.5 w-3.5" aria-hidden />
                      )}
                    </IconButton>
                  </div>
                  <p className="mt-2 text-xs leading-relaxed text-faint">
                    ValidateTemplate checks syntax and structure. A property
                    value can still be refused at deploy time, and deploying
                    creates billable resources.
                  </p>
                </>
              ) : (
                <p className="text-xs leading-relaxed text-warn">
                  {validation.status === "invalid"
                    ? "CloudFormation still rejects this template, so treat it as a draft to fix by hand."
                    : validation.note}
                </p>
              )}
            </div>
          )}
        </>
      )}
    </Card>
  );
}

const SEVERITY = {
  high: { label: "High", cls: "border-bad/40 bg-bad/10 text-bad" },
  medium: { label: "Medium", cls: "border-warn/40 bg-warn/10 text-warn" },
  low: { label: "Low", cls: "border-sky-400/40 bg-sky-400/10 text-sky-300" },
} as const;

export function CritiqueCard({ findings }: { findings: Finding[] | null }) {
  return (
    <Card kicker="Step 3" title="Well-Architected review">
      {!findings ? (
        <Skeleton lines={4} />
      ) : findings.length === 0 ? (
        <p className="p-5 text-sm text-dim">
          The model did not return any findings for this sketch.
        </p>
      ) : (
        <ul className="divide-y divide-line">
          {findings.map((f, i) => (
            <li key={i} className="px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${SEVERITY[f.severity].cls}`}
                >
                  {SEVERITY[f.severity].label}
                </span>
                <span className="font-mono text-[11px] tracking-wider text-faint uppercase">
                  {f.pillar}
                </span>
              </div>
              <h3 className="mt-2 text-sm font-semibold">{f.title}</h3>
              <p className="mt-1 text-sm leading-relaxed text-dim">
                {f.detail}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const usd = (n: number) =>
  n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
  });

export function CostCard({
  cost,
  pending,
}: {
  cost: Cost | null;
  pending: boolean;
}) {
  const max = Math.max(...(cost?.items.map((i) => i.usd) ?? [0]), 0.01);
  return (
    <Card kicker="Step 3" title="Monthly cost estimate">
      {pending ? (
        <Skeleton lines={4} />
      ) : !cost ? (
        <p className="p-5 text-sm text-dim">
          The model did not return a cost estimate for this sketch.
        </p>
      ) : (
        <div className="p-5">
          <p className="flex items-baseline gap-2">
            <span className="font-mono text-4xl font-semibold tracking-tight tabular-nums">
              {usd(cost.monthlyTotalUsd)}
            </span>
            <span className="text-sm text-dim">per month</span>
          </p>
          {cost.assumptions && (
            <p className="mt-2 text-sm leading-relaxed text-dim">
              {cost.assumptions}
            </p>
          )}
          <ul className="mt-5 space-y-3.5">
            {cost.items.map((item, i) => (
              <li key={i}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="font-medium">{item.service}</span>
                  <span className="font-mono tabular-nums text-dim">
                    {usd(item.usd)}
                  </span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-raised">
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{ width: `${Math.max((item.usd / max) * 100, 1.5)}%` }}
                  />
                </div>
                {item.note && (
                  <p className="mt-1 text-xs text-faint">{item.note}</p>
                )}
              </li>
            ))}
          </ul>
          <p className="mt-5 rounded-lg border border-line bg-ink/50 px-3 py-2 text-xs leading-relaxed text-faint">
            This is the model’s estimate, not a quote from the AWS Pricing
            API. Use the AWS Pricing Calculator before committing to a budget.
          </p>
        </div>
      )}
    </Card>
  );
}
