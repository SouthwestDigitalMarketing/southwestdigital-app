/** Step-by-step repair plans (Tom, 2026-12-14): the transmission swap, broken into stages. Pure; no database.
 * Written for someone who has never seen a transmission. Facts: All Thing entities/isuzu-rodeo.md. */

export type StageKey = "questions" | "inspect" | "prep" | "remove" | "install" | "test" | "disposal";

export type Stage = { key: StageKey; label: string; title: string; intro: string };

export type TaskSeed = {
  stage: StageKey;
  slug: string;
  group?: string;
  title: string;
  body?: string;
  /** Questions only: what the yard already told us. */
  answer?: string;
};

export type PlanSeed = { stages: Stage[]; tasks: TaskSeed[] };

const CALL = "Huntsville call, Dec 14 (Quo call #671)";

const TRANS_STAGES: Stage[] = [
  { key: "questions", label: "1 · Questions", title: "Questions for the yard", intro: "Ask these before you drive out. Type each answer in as you get it, and it moves to the Answered list." },
  { key: "inspect", label: "2 · Inspect", title: "Check it at the yard", intro: "You won't take anything apart, and you don't need to. Everything here is looking, touching and smelling. If it fails a check, don't buy it." },
  { key: "prep", label: "3 · Prep", title: "Get ready at home", intro: "Get every tool and supply before you start. Running to the store with the truck up on stands wastes a whole day." },
  { key: "remove", label: "4 · Take out", title: "Take the old one out", intro: "Go slow, and take a photo before you undo anything. Put the bolts from each step in their own labeled bag." },
  { key: "install", label: "5 · Put in", title: "Put the new one in", intro: "Mostly the same steps backwards. The one thing that ruins this job is the torque converter (step 1). Read it twice." },
  { key: "test", label: "6 · Fluid and test", title: "Fill it and test it", intro: "This model has no dipstick, so filling is a little different. Do it on flat ground." },
  { key: "disposal", label: "7 · Old one", title: "Get rid of the old one", intro: "The old transmission still has some value. Don't just leave it in the yard." },
];

