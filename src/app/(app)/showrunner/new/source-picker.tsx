"use client";

import { useState, useSyncExternalStore } from "react";
import { newVideoAppHref, type SendSettings } from "@/lib/showrunner/production";
import { parseSendSettings, saveSendSettings, storedSendSettings } from "@/lib/showrunner/send-settings";

type Source = "phone" | "canon" | "ripley";

const sources: { id: Source; title: string; detail: string }[] = [
  { id: "phone", title: "My phone", detail: "Video, photos, and other media on your phone" },
  { id: "canon", title: "Canon C100 SD card", detail: "Camera files and the full card structure" },
  { id: "ripley", title: "Already on ripley", detail: "Files that have already been copied to the video computer" },
];

function noSubscribe() {
  return () => {};
}

/** Steps 2 and 3 of New video (Tom, 2026-12-03): settings, then where the files are. Kept mounted across both. */
export function SourcePicker({
  stage,
  onNext,
  initialInstructions = "",
  brandName,
}: {
  stage: "settings" | "files";
  onNext: () => void;
  initialInstructions?: string;
  brandName: string;
}) {
  const [source, setSource] = useState<Source | null>(null);
  const [onPhone, setOnPhone] = useState(false);
  const [origin, setOrigin] = useState("");
  const [instructions, setInstructions] = useState(initialInstructions.slice(0, 50000));
  // Full auto and Wi-Fi only live here, not on a screen in the app (Tom, 2026-12-02).
  const stored = useSyncExternalStore(noSubscribe, storedSendSettings, () => null);
  const [chosen, setChosen] = useState<SendSettings | null>(null);
  const settings = chosen ?? parseSendSettings(stored);

  function toggle(key: keyof SendSettings) {
    const next = { ...settings, [key]: !settings[key] };
    setChosen(next);
    saveSendSettings(next);
  }

  function phoneHref() {
    const note = instructions.trim().slice(0, 50000);
    const path = "/phone" + (note ? `?instructions=${encodeURIComponent(note)}` : "");
    return window.location.origin + path;
  }

  if (stage === "settings") {
    return (
    <section>
      <label className="block">
        <span className="block text-sm font-semibold text-slate-900">Instructions for this video</span>
        <span className="mt-1 block text-sm text-slate-600">Optional. Anything to focus on, extra footage already on ripley, a YouTube video to include.</span>
        <textarea
          value={instructions}
          onChange={(event) => setInstructions(event.target.value.slice(0, 50000))}
          rows={initialInstructions ? 10 : 3}
          className="mt-3 w-full rounded-2xl border border-slate-200 bg-white p-3 text-base text-slate-900"
        />
      </label>
      <div className="mt-5 space-y-3">
        <Toggle
          on={settings.auto}
          onClick={() => toggle("auto")}
          title="Full auto"
          detail={settings.auto ? "Builds and publishes on its own once everything arrives." : "Starts on the talking head, then waits for more clips or Finish."}
        />
        <Toggle
          on={settings.wifiOnly}
          onClick={() => toggle("wifiOnly")}
          title="Wi-Fi only"
          detail={settings.wifiOnly ? "Waits for Wi-Fi; never sends over mobile data." : "Sends over mobile data too."}
        />
      </div>
      <button type="button" onClick={onNext} className="mt-6 w-full rounded-xl bg-[#ff0000] px-4 py-3 text-base font-semibold text-white hover:bg-red-700">
        Next · Files
      </button>
    </section>
    );
  }

  return (
    <section>
      <p className="text-slate-600">Where are the video files for {brandName} right now?</p>
      <div className="mt-4 grid gap-3 lg:grid-cols-3">
        {sources.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={source === item.id}
            onClick={() => {
              setSource(item.id);
              if (item.id === "phone") {
                const phone = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
                // On the phone itself, go straight to sending; no extra screen. On Android the SWapp
                // app's uploader opens (it keeps sending in the background); without the app, Chrome
                // falls back to the web send page.
                if (phone) {
                  const web = phoneHref();
                  window.location.href = /Android/i.test(navigator.userAgent)
                    ? newVideoAppHref(settings, instructions, web)
                    : web.replace(window.location.origin, "");
                  return;
                }
                setOnPhone(phone);
                setOrigin(window.location.origin);
              }
            }}
            className={`rounded-2xl border p-5 text-left hover:border-slate-500 ${source === item.id ? "border-slate-900 bg-slate-50" : "border-slate-200 bg-white"}`}
          >
            <span className="block font-semibold text-slate-900">{item.title}</span>
            <span className="mt-1 block text-sm text-slate-600">{item.detail}</span>
          </button>
        ))}
      </div>
      {source === "phone" ? (
        <div className="mt-6 rounded-2xl bg-slate-50 p-5">
          <h2 className="font-semibold text-slate-900">The video is on your phone</h2>
          {onPhone ? (
            <>
              <p className="mt-2 text-sm text-slate-600">Choose the video and any photos on this phone. You will see a receipt when each file reaches ripley.</p>
              <a className="mt-4 inline-flex rounded-full bg-slate-900 px-5 py-3 text-sm font-semibold text-white" href={phoneHref().replace(origin, "") || "/phone"}>Send files from this phone</a>
            </>
          ) : (
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-700">
              <li>On your phone, open this site and sign in: <span className="font-semibold break-all">{origin}</span></li>
              <li>Tap <span className="font-semibold">Create new video</span>, then <span className="font-semibold">My phone</span>.</li>
              <li>Pick the talking clips, b-roll and photos together.</li>
              <li>Each file shows a receipt when it reaches ripley. You can leave this page open here.</li>
            </ol>
          )}
        </div>
      ) : source === "canon" ? (
        <p className="mt-6 rounded-2xl bg-slate-50 p-5 text-sm text-slate-700">Keep the full SD card structure. The card copy step is still being connected to this screen.</p>
      ) : source === "ripley" ? (
        <p className="mt-6 rounded-2xl bg-slate-50 p-5 text-sm text-slate-700">The ripley file picker is still being connected to this screen.</p>
      ) : null}
    </section>
  );
}

function Toggle({ on, onClick, title, detail }: { on: boolean; onClick: () => void; title: string; detail: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={onClick} className="flex w-full items-center gap-4 text-left">
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-semibold text-slate-900">{title}</span>
        <span className="block text-sm text-slate-600">{detail}</span>
      </span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${on ? "bg-teal-600" : "bg-slate-300"}`} aria-hidden="true">
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </button>
  );
}
