"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import type { ChatMessage } from "@/lib/run-sheet/chat";
import { openChatAction, pollChatAction, sendChatAction } from "./actions";
import { ClaudeStar } from "./ClaudeStar";
import { SopText } from "./SopText";

const STATUS_REQUEST = "__status__";

/**
 * The chat with Claude about one item (Tom, 2026-12-13): Claude opens with a terse status, Tom
 * talks it through, and Claude changes the item when asked. Replies come from ripley, so the
 * panel checks every two seconds while one is pending.
 */
export function ChatPanel({ itemId, onTitle }: { itemId: string; onTitle?: (title: string | null) => void }) {
  const router = useRouter();
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const bottom = useRef<HTMLDivElement>(null);
  const seenActions = useRef(0);

  const waiting = !!messages?.some((m) => m.role === "tom" && m.status === "pending");

  const take = useCallback(
    (next: ChatMessage[]) => {
      setMessages(next);
      // Claude changed the item: refresh the list behind the chat so it shows.
      const actions = next.filter((m) => m.actions.length > 0).length;
      if (actions > seenActions.current) {
        seenActions.current = actions;
        router.refresh();
      }
    },
    [router],
  );

  useEffect(() => {
    let live = true;
    openChatAction(itemId)
      .then((opened) => {
        if (!live) return;
        seenActions.current = opened.messages.filter((m) => m.actions.length > 0).length;
        setMessages(opened.messages);
        onTitle?.(opened.title);
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : "Could not open the chat."));
    return () => {
      live = false;
    };
  }, [itemId, onTitle]);

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setInterval(() => {
      pollChatAction(itemId).then(take).catch(() => {});
    }, 2000);
    return () => window.clearInterval(timer);
  }, [waiting, itemId, take]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  const send = () => {
    const body = text.trim();
    if (!body || waiting) return;
    setError(null);
    start(async () => {
      try {
        take(await sendChatAction(itemId, body));
        setText("");
      } catch (e) {
        setError(e instanceof Error ? e.message : "That did not send.");
      }
    });
  };

  const shown = (messages ?? []).filter((m) => !(m.role === "tom" && m.body === STATUS_REQUEST));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-1 py-2">
        {messages === null && !error ? <Thinking label="Opening" /> : null}
        {shown.map((m) =>
          m.role === "claude" ? (
            <div key={m.id} className="mr-6 rounded-xl bg-slate-50 px-3 py-2 ring-1 ring-inset ring-slate-200">
              <SopText body={m.body} />
              {m.actions.map((a) => (
                <p key={a} className="mt-1 text-xs text-emerald-700">
                  ✓ {a}
                </p>
              ))}
            </div>
          ) : (
            <div key={m.id} className="ml-10 whitespace-pre-wrap rounded-xl bg-slate-900 px-3 py-2 text-sm text-white">
              {m.body}
              {m.status === "error" ? <span className="block text-xs text-red-300">Claude could not answer this one.</span> : null}
            </div>
          ),
        )}
        {waiting ? <Thinking label="Claude is on it" /> : null}
        <div ref={bottom} />
      </div>
      {error ? <p className="px-1 text-sm text-red-700">{error}</p> : null}
      <div className="flex items-end gap-2 border-t border-slate-200 pt-3">
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            }
          }}
          rows={2}
          placeholder={waiting ? "Claude is answering…" : "Tell Claude what happened or what to do"}
          aria-label="Message Claude"
          className="min-w-0 flex-1 resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        <button
          type="button"
          onClick={send}
          disabled={pending || waiting || !text.trim()}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-40"
        >
          Send
        </button>
      </div>
    </div>
  );
}

function Thinking({ label }: { label: string }) {
  return (
    <p className="flex items-center gap-2 px-1 text-sm text-slate-500">
      <ClaudeStar label={label} />
      {label}…
    </p>
  );
}
