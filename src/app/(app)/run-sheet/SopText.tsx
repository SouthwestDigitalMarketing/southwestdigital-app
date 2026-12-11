/**
 * Shows an SOP's Markdown as plain React text: headings, lists, tables as
 * monospace lines, **bold**, `code` and [links](...) as their words. No HTML is
 * ever injected, so vault text cannot run in the page.
 */
export function SopText({ body }: { body: string }) {
  const blocks: React.ReactNode[] = [];
  let list: string[] = [];
  let pre: string[] = [];
  let para: string[] = [];
  let fence = false;

  // Lines wrapped in the file belong to one paragraph.
  const flushPara = () => {
    if (para.length === 0) return;
    blocks.push(
      <p key={`p${blocks.length}`} className="my-2">
        {inline(para.join(" "))}
      </p>,
    );
    para = [];
  };

  const flushList = () => {
    flushPara();
    if (list.length === 0) return;
    blocks.push(
      <ul key={`ul${blocks.length}`} className="my-2 list-disc space-y-1 pl-5">
        {list.map((item, i) => (
          <li key={i}>{inline(item)}</li>
        ))}
      </ul>,
    );
    list = [];
  };
  const flushPre = () => {
    if (pre.length === 0) return;
    blocks.push(
      <pre key={`pre${blocks.length}`} className="my-2 overflow-x-auto rounded bg-slate-50 p-2 text-xs">
        {pre.join("\n")}
      </pre>,
    );
    pre = [];
  };

  for (const raw of body.split("\n")) {
    const line = raw.trimEnd();
    if (line.trim().startsWith("```")) {
      flushList();
      if (fence) flushPre();
      fence = !fence;
      continue;
    }
    if (fence || line.trim().startsWith("|")) {
      flushList();
      pre.push(line);
      continue;
    }
    flushPre();
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    const item = line.match(/^\s*(?:[-*]|\d+\.)\s+(.*)$/);
    if (heading) {
      flushList();
      const size = heading[1].length <= 2 ? "text-base" : "text-sm";
      blocks.push(
        <p key={`h${blocks.length}`} className={`mt-4 font-semibold text-slate-900 ${size}`}>
          {inline(heading[2])}
        </p>,
      );
    } else if (item) {
      flushPara();
      list.push(item[1]);
    } else if (line.trim()) {
      if (list.length > 0 && /^\s+/.test(raw)) {
        // An indented line continues the list item above it.
        list[list.length - 1] += ` ${line.trim()}`;
      } else {
        if (list.length > 0) flushList();
        para.push(line.trim());
      }
    } else {
      flushList();
    }
  }
  flushList();
  flushPre();
  return <div className="text-sm leading-relaxed text-slate-700">{blocks}</div>;
}

function inline(text: string): React.ReactNode[] {
  const parts = text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, a, b) => b ?? a);
  return parts.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`"))
      return (
        <code key={i} className="rounded bg-slate-100 px-1 text-xs">
          {part.slice(1, -1)}
        </code>
      );
    return part;
  });
}
