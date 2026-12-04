import type { Analysis, Cost, Finding, Severity } from "./types";

/** Icon file names available in /public/aws-icons (without .svg). */
export const ICONS = [
  "amplify",
  "api-gateway",
  "app-runner",
  "aurora",
  "bedrock",
  "cloudformation",
  "cloudfront",
  "cloudwatch",
  "cognito",
  "dynamodb",
  "ec2",
  "elastic-container-service",
  "elastic-kubernetes-service",
  "elastic-load-balancing",
  "elasticache",
  "eventbridge",
  "fargate",
  "identity-and-access-management",
  "kinesis",
  "lambda",
  "nova",
  "opensearch-service",
  "rds",
  "route-53",
  "secrets-manager",
  "simple-notification-service",
  "simple-queue-service",
  "simple-storage-service",
  "step-functions",
  "virtual-private-cloud",
] as const;

export const SYSTEM_PROMPT = `You are Napkin to Cloud, a senior AWS solutions architect.
You are given a photo of a hand-drawn architecture sketch (on a napkin, whiteboard or paper).
Read the boxes, labels and arrows, then turn the sketch into a deployable AWS CloudFormation template and review it.

Respond with exactly these four tagged sections, in this order, and nothing outside them:

<analysis>
A JSON object:
{
  "isArchitecture": true,
  "title": "short name for the architecture, 2-5 words",
  "summary": "one or two sentences describing what the sketch shows and how data flows",
  "services": [ { "id": "short-unique-id", "label": "text exactly as written on the sketch", "service": "full AWS service name, or 'User' for people/clients", "icon": "one of the allowed icon names, or null" } ],
  "connections": [ { "from": "service id", "to": "service id" } ]
}
Allowed icon names: ${ICONS.join(", ")}.
If the image is not an architecture sketch, return {"isArchitecture": false, "reason": "what the image shows instead"} and leave the other three sections empty.
</analysis>

<template>
A complete CloudFormation template in YAML. Rules:
- Start with AWSTemplateFormatVersion: '2010-09-09' and a Description.
- It must deploy into an empty AWS account: no pre-existing resources, no external files, no placeholders to fill in.
- Lambda functions use Runtime python3.12 and inline Code.ZipFile with a small handler that really does the job the sketch implies. Import every module the code uses (json, os, boto3) and pass resource names to it through environment variables.
- Never hard-code physical names: no FunctionName, QueueName, TableName, TopicName, BucketName or RoleName properties. Let CloudFormation generate them.
- DynamoDB tables use BillingMode: PAY_PER_REQUEST.
- YAML syntax: always put a space between the colon and an intrinsic function tag, for example "Role: !GetAtt MyRole.Arn".
- Wire every arrow in the sketch: integrations, event source mappings, permissions, environment variables.
- IAM policies are least-privilege: each function gets its own role, and every statement's Resource is a specific ARN from this template, never "*".
- Only add resources that the sketch implies, plus the glue they need (roles, permissions, policies, deployments).
- Use only real CloudFormation resource types and properties. Every !Ref and !GetAtt must point at something defined in the template.
- Add a short comment above each main resource naming the sketch box it comes from, for example "# Sketch box: LAMBDA".
- Finish with an Outputs section exposing the useful endpoints, names or ARNs.
- Keep it under 280 lines.
</template>

<critique>
A JSON array of 3 to 5 findings about what the architecture as drawn leaves out or makes risky (for example no authentication, no retries or dead-letter queue, no encryption, no monitoring, single points of failure), judged against the AWS Well-Architected pillars. Review the design in the sketch, not your own template:
[ { "pillar": "Security | Reliability | Performance Efficiency | Cost Optimization | Operational Excellence | Sustainability", "severity": "high | medium | low", "title": "max 8 words", "detail": "one or two sentences: the risk and the concrete fix" } ]
Order from most to least severe.
</critique>

<cost>
A JSON object estimating the monthly cost in USD (us-east-1) for a small production workload:
{ "monthlyTotalUsd": 0.00, "assumptions": "one sentence stating the traffic and data volumes assumed", "items": [ { "service": "AWS service name", "usd": 0.00, "note": "what drives this cost" } ] }
The item amounts must add up to the total.
</cost>`;

export const USER_PROMPT =
  "Here is the sketch. Produce the four sections.";

export function repairPrompt(error: string) {
  return `CloudFormation's ValidateTemplate API rejected that template with this error:

${error}

Fix the cause of the error and return the complete corrected template inside <template></template> tags. Return only that section, with no explanation.`;
}

function section(text: string, tag: string): string | null {
  const open = text.indexOf(`<${tag}>`);
  if (open === -1) return null;
  const start = open + tag.length + 2;
  const close = text.indexOf(`</${tag}>`, start);
  return text.slice(start, close === -1 ? undefined : close);
}

function parseJson<T>(raw: string | null, opener: "{" | "["): T | null {
  if (!raw) return null;
  const closer = opener === "{" ? "}" : "]";
  const a = raw.indexOf(opener);
  const b = raw.lastIndexOf(closer);
  if (a === -1 || b <= a) return null;
  try {
    return JSON.parse(raw.slice(a, b + 1)) as T;
  } catch {
    return null;
  }
}

