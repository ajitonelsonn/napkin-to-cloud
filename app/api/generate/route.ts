import {
  BedrockRuntimeClient,
  ConverseCommand,
  ConverseStreamCommand,
  type Message,
} from "@aws-sdk/client-bedrock-runtime";
import {
  CloudFormationClient,
  ValidateTemplateCommand,
} from "@aws-sdk/client-cloudformation";
import {
  SYSTEM_PROMPT,
  USER_PROMPT,
  parseAnalysis,
  parseCost,
  parseCritique,
  parseTemplate,
  repairPrompt,
} from "@/lib/prompt";
import type { Attempt, StreamEvent, Validation } from "@/lib/types";

export const maxDuration = 180;

const REGION = process.env.AWS_REGION || "us-east-1";
const MODEL_ID = process.env.BEDROCK_MODEL_ID || "amazon.nova-pro-v1:0";
const MAX_REPAIRS = 3;
const MAX_IMAGE_BYTES = 4.5 * 1024 * 1024;
const FORMATS = new Set(["jpeg", "png", "webp"]);

// A public URL spends the owner's Bedrock budget, so cap how often it can be called.
const WINDOW_MS = 10 * 60 * 1000;
const PER_CLIENT = 8;
const PER_INSTANCE = 80;
const hits = new Map<string, number[]>();

function allow(client: string): boolean {
  const now = Date.now();
  let total = 0;
  for (const [key, times] of hits) {
    const recent = times.filter((t) => now - t < WINDOW_MS);
    if (recent.length) hits.set(key, recent);
    else hits.delete(key);
    total += recent.length;
  }
  const mine = hits.get(client) ?? [];
  if (mine.length >= PER_CLIENT || total >= PER_INSTANCE) return false;
  hits.set(client, [...mine, now]);
  return true;
}

const bedrock = new BedrockRuntimeClient({ region: REGION });
const cloudformation = new CloudFormationClient({ region: REGION });

const inferenceConfig = { maxTokens: 5000, temperature: 0.2 };

function friendlyError(err: unknown): string {
  const e = err as { name?: string; message?: string };
  if (e?.name === "AccessDeniedException")
    return `AWS denied the request to Bedrock. Check that model access for ${MODEL_ID} is enabled in ${REGION} and that your credentials allow bedrock:InvokeModel.`;
  if (e?.name === "CredentialsProviderError")
    return "No AWS credentials were found on the server. Run `aws configure` or set AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.";
  if (e?.name === "ThrottlingException")
    return "Bedrock is throttling requests right now. Wait a few seconds and try again.";
  return e?.message || "Something went wrong while generating the template.";
}

