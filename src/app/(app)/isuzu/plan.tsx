import Link from "next/link";
import { notFound } from "next/navigation";
import { requireStaffBrand } from "@/lib/brands/staff";
import { loadPlan, type TaskView } from "@/lib/vehicle/data";
import { groupTasks, isFinished, splitQuestions, stageFor, stageProgress, type PlanSeed, type StageKey } from "@/lib/vehicle/plan";
import { withBrandDataTransaction } from "@/lib/tenancy/context";
import { TaskAnswerForm, TaskDoneButton } from "./forms";
import { VehicleHeader } from "./shared";

function stageHref(item: string, stage: string) {
  return `/isuzu/repairs/${item}/${stage}`;
}

/** On a repair's details page: the stages, each with how much is finished. */
export async function PlanOverview({ slug }: { slug: string }) {
  const { dataContext } = await requireStaffBrand();
  const { plan, tasks } = await withBrandDataTransaction(dataContext, (tx) => loadPlan(tx, dataContext.brandId, slug));
  if (!plan) return null;
  return (
    <section className="mt-6 max-w-2xl">
      <h2 className="text-lg font-semibold text-slate-900">Replacement plan</h2>
      <p className="mt-1 text-sm text-slate-600">Seven stages, in order. Tap one to open it.</p>
      <ol className="mt-3 divide-y divide-slate-200 rounded-md border border-slate-200">
        {plan.stages.map((stage) => {
          const { total, finished } = stageProgress(tasks, stage.key);
          return (
            <li key={stage.key}>
              <Link href={stageHref(slug, stage.key)} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50">
                <span><span className="font-medium text-slate-900">{stage.label}</span> <span className="text-slate-600">· {stage.title}</span></span>
                <span className={`whitespace-nowrap text-xs ${finished === total ? "text-emerald-700" : "text-slate-500"}`}>{finished} of {total}</span>
              </Link>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function StageNav({ plan, item, current }: { plan: PlanSeed; item: string; current: StageKey }) {
  return (
    <nav aria-label="Stages" className="mt-4 flex gap-1 overflow-x-auto border-b border-slate-200">
      {plan.stages.map((s) => (
        <Link
          key={s.key}
          href={stageHref(item, s.key)}
          aria-current={s.key === current ? "page" : undefined}
          className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm ${s.key === current ? "border-slate-900 font-medium text-slate-900" : "border-transparent text-slate-600 hover:text-slate-900"}`}
        >
          {s.label}
        </Link>
      ))}
    </nav>
  );
}

function Body({ text }: { text: string }) {
  if (!text) return null;
  return <div className="space-y-2 text-sm leading-6 text-slate-700">{text.split("\n\n").map((p, i) => <p key={i}>{p}</p>)}</div>;
}

/** One fold-open line. */
function TaskRow({ item, task }: { item: string; task: TaskView }) {
  const question = task.stage === "questions";
  const finished = isFinished(task);
  return (
    <details className="group rounded-md border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-start gap-3 px-4 py-3 hover:bg-slate-50">
        <span aria-hidden className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-xs ${finished ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 text-transparent"}`}>✓</span>
        <span className="flex-1">
          <span className="font-medium text-slate-900">{task.title}</span>
          {question && task.answer ? <span className="mt-0.5 block text-sm text-slate-600">{task.answer}</span> : null}
        </span>
        <span aria-hidden className="text-slate-400 transition group-open:rotate-90">›</span>
      </summary>
      <div className="space-y-3 border-t border-slate-100 px-4 py-3">
        <Body text={task.body} />
        {!question ? <TaskDoneButton item={item} task={task.slug} done={task.done} /> : null}
        <TaskAnswerForm item={item} task={task.slug} answer={task.answer} question={question} />
      </div>
    </details>
  );
}

function TaskList({ item, tasks, heading, empty }: { item: string; tasks: TaskView[]; heading?: string; empty?: string }) {
  return (
    <section className="mt-6">
      {heading ? <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">{heading} <span className="font-normal normal-case">({tasks.length})</span></h2> : null}
      {tasks.length ? <div className="space-y-2">{tasks.map((t) => <TaskRow key={t.id} item={item} task={t} />)}</div> : <p className="text-sm text-slate-500">{empty}</p>}
    </section>
  );
}

/** One stage of a repair's plan. */
export async function PlanStage({ slug, stage: stageKey }: { slug: string; stage: string }) {
  const { dataContext } = await requireStaffBrand();
  const { vehicle, item, plan, tasks } = await withBrandDataTransaction(dataContext, (tx) => loadPlan(tx, dataContext.brandId, slug));
  const stage = plan ? stageFor(plan, stageKey) : null;
  if (!item || !plan || !stage) notFound();
  const inStage = tasks.filter((t) => t.stage === stage.key);
  const questions = stage.key === "questions" ? splitQuestions(tasks) : null;
  return (
    <div className="p-4 sm:p-8">
      <Link href={`/isuzu/repairs/${slug}`} className="text-sm text-slate-600 underline-offset-2 hover:underline">← {item.title}</Link>
      <h1 className="mt-2 text-2xl font-semibold text-slate-900">{item.title}: {stage.title}</h1>
      <VehicleHeader description={vehicle.description} mileage={vehicle.mileage} mileageAt={vehicle.mileageAt} />
      <StageNav plan={plan} item={slug} current={stage.key} />
      <div className="max-w-2xl">
        <p className="mt-4 text-sm text-slate-600">{stage.intro}</p>
        {questions ? (
          <>
            <TaskList item={slug} tasks={questions.open} heading="Still to ask" empty="Nothing left to ask." />
            <TaskList item={slug} tasks={questions.answered} heading="Answered" empty="No answers yet." />
          </>
        ) : (
          groupTasks(inStage).map((g) => <TaskList key={g.name || "all"} item={slug} tasks={g.tasks} heading={g.name || undefined} />)
        )}
      </div>
    </div>
  );
}
