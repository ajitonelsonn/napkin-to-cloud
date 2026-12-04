"use client";

/* eslint-disable @next/next/no-img-element */
import { Camera, ImageUp, ScanLine, ShieldCheck, Sparkles } from "lucide-react";
import { useRef, useState } from "react";

const SAMPLES = [
  { src: "/samples/sample-1.jpg", name: "Serverless API", boxes: 3 },
  { src: "/samples/sample-2.jpg", name: "Static site with uploads", boxes: 4 },
  { src: "/samples/sample-3.jpg", name: "Order pipeline", boxes: 6 },
];

const STEPS = [
  {
    icon: ScanLine,
    title: "Nova Pro reads the sketch",
    text: "Boxes, labels and arrows become a list of AWS services and how they connect.",
  },
  {
    icon: Sparkles,
    title: "It writes the template",
    text: "A complete CloudFormation template appears as it is written, wiring every arrow.",
  },
  {
    icon: ShieldCheck,
    title: "CloudFormation checks it",
    text: "The real ValidateTemplate API judges the result. Errors go back to Nova until it passes.",
  },
];

export default function Dropzone({
  onImage,
  error,
}: {
  onImage: (blob: Blob) => void;
  error: string | null;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [loadingSample, setLoadingSample] = useState<string | null>(null);

  const pick = (files: FileList | null) => {
    const file = files?.[0];
    if (file) onImage(file);
  };

  const loadSample = async (src: string) => {
    setLoadingSample(src);
    try {
      const res = await fetch(src);
      onImage(await res.blob());
    } finally {
      setLoadingSample(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-5xl animate-rise">
      <div className="text-center">
        <h1 className="text-balance">
          <span className="block font-hand text-6xl leading-none text-paper sm:text-7xl md:text-8xl">
            Sketch it on a napkin.
          </span>
          <span className="mt-3 block font-mono text-2xl font-medium tracking-tight text-accent sm:text-3xl md:text-4xl">
            Ship it to the cloud.
          </span>
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-pretty text-dim sm:text-lg">
          Photograph a hand-drawn architecture. Get a CloudFormation template
          that CloudFormation itself has checked, a Well-Architected review and
          a monthly cost estimate.
        </p>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          pick(e.dataTransfer.files);
        }}
        className={`relative mt-10 rounded-3xl border-2 border-dashed p-8 text-center transition-colors sm:p-12 ${
          over
            ? "border-accent bg-accent/10"
            : "border-line bg-panel/70 hover:border-faint"
        }`}
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-accent/15 text-accent">
          <ImageUp className="h-7 w-7" aria-hidden />
        </div>
        <p className="mt-5 text-lg font-medium">
          Drop a photo of your sketch here
        </p>
        <p className="mt-1 text-sm text-dim">
          or paste one from the clipboard. JPEG, PNG or WebP.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-accent px-5 text-sm font-semibold text-ink transition hover:brightness-110 active:scale-[0.98]"
          >
            <ImageUp className="h-4 w-4" aria-hidden />
            Choose a photo
          </button>
          <button
            type="button"
            onClick={() => cameraInput.current?.click()}
            className="inline-flex h-11 items-center gap-2 rounded-xl border border-line bg-raised px-5 text-sm font-semibold transition hover:border-faint active:scale-[0.98]"
          >
            <Camera className="h-4 w-4" aria-hidden />
            Take a photo
          </button>
        </div>
        <input
          ref={fileInput}
          type="file"
          accept="image/*"
          className="sr-only"
          tabIndex={-1}
          aria-label="Choose a photo of a sketch"
          onChange={(e) => {
            pick(e.target.files);
            e.target.value = "";
          }}
        />
        <input
          ref={cameraInput}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          tabIndex={-1}
          aria-label="Take a photo of a sketch"
          onChange={(e) => {
            pick(e.target.files);
            e.target.value = "";
          }}
        />
        {error && (
          <p
            role="alert"
            className="mx-auto mt-6 max-w-xl rounded-xl border border-bad/40 bg-bad/10 px-4 py-3 text-sm text-bad"
          >
            {error}
          </p>
        )}
      </div>

      <div className="mt-8">
        <p className="text-center text-sm text-dim">
          No napkin handy? Try a sample sketch.
        </p>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {SAMPLES.map((s) => (
            <button
              key={s.src}
              type="button"
              disabled={loadingSample !== null}
              onClick={() => loadSample(s.src)}
              className="group overflow-hidden rounded-2xl border border-line bg-panel text-left transition hover:-translate-y-0.5 hover:border-accent/70 disabled:opacity-60"
            >
              <img
                src={s.src}
                alt={`Sample napkin sketch: ${s.name}`}
                className="aspect-[3/2] w-full object-cover transition group-hover:scale-[1.03]"
              />
              <span className="flex items-center justify-between px-4 py-3">
                <span className="text-sm font-medium">{s.name}</span>
                <span className="font-mono text-xs text-faint">
                  {s.boxes} boxes
                </span>
              </span>
            </button>
          ))}
        </div>
      </div>

      <ol className="mt-14 grid gap-4 md:grid-cols-3">
        {STEPS.map((s, i) => (
          <li
            key={s.title}
            className="rounded-2xl border border-line bg-panel/60 p-5"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-raised text-accent">
                <s.icon className="h-[18px] w-[18px]" aria-hidden />
              </span>
              <span className="font-mono text-xs text-faint">0{i + 1}</span>
            </div>
            <h2 className="mt-4 text-[15px] font-semibold">{s.title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-dim">{s.text}</p>
          </li>
        ))}
      </ol>
    </div>
  );
}