const TRANS_TASKS: TaskSeed[] = [
  // 1. Questions. Seeded answers come from Tom's call; the rest are still to ask.
  { stage: "questions", slug: "q-available", title: "Is stock K33100 still there?", answer: `Yes. (${CALL})` },
  { stage: "questions", slug: "q-price", title: "How much?", answer: `$700. (${CALL})` },
  { stage: "questions", slug: "q-2wd", title: "Was the donor truck 2WD or 4WD?", body: "We need 2WD. A 4WD one has a different back end and won't fit.", answer: `2WD, automatic. (${CALL})` },
  { stage: "questions", slug: "q-miles", title: "How many miles on the donor?", answer: `About 137,000. (${CALL})` },
  { stage: "questions", slug: "q-why", title: "Why was it junked?", answer: `It was wrecked. (${CALL})` },
  { stage: "questions", slug: "q-converter", title: "Does it come with the torque converter?", body: "The torque converter is the round, donut-shaped part on the front. You want it included.", answer: `Yes. (${CALL})` },
  { stage: "questions", slug: "q-pulled", title: "Is it already out of the truck?", answer: `Yes, already pulled. (${CALL})` },
  { stage: "questions", slug: "q-warranty", title: "Is there a warranty?", answer: `30 days. (${CALL})` },
  { stage: "questions", slug: "q-hours", title: "Pickup hours?", answer: `Mon-Fri 8 to 5:30, Sat 9 to 3 (as heard on the recording). (${CALL})` },
  { stage: "questions", slug: "q-in-writing", title: "Will they text the warranty and the donor VIN?", answer: `They said they'd text it. Check that it actually came. (${CALL})` },
  { stage: "questions", slug: "q-hit", title: "Where did the wreck hit the truck: front, side or back?", body: "A hard hit from the front can crack the transmission's case. A side or back hit is usually safer for the transmission." },
  { stage: "questions", slug: "q-running", title: "Was the truck running and driving when it came in?", body: "If it drove in, the transmission was probably shifting fine. If they don't know, that's a small risk, not a deal breaker." },
  { stage: "questions", slug: "q-core", title: "Is there a core charge?", body: "A core charge is extra money you pay now and get back when you bring them your old transmission. Ask how much, and how long you have to return it." },
  { stage: "questions", slug: "q-warranty-terms", title: "Is the 30 days a refund or a swap for another one?", body: "Also ask what voids it. Most yard warranties never pay for your labor, only the part." },
  { stage: "questions", slug: "q-total", title: "What's the total with tax?", body: "So $700 doesn't turn into a surprise at the counter." },
  { stage: "questions", slug: "q-load", title: "Can they load it into the truck for me?", body: "It weighs well over 100 pounds. Most yards have a forklift." },
  { stage: "questions", slug: "q-old-one", title: "Will they take my old transmission?", body: "For the core charge, or for scrap money. Saves a trip later (stage 7)." },

  // 2. Inspect at the yard.
  { stage: "inspect", slug: "i-bring", title: "Bring these", body: "A flashlight, a roll of paper towels, gloves, your phone for photos, and straps to tie it down in the truck bed. A piece of cardboard to set it on is nice too." },
  { stage: "inspect", slug: "i-match", title: "Make sure it's the right kind", body: "Look at the back end, the end that points to the rear of the truck. A 2WD one has a long round tail with a hole in the end, where the driveshaft slides in. A 4WD one ends short, with a big flat face full of bolt holes. You want the long tail.\n\nThere is often a metal tag or a sticker on the side. Take a photo of it so we can match the numbers." },
  { stage: "inspect", slug: "i-cracks", title: "Look for cracks in the bell housing", body: "The front of the transmission is shaped like a big bell. That's where it bolts to the engine, and it's the part a wreck can crack.\n\nShine your flashlight all the way around it, especially around the bolt holes on the edge (the \"ears\"). A crack looks like a thin dark line, sometimes wet with fluid. Any crack: don't buy it." },
  { stage: "inspect", slug: "i-damage", title: "Look for wreck damage", body: "Check the pan (the flat metal tray on the bottom) for big dents, and the mounting points for anything bent or broken off. Small scrapes are fine. A smashed pan or a broken-off mount is not." },
  { stage: "inspect", slug: "i-converter", title: "Spin the torque converter", body: "The torque converter is the round donut sitting inside the bell. Make sure it's there. Turn it by hand: it should turn smoothly, with no grinding or scraping sound." },
  { stage: "inspect", slug: "i-fluid", title: "Look at the fluid", body: "You don't open anything. A transmission still has fluid inside it after it's pulled, and some always drips out.\n\nWipe a paper towel where the torque converter sits, and around the two small pipe holes on the side (that's where the cooler lines went). If they'll tip it a little, more comes out.\n\nGood: red or light brown, smells like oil. Bad: black, smells burnt like toast, milky pink (water got in), or has shiny glitter in it (metal from worn parts). If it's bad, don't buy it." },
  { stage: "inspect", slug: "i-shaft", title: "Turn the back shaft", body: "At the back, inside the tail, there's a shaft with ridges (splines). Turn it with your fingers. It should turn without grinding. If the shift lever on the side is in Park, the shaft should lock and not turn." },
  { stage: "inspect", slug: "i-plug", title: "Check the electrical plug", body: "Find the plug where wires go into the transmission. The plug shouldn't be cracked or crushed, and the metal pins inside shouldn't be bent or green with corrosion." },
  { stage: "inspect", slug: "i-receipt", title: "Get a receipt that says it all", body: "It should say: stock K33100, the donor VIN, the price, and \"30-day warranty\". This receipt is your proof if it doesn't work. Take a photo of it before you leave." },
  { stage: "inspect", slug: "i-photos", title: "Take photos before you leave", body: "All sides of the transmission, the tag, and the receipt. If you need the warranty later, photos help." },

  // 3. Prep at home.
  { stage: "prep", slug: "p-manual", group: "Before anything", title: "Get the shop manual pages", body: "You need the real numbers: how tight each bolt goes (torque specs) and the fill steps. Free source: your public library card often gets you an online repair manual (ALLDATA or Chilton). Or buy a Haynes manual for the Rodeo." },
  { stage: "prep", slug: "p-space", group: "Before anything", title: "Pick the spot", body: "Flat, solid concrete. Not dirt, not a slope. Room to slide under the truck from the side. Plan for 2 full days if it's your first time." },
  { stage: "prep", slug: "p-jack", group: "Tools", title: "Floor jack and 4 jack stands", body: "The jack lifts the truck. The stands hold it up. Never get under a truck held up only by a jack." },
  { stage: "prep", slug: "p-transjack", group: "Tools", title: "Something to hold the transmission", body: "A transmission jack is best: it holds the transmission so it can't roll off. Some parts stores lend one, or Harbor Freight sells one. A floor jack with a strap around the transmission works if you're careful." },
  { stage: "prep", slug: "p-sockets", group: "Tools", title: "Metric sockets and wrenches", body: "10 mm to 19 mm, with 3/8 and 1/2 inch ratchets. Plus long extensions (2 feet total), a swivel joint, and a breaker bar for stuck bolts. The top bolts on the bell are hard to reach: that's what the long extensions are for." },
  { stage: "prep", slug: "p-line", group: "Tools", title: "Line wrenches", body: "A line wrench looks like a box wrench with a slot cut in it. It's for the cooler line nuts, which round off easily with a normal wrench." },
  { stage: "prep", slug: "p-torque", group: "Tools", title: "Torque wrench", body: "A wrench that clicks when a bolt is tight enough. Needed for the torque converter bolts and the bell bolts. Parts stores lend these free." },
  { stage: "prep", slug: "p-small", group: "Tools", title: "Small stuff", body: "Pry bar, flat screwdriver, headlamp, a creeper or big piece of cardboard to lie on, wheel chocks, safety glasses, gloves." },
  { stage: "prep", slug: "p-fluid", group: "Supplies", title: "Transmission fluid", body: "Dexron III type, or Dexron VI (it replaces Dexron III). Buy about 10 quarts: an empty transmission plus the converter takes around 8 or 9. Check the manual for the exact amount." },
  { stage: "prep", slug: "p-pan", group: "Supplies", title: "Big drain pan and a long funnel", body: "The drain pan catches the old fluid. The funnel needs a long skinny hose, because you fill this one through a hole on the side, not from the top." },
  { stage: "prep", slug: "p-bags", group: "Supplies", title: "Zip bags, tape and a marker", body: "One bag per step for its bolts. Write on each bag what it's from (\"bell top bolts\", \"crossmember\"). Masking tape on each wire plug says where it goes." },
  { stage: "prep", slug: "p-other", group: "Supplies", title: "Penetrating oil, rags, brake cleaner", body: "Spray the bolts with penetrating oil (like PB Blaster) the night before. Old bolts come out much easier." },
  { stage: "prep", slug: "p-lift", group: "Workspace", title: "Lift the truck and set the stands", body: "Chock the front wheels. Jack up the back, set two stands under the frame rails. Then the front, two more stands. The higher it sits safely, the more room you have. Shake the truck hard before you go under it: it shouldn't move." },
  { stage: "prep", slug: "p-layout", group: "Workspace", title: "Lay out the tools", body: "Everything on a piece of cardboard next to where you'll lie, so you can reach it without crawling out." },

  // 4. Take the old one out. General order for a 2WD Rodeo; confirm each step and bolt in the manual.
  { stage: "remove", slug: "r-battery", title: "Disconnect the battery", body: "Take the black (negative) cable off the battery. That way nothing sparks while you unplug wires." },
  { stage: "remove", slug: "r-drain", title: "Drain the fluid", body: "Put the drain pan under the transmission and take out the drain plug (or loosen the pan if there's no plug). Let it drip for a while. It's red and slippery: clean up spills." },
  { stage: "remove", slug: "r-driveshaft", title: "Take out the driveshaft", body: "The driveshaft is the long tube from the transmission to the back axle. Paint a mark across where it bolts to the axle, so it goes back the same way. Unbolt it at the axle, then slide it out of the transmission's tail. Fluid will drip out the tail: keep the pan there." },
  { stage: "remove", slug: "r-shifter", title: "Unhook the shift cable", body: "A cable runs from your shifter to a lever on the side of the transmission. Take a photo, then unclip it from the lever and its bracket." },
  { stage: "remove", slug: "r-wires", title: "Unplug the wires", body: "Unplug every wire going to the transmission, and unclip any wires tied to it. Tape-label each one. Photos help a lot here." },
  { stage: "remove", slug: "r-cooler", title: "Disconnect the cooler lines", body: "Two small metal pipes run from the transmission to the radiator. Undo them with the line wrench. A little fluid comes out. Plug or tape the ends so dirt doesn't get in." },
  { stage: "remove", slug: "r-exhaust", title: "Move the exhaust out of the way", body: "If the exhaust pipe is in the way, unbolt it and let it hang or take it off. Old exhaust bolts often break: spray them early." },
  { stage: "remove", slug: "r-converter-bolts", title: "Unbolt the torque converter from the engine", body: "The converter is bolted to a thin metal plate on the engine (the flexplate) with 3 bolts. You reach them through a small opening at the bottom of the bell or the starter hole. Turn the engine by hand with a wrench on the big bolt at the front of the engine to bring each bolt into view. Don't skip one." },
  { stage: "remove", slug: "r-starter", title: "Remove the starter if it's in the way", body: "The starter bolts onto the bell. If it blocks the bell bolts, unbolt it and tie it up out of the way. Its wires can stay on." },
  { stage: "remove", slug: "r-support", title: "Hold up the transmission and the engine", body: "Put the transmission jack under the transmission and take a little weight. Put a jack stand with a block of wood under the back of the engine (not the thin oil pan), because the engine tips back when the transmission comes out." },
  { stage: "remove", slug: "r-crossmember", title: "Take out the crossmember", body: "The crossmember is the metal bar under the back of the transmission, bolted to the frame. Unbolt the mount from the transmission, then the crossmember from the frame." },
  { stage: "remove", slug: "r-bell-bolts", title: "Take out the bell bolts", body: "These hold the transmission to the engine, all around the bell. The top ones are the hardest: long extensions and the swivel. Keep track of which bolt came from where, since some are different lengths." },
  { stage: "remove", slug: "r-lower", title: "Slide it back and lower it", body: "Pull the transmission straight back off the engine, a little at a time, wiggling it. Keep the converter from falling out the front (it's heavy and full of fluid). Once it's clear of the engine, lower the jack slowly and roll it out." },

  // 5. Put the new one in.
  { stage: "install", slug: "n-converter", title: "Seat the torque converter all the way", body: "This is the big one. The converter has to slide fully onto the transmission. As you push and turn it, you feel it drop in about 3 times (clunk, clunk, clunk). If it's not all the way in, bolting up the transmission breaks the pump inside, and it's ruined.\n\nThe manual gives a distance to measure from the bell's edge to the converter. Check it." },
  { stage: "install", slug: "n-compare", title: "Compare the old and new side by side", body: "Before it goes in, put them next to each other. Same bolt holes, same plugs, same brackets. Move any bracket from the old one that the new one is missing." },
  { stage: "install", slug: "n-flush", title: "Flush the cooler lines", body: "The old transmission failed, so dirt from it may be in the cooler lines and radiator. Blow them out or flush them so it doesn't get into the new one." },
  { stage: "install", slug: "n-raise", title: "Raise it and slide it onto the engine", body: "Line up the transmission with the engine and slide it forward until the bell sits flat against the engine. Never use the bolts to pull it in. If it won't go flat, something is lined up wrong: back up and wiggle." },
  { stage: "install", slug: "n-bell-bolts", title: "Put the bell bolts back in", body: "Each bolt back where it came from. Snug them all, then tighten to the manual's torque." },
  { stage: "install", slug: "n-converter-bolts", title: "Bolt the converter to the flexplate", body: "All 3 bolts in by hand first, then tighten to the manual's torque. Turn the engine by hand afterward: it should turn smoothly." },
  { stage: "install", slug: "n-rest", title: "Put everything else back", body: "In reverse order: crossmember and mount, starter, exhaust, cooler lines, wires, shift cable, driveshaft (match your paint mark). Check every plug clicks in." },
  { stage: "install", slug: "n-battery", title: "Reconnect the battery", body: "Last step, after everything is plugged in." },

  // 6. Fluid and test.
  { stage: "test", slug: "t-fill", title: "Fill it through the side hole", body: "This model has no dipstick. There's a fill plug on the side of the transmission. Take it out and pump or funnel fluid in until it starts to dribble out of the hole. Put the plug back." },
  { stage: "test", slug: "t-start", title: "Start it and run through the gears", body: "Truck still on stands with the back wheels off the ground, or on the ground with the parking brake on and your foot hard on the brake. Start it. Move the shifter slowly through every gear and back, pausing in each one." },
  { stage: "test", slug: "t-level", title: "Check the level with it running", body: "The level is checked with the engine running and the fluid warm. Take the fill plug out again: fluid should just dribble out. If not, add more. Follow the manual's exact steps for this part." },
  { stage: "test", slug: "t-leaks", title: "Look for leaks", body: "Look around the cooler lines, the pan, the tail and between the engine and the bell. Wipe them dry and look again after it runs." },
  { stage: "test", slug: "t-drive", title: "Short test drive", body: "Around the block first. It should shift up smoothly through 4 gears, and reverse should work. No slipping (engine revs up but the truck doesn't speed up), no banging." },
  { stage: "test", slug: "t-recheck", title: "Check again after a few days", body: "Check the fluid level and look for leaks again after about 50 miles. Some bolts settle." },

  // 7. Old one.
  { stage: "disposal", slug: "d-drain", title: "Drain the fluid out of it", body: "Pour the old fluid into empty jugs. AutoZone and O'Reilly take used oil and transmission fluid for free." },
  { stage: "disposal", slug: "d-core", title: "Return it for the core charge, if there is one", body: "If Huntsville charged a core fee, bring the old transmission back within their time limit to get that money back." },
  { stage: "disposal", slug: "d-scrap", title: "Otherwise, sell it for scrap", body: "A scrap metal yard pays by weight for the aluminum. Or ask a salvage yard if they'll take it. Don't put it in the trash." },
];

