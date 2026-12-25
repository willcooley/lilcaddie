import {
  BASELINE,
  BASELINE_FILE,
  forgetHeldOut,
  measureAll,
  measureSettings,
  settingsProblem,
  numberOption,
  reaches,
  readPlan,
  replayCommands,
  shown,
  summary,
  writeRecord,
} from './lib/tune.mjs';

const DEFAULT_MAX_BASELINE = 0.95;

const unjudged = (message, evidence) => ({
  pass: false,
  evaluated: false,
  message,
  ...(evidence === undefined ? {} : {evidence}),
});

export default async (context, gate) => {
  const commands = replayCommands(gate);
  if (!commands.ok) return unjudged(commands.message);
  const plan = readPlan(context, gate);
  if (!plan.ok) return {pass: false, message: plan.message};
  const settings = measureSettings(gate);
  const tooLong = settingsProblem(settings);
  if (tooLong !== null) return unjudged(tooLong);

  const measured = await measureAll(context, plan, {
    role: BASELINE,
    candidate: null,
    commands,
    settings,
  });
  forgetHeldOut(plan, BASELINE);
  const runs = `${plan.folder.rel}/runs/${BASELINE}`;
  if (measured.outcome !== null) return measured.outcome;
  if (measured.notFound !== null) {
    return unjudged(
      `A command of this gate does not run here. ${measured.notFound}\nA person must correct it in the loop file under .lilcaddie/loops/. Stop and tell the user.`
    );
  }
  if (measured.unmeasured !== null) {
    return unjudged(
      `The agent command failed, so there is no score to beat. ${measured.unmeasured}\nA usage limit, a login that has run out or a command that does not start looks like this. It is not the text. Stop and tell the user.`
    );
  }
  if (measured.problem !== null) {
    return unjudged(
      `The cases could not all be done again, so there is no score to beat. ${measured.problem}\nThis is the measuring failing, not the text. Stop and tell the user.`
    );
  }

  const scores = summary(plan, measured.replays);
  const perCase = plan.cases
    .map(each => `${each.id} ${shown(scores.scores[each.id])}`)
    .join(', ');
  const evidence = {
    baseline: scores.all,
    heldOut: scores.held,
    cases: scores.count,
    replays: scores.replays,
    completed: scores.completed,
    tokens: scores.tokens,
    agent: commands.agent,
  };
  if (scores.completed === 0) {
    return unjudged(
      `None of the ${scores.replays} replay(s) completed, with the text as it stands. Either the agent command does not do a run's work here, or these cases cannot be done from the commits they began at. What each replay's checks last said is in ${runs}/. Stop and tell the user what you see there; the cases were approved and cannot be changed in this run.`,
      evidence
    );
  }
  const maxBaseline = numberOption(gate, 'maxBaseline', DEFAULT_MAX_BASELINE);
  if (reaches(scores.held, maxBaseline)) {
    return unjudged(
      `With the text as it stands, the agent scores ${shown(scores.held)} over the ${scores.heldCount} held-out case(s): it already completes them at the first try nearly every time, so no change could be shown to do better. There is nothing here to tune. Stop and tell the user; harder cases would be needed.`,
      evidence
    );
  }

  writeRecord(plan.folder, ['proof', BASELINE_FILE], {
    planSha256: plan.sha256,
    definitions: measured.definitions,
    agent: commands.agent,
    times: settings.times,
    rounds: settings.rounds,
    all: scores.all,
    held: scores.held,
    tokens: scores.tokens,
    tokenReadings: scores.tokenReadings,
    scores: scores.scores,
    spread: scores.spread,
  });
  return {
    pass: true,
    message: `With the text as it stands, the agent scores ${shown(scores.all)} over ${scores.count} case(s), each done ${settings.times} time(s), and ${shown(scores.held)} over the ${scores.heldCount} held out: ${perCase}. ${scores.tokens === null ? 'No token reading was recorded, so cost will not be compared.' : `A replay used ${Math.round(scores.tokens)} tokens on average${scores.tokenReadings === scores.replays ? '' : `, over the ${scores.tokenReadings} of ${scores.replays} with a reading`}.`} That is the score to beat. Recorded in ${plan.folder.rel}/proof/${BASELINE_FILE}; what each replay's checks said, for the cases not held out, is in ${runs}/.`,
    evidence,
  };
};