async function run(
  send: (e: StreamEvent) => void,
  bytes: Uint8Array,
  format: "jpeg" | "png" | "webp",
  signal: AbortSignal,
) {
  const started = Date.now();
  const messages: Message[] = [
    {
      role: "user",
      content: [{ image: { format, source: { bytes } } }, { text: USER_PROMPT }],
    },
  ];

  // 1. Nova reads the sketch and streams back all four sections.
  send({ type: "stage", stage: "read" });
  const response = await bedrock.send(
    new ConverseStreamCommand({
      modelId: MODEL_ID,
      system: [{ text: SYSTEM_PROMPT }],
      messages,
      inferenceConfig,
    }),
    { abortSignal: signal },
  );

  let text = "";
  let analysisSent = false;
  let drafted = false;
  let lastPush = 0;
  let lastTemplate = "";

  for await (const chunk of response.stream ?? []) {
    const delta = chunk.contentBlockDelta?.delta?.text;
    if (!delta) continue;
    text += delta;

    if (!analysisSent && text.includes("</analysis>")) {
      analysisSent = true;
      const analysis = parseAnalysis(text);
      if (analysis && !analysis.isArchitecture) {
        send({
          type: "error",
          message: `That doesn't look like an architecture sketch. ${analysis.reason ?? ""}`.trim(),
        });
        return;
      }
      if (analysis) send({ type: "analysis", analysis });
      send({ type: "stage", stage: "draft" });
    }

    if (analysisSent && !drafted) {
      const now = Date.now();
      const done = text.includes("</template>");
      if (done || now - lastPush > 120) {
        const partial = parseTemplate(text);
        if (partial && partial !== lastTemplate) {
          lastTemplate = partial;
          lastPush = now;
          send({ type: "template", text: partial });
        }
      }
      if (done) {
        drafted = true;
        send({ type: "stage", stage: "review" });
      }
    }
  }

  const analysis = parseAnalysis(text);
  if (!analysis) {
    send({
      type: "error",
      message: "The model's answer could not be read. Try again, or use a clearer photo.",
    });
    return;
  }
  if (!analysis.isArchitecture) {
    send({
      type: "error",
      message: `That doesn't look like an architecture sketch. ${analysis.reason ?? ""}`.trim(),
    });
    return;
  }
  if (!analysisSent) send({ type: "analysis", analysis });

  let template = parseTemplate(text);
  if (!template) {
    send({
      type: "error",
      message: "The model did not return a template. Try again.",
    });
    return;
  }
  send({ type: "template", text: template });
  const critique = parseCritique(text);
  const cost = parseCost(text);

  // 2. CloudFormation checks the template; errors go back to Nova for repair.
  send({ type: "stage", stage: "validate" });
  const attempts: Attempt[] = [];
  const validation: Validation = {
    status: "invalid",
    attempts,
    capabilities: [],
    parameters: [],
  };
  messages.push({ role: "assistant", content: [{ text }] });

  for (let n = 1; n <= MAX_REPAIRS + 1; n++) {
    try {
      const out = await cloudformation.send(
        new ValidateTemplateCommand({ TemplateBody: template }),
        { abortSignal: signal },
      );
      const attempt = { attempt: n, ok: true };
      attempts.push(attempt);
      send({ type: "attempt", attempt });
      validation.status = "valid";
      validation.capabilities = out.Capabilities ?? [];
      validation.parameters = (out.Parameters ?? [])
        .map((p) => p.ParameterKey ?? "")
        .filter(Boolean);
      break;
    } catch (err) {
      const e = err as { name?: string; message?: string };
      if (e.name !== "ValidationError") {
        // The check itself failed (permissions, network), so say so plainly.
        validation.status = "unavailable";
        validation.note =
          e.name === "AccessDenied" || e.name === "AccessDeniedException"
            ? "These AWS credentials are not allowed to call cloudformation:ValidateTemplate, so the template was not checked."
            : `CloudFormation could not be reached, so the template was not checked. ${e.message ?? ""}`.trim();
        break;
      }
      const error = e.message ?? "Template rejected.";
      const attempt = { attempt: n, ok: false, error };
      attempts.push(attempt);
      send({ type: "attempt", attempt });
      if (n > MAX_REPAIRS) break;

      send({ type: "repairing", round: n });
      messages.push({ role: "user", content: [{ text: repairPrompt(error) }] });
      const fix = await bedrock.send(
        new ConverseCommand({
          modelId: MODEL_ID,
          system: [{ text: SYSTEM_PROMPT }],
          messages,
          inferenceConfig,
        }),
        { abortSignal: signal },
      );
      const fixText =
        fix.output?.message?.content?.map((c) => c.text ?? "").join("") ?? "";
      const repaired = parseTemplate(fixText);
      messages.push({
        role: "assistant",
        content: [{ text: fixText || "<template></template>" }],
      });
      if (repaired) {
        template = repaired;
        send({ type: "template", text: template });
      }
    }
  }

  send({ type: "stage", stage: "done" });
  send({
    type: "result",
    result: {
      analysis,
      template,
      critique,
      cost,
      validation,
      model: MODEL_ID,
      ms: Date.now() - started,
    },
  });
}

export async function POST(req: Request) {
  const client =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
  if (!allow(client)) {
    return Response.json(
      { error: "Too many sketches in a short time. Wait a few minutes and try again." },
      { status: 429 },
    );
  }
  let body: { image?: unknown; format?: unknown };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  const format = typeof body.format === "string" ? body.format : "";
  if (typeof body.image !== "string" || !FORMATS.has(format)) {
    return Response.json(
      { error: "Send a JPEG, PNG or WebP image." },
      { status: 400 },
    );
  }
  const bytes = new Uint8Array(Buffer.from(body.image, "base64"));
  if (bytes.length === 0 || bytes.length > MAX_IMAGE_BYTES) {
    return Response.json(
      { error: "The image is empty or larger than 4.5 MB." },
      { status: 413 },
    );
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      let closed = false;
      const send = (e: StreamEvent) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(JSON.stringify(e) + "\n"));
        } catch {
          closed = true;
        }
      };
      try {
        await run(send, bytes, format as "jpeg" | "png" | "webp", req.signal);
      } catch (err) {
        if (!req.signal.aborted) {
          console.error("[generate]", err);
          send({ type: "error", message: friendlyError(err) });
        }
      } finally {
        closed = true;
        try {
          controller.close();
        } catch {
          /* already closed by a disconnect */
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