/** Plans by repair slug. Only the transmission has one so far. */
export const REPAIR_PLANS: Record<string, PlanSeed> = {
  trans: { stages: TRANS_STAGES, tasks: TRANS_TASKS },
};

export function planFor(slug: string): PlanSeed | null {
  return REPAIR_PLANS[slug] ?? null;
}

export function stageFor(plan: PlanSeed, key: string): Stage | null {
  return plan.stages.find((s) => s.key === key) ?? null;
}

type Progress = { stage: string; done: boolean; answer: string };

/** A question counts as finished once it has an answer; every other line once it is ticked. */
export function isFinished(task: Progress) {
  return task.stage === "questions" ? task.answer.trim() !== "" : task.done;
}

export function stageProgress<T extends Progress>(tasks: T[], key: StageKey) {
  const inStage = tasks.filter((t) => t.stage === key);
  return { total: inStage.length, finished: inStage.filter(isFinished).length };
}

/** Questions page: still to ask first, then answered. */
export function splitQuestions<T extends Progress>(tasks: T[]) {
  const qs = tasks.filter((t) => t.stage === "questions");
  return { open: qs.filter((t) => !isFinished(t)), answered: qs.filter(isFinished) };
}

/** Groups in first-seen order, for stages with sub-headings (Prep). */
export function groupTasks<T extends { group: string }>(tasks: T[]) {
  const groups: { name: string; tasks: T[] }[] = [];
  for (const t of tasks) {
    const g = groups.find((x) => x.name === t.group);
    if (g) g.tasks.push(t);
    else groups.push({ name: t.group, tasks: [t] });
  }
  return groups;
}
