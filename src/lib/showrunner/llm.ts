/**
 * The model call behind Plan a video and the script (Tom, 2026-12-04: no money for OpenAI credit right now).
 * OpenAI first when it has a key; if that call fails (no credit, refused, down) and a Gemini key is set, Gemini's
 * free tier answers instead. Returns the raw JSON text; callers validate it.
 */

export function outputText(response: unknown): string | null {
  if (!response || typeof response !== "object") return null;
  const value = response as { status?: unknown; output_text?: unknown; output?: unknown };
  if (value.status !== "completed") return null;
  if (typeof value.output_text === "string") return value.output_text;
  if (!Array.isArray(value.output)) return null;
  for (const item of value.output) {
    if (!item || typeof item !== "object" || !("content" in item) || !Array.isArray(item.content)) continue;
    for (const content of item.content) {
      if (content && typeof content === "object" && "type" in content && content.type === "output_text" && "text" in content && typeof content.text === "string") return content.text;
    }
  }
  return null;
}

export type JsonAsk = { instructions: string; input: string; schema: object; name: string; maxTokens: number; model?: string };
export type JsonAnswer = { raw: string; model: string };

const GEMINI_DEFAULT = "gemini-flash-latest";
/** When Flash is overloaded (503) or stalls, the lighter model still answers in seconds (2026-12-05: Flash took 45-60 s to say hi). */
const GEMINI_BACKUP = "gemini-flash-lite-latest"; // a Gemini 3 model: takes thinkingLevel, rejects thinkingBudget (400)

async function askOpenAI(ask: JsonAsk, key: string, fetcher: typeof fetch): Promise<JsonAnswer> {
  const model = ask.model || process.env.SHOWRUNNER_PLAN_MODEL || "gpt-5.5";
  const response = await fetcher("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      store: false,
      max_output_tokens: ask.maxTokens,
      ...(model.startsWith("gpt-5") ? { reasoning: { effort: process.env.SHOWRUNNER_PLAN_EFFORT || "none" } } : {}),
      instructions: ask.instructions,
      input: ask.input,
      text: { format: { type: "json_schema", name: ask.name, strict: true, schema: ask.schema } },
    }),
    signal: AbortSignal.timeout(55_000),
  });
  if (!response.ok) throw new Error(`OpenAI ${response.status}`);
  const raw = outputText(await response.json());
  if (!raw) throw new Error("OpenAI returned nothing");
  return { raw, model };
}

async function askGemini(ask: JsonAsk, key: string, fetcher: typeof fetch, model: string, timeoutMs: number): Promise<JsonAnswer> {
  const response = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      systemInstruction: {
        parts: [{ text: `${ask.instructions}\n\nReply with ONLY a JSON object that matches this JSON Schema exactly (every field present):\n${JSON.stringify(ask.schema)}` }],
      },
      contents: [{ role: "user", parts: [{ text: ask.input }] }],
      // No extra thinking: the free Flash model otherwise takes ~50 s, near the page's time limit.
      generationConfig: { responseMimeType: "application/json", maxOutputTokens: Math.max(ask.maxTokens, 8000), thinkingConfig: model === GEMINI_BACKUP ? { thinkingLevel: "minimal" } : { thinkingBudget: 0 } },
    }),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new Error(`Gemini ${response.status}`);
  const data = (await response.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const raw = (data.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? "").join("");
  if (!raw) throw new Error("Gemini returned nothing");
  return { raw, model };
}

/** OpenAI, then Gemini Flash, then Gemini Flash-Lite. Throws a plain message when neither can answer. */
export async function askJson(ask: JsonAsk, fetcher: typeof fetch = fetch): Promise<JsonAnswer> {
  const openai = process.env.OPENAI_API_KEY;
  const gemini = process.env.GEMINI_API_KEY;
  if (!openai && !gemini) throw new Error("Johnny is not set up here (no AI key). Nothing was saved.");
  if (openai) {
    try {
      return await askOpenAI(ask, openai, fetcher);
    } catch (error) {
      if (!gemini) throw new Error(`Johnny could not be reached (${error instanceof Error ? error.message : "error"}). Try again.`);
    }
  }
  const main = process.env.SHOWRUNNER_GEMINI_MODEL || GEMINI_DEFAULT;
  // Both Gemini models, the set one first; when Google says it is busy (503/429), one more try after a short wait
  // (2026-12-06: a free-tier 503 failed Roll ideas outright).
  const models = [main, main === GEMINI_BACKUP ? GEMINI_DEFAULT : GEMINI_BACKUP];
  let last: unknown = null;
  for (const model of models) {
    try {
      return await askGemini(ask, gemini!, fetcher, model, 40_000);
    } catch (error) {
      last = error;
    }
  }
  if (last instanceof Error && /Gemini (503|429)/.test(last.message)) {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    try {
      return await askGemini(ask, gemini!, fetcher, models[0], 40_000);
    } catch (error) {
      last = error;
    }
  }
  throw new Error(`Johnny could not be reached (${last instanceof Error ? last.message : "error"}). Try again.`);
}
