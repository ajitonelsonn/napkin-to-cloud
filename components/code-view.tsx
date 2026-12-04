"use client";

import { useEffect, useRef, type ReactNode } from "react";

const TOKEN =
  /(![A-Za-z:]+|AWS::[A-Za-z0-9:]+|'[^']*'|"[^"]*"|\s#.*$|\b\d+(?:\.\d+)?\b|\b(?:true|false|null)\b)/g;

function colourValue(text: string, key: string): ReactNode[] {
  return text.split(TOKEN).map((part, i) => {
    if (!part) return null;
    let cls = "";
    if (part.startsWith("!")) cls = "text-accent";
    else if (part.startsWith("AWS::")) cls = "text-teal-300";
    else if (/^['"]/.test(part)) cls = "text-amber-200";
    else if (/^\s#/.test(part)) cls = "text-faint italic";
    else if (/^(\d|true|false|null)/.test(part)) cls = "text-violet-300";
    return cls ? (
      <span key={`${key}-${i}`} className={cls}>
        {part}
      </span>
    ) : (
      part
    );
  });
}

function colourLine(line: string, n: number): ReactNode {
  if (/^\s*#/.test(line))
    return <span className="text-faint italic">{line}</span>;
  const m = line.match(/^(\s*(?:-\s+)?)([A-Za-z0-9_.:/-]+?)(:)(\s.*|)$/);
  if (m)
    return (
      <>
        {m[1]}
        <span className="text-sky-300">{m[2]}</span>
        <span className="text-faint">{m[3]}</span>
        {colourValue(m[4], `v${n}`)}
      </>
    );
  return colourValue(line, `l${n}`);
}

export default function CodeView({
  code,
  streaming,
}: {
  code: string;
  streaming: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const lines = code.split("\n");

  // Follow the text while it is being written.
  useEffect(() => {
    if (streaming && box.current)
      box.current.scrollTop = box.current.scrollHeight;
  }, [code, streaming]);

  // Once writing stops, return to the top so the template reads from line 1.
  useEffect(() => {
    if (!streaming && box.current) box.current.scrollTop = 0;
  }, [streaming]);

  return (
    <div
      ref={box}
      tabIndex={0}
      role="region"
      aria-label="CloudFormation template"
      className="scroll-thin max-h-[34rem] overflow-auto bg-[#0b1119] py-4 font-mono text-[12.5px] leading-[1.65]"
    >
      <table className="border-collapse">
        <tbody>
          {lines.map((line, i) => (
            <tr key={i}>
              <td
                aria-hidden
                className="w-12 min-w-12 pr-4 text-right align-top text-faint/70 select-none"
              >
                {i + 1}
              </td>
              <td className="pr-6 whitespace-pre text-slate-200">
                {colourLine(line, i)}
                {streaming && i === lines.length - 1 && (
                  <span className="ml-0.5 inline-block h-[1.05em] w-[7px] translate-y-[3px] animate-caret bg-accent" />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
