import { NextResponse } from "next/server";
import { PipeBrandError, resolveBrand } from "@/lib/pipe/contacts";
import { authenticateOperationsRequest } from "@/lib/operations/api";
import { runRecurringCheck, type RecurringTemplateInput } from "@/lib/operations/serviceCheck";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");

/**
 * Recurring invoice templates vs monthly records, before `month` starts.
 * Body: { brand, month: "YYYY-MM", templates: [...] } with the fields `qb
 * recurring --json` prints. `ops recurring-check` sends it from ripley.
 * Posts the onboarding "recurring invoice set up" step for clients whose
 * template passed; changes nothing else.
 */
export async function POST(request: Request) {
  const auth = authenticateOperationsRequest(request.headers.get("authorization"));
  if (!auth.ok) {
    return NextResponse.json(
      { error: auth.status === 503 ? "Operations API is not configured." : "Unauthorized." },
      { status: auth.status },
    );
  }
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const month = typeof body?.month === "string" ? body.month.trim() : "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) return NextResponse.json({ error: "month must be YYYY-MM" }, { status: 400 });
  if (!Array.isArray(body?.templates)) return NextResponse.json({ error: "templates must be an array" }, { status: 400 });
  const templates: RecurringTemplateInput[] = [];
  for (const row of body.templates as unknown[]) {
    const r = (row ?? {}) as Record<string, unknown>;
    const id = text(r.id, 40);
    const total = Number(r.total);
    if (!id || !Number.isFinite(total)) return NextResponse.json({ error: "each template needs id and total" }, { status: 400 });
    const nextDate = text(r.nextDate, 10);
    templates.push({
      id,
      name: text(r.name, 200),
      txnType: text(r.txnType, 40),
      active: r.active !== false,
      customerName: text(r.customerName, 200),
      total,
      email: text(r.email, 200),
      nextDate: /^\d{4}-\d{2}-\d{2}$/.test(nextDate) ? nextDate : "",
    });
  }
  try {
    const brand = await resolveBrand(typeof body.brand === "string" ? body.brand.trim() : "");
    const out = await runRecurringCheck({ brandId: brand.id, month, templates });
    return NextResponse.json({ month, ...out });
  } catch (error) {
    if (error instanceof PipeBrandError) return NextResponse.json({ error: error.message }, { status: 404 });
    throw error;
  }
}