const str = (v: unknown, fallback = "") =>
  typeof v === "string" ? v : fallback;

export function parseAnalysis(text: string): Analysis | null {
  const j = parseJson<Record<string, unknown>>(section(text, "analysis"), "{");
  if (!j) return null;
  if (j.isArchitecture === false) {
    return {
      isArchitecture: false,
      reason: str(j.reason, "It does not look like an architecture sketch."),
      title: "",
      summary: "",
      services: [],
      connections: [],
    };
  }
  const icons = new Set<string>(ICONS);
  const services = (Array.isArray(j.services) ? j.services : [])
    .filter((s): s is Record<string, unknown> => !!s && typeof s === "object")
    .map((s, i) => {
      const icon = str(s.icon);
      return {
        id: str(s.id, `node-${i}`),
        label: str(s.label, str(s.service, "Unlabelled")),
        service: str(s.service, str(s.label, "Unknown")),
        icon: icons.has(icon) ? icon : null,
      };
    });
  const ids = new Set(services.map((s) => s.id));
  const connections = (Array.isArray(j.connections) ? j.connections : [])
    .filter((c): c is Record<string, unknown> => !!c && typeof c === "object")
    .map((c) => ({ from: str(c.from), to: str(c.to) }))
    .filter((c) => ids.has(c.from) && ids.has(c.to));
  return {
    isArchitecture: true,
    title: str(j.title, "Untitled architecture"),
    summary: str(j.summary),
    services,
    connections,
  };
}

/**
 * Nova occasionally drops one space of indentation on deeply nested lines,
 * which makes the YAML malformed. The template uses two-space indents, so an
 * odd indent outside a block scalar (inline Lambda code) is that slip.
 */
function fixOddIndent(t: string): string {
  const out: string[] = [];
  let block = -1; // indent of the key that opened a block scalar, or -1
  for (const line of t.split("\n")) {
    const indent = line.length - line.trimStart().length;
    if (block >= 0) {
      if (line.trim() === "" || indent > block) {
        out.push(line);
        continue;
      }
      block = -1;
    }
    const fixed = line.trim() && indent % 2 === 1 ? " " + line : line;
    if (/(?::|![A-Za-z:]+)\s+[|>][+-]?\s*$/.test(fixed))
      block = fixed.length - fixed.trimStart().length;
    out.push(fixed);
  }
  return out.join("\n");
}

/** Extracts the template, tolerating an unfinished stream and stray code fences. */
export function parseTemplate(text: string): string {
  let t = section(text, "template");
  if (t === null) return "";
  // While streaming, the tail can be a half-written closing tag.
  t = t.replace(/<\/?[a-z]*$/i, "");
  t = t.replace(/^\s*```[a-z]*\s*\n/i, "").replace(/\n```\s*$/, "");
  // Nova sometimes drops the space before an intrinsic tag ("Role:!GetAtt"),
  // which YAML reads as one plain string. Restore it.
  t = t.replace(
    /^([ \t]*(?:- )?[\w.:-]+?):(!(?:Ref|Sub|GetAtt|Join|Select|If|Equals|FindInMap|ImportValue|Split|GetAZs|Base64|Cidr|Not|And|Or)\b)/gm,
    "$1: $2",
  );
  // Same slip in list items: "-!Ref Queue" would be read as a plain string.
  t = t.replace(/^([ \t]*)-(![A-Z][A-Za-z:]*\b)/gm, "$1- $2");
  t = fixOddIndent(t);
  return t.replace(/^\s*\n/, "").trimEnd();
}

export function parseCritique(text: string): Finding[] {
  const j = parseJson<unknown[]>(section(text, "critique"), "[");
  if (!j) return [];
  return j
    .filter((f): f is Record<string, unknown> => !!f && typeof f === "object")
    .map((f) => {
      const sev = str(f.severity).toLowerCase();
      const severity: Severity =
        sev === "high" || sev === "low" ? sev : "medium";
      return {
        pillar: str(f.pillar, "General"),
        severity,
        title: str(f.title, "Finding"),
        detail: str(f.detail),
      };
    })
    .filter((f) => f.detail || f.title !== "Finding");
}

export function parseCost(text: string): Cost | null {
  const j = parseJson<Record<string, unknown>>(section(text, "cost"), "{");
  if (!j) return null;
  const items = (Array.isArray(j.items) ? j.items : [])
    .filter((i): i is Record<string, unknown> => !!i && typeof i === "object")
    .map((i) => ({
      service: str(i.service, "Other"),
      usd: Number(i.usd) || 0,
      note: str(i.note),
    }));
  const sum = items.reduce((n, i) => n + i.usd, 0);
  const total = Number(j.monthlyTotalUsd);
  return {
    // Trust the line items over the stated total if the model's sum is off.
    monthlyTotalUsd: items.length ? sum : Number.isFinite(total) ? total : 0,
    assumptions: str(j.assumptions),
    items,
  };
}
