import {
  BASELINE,
  CANDIDATE,
  RESULTS_FILE,
  forgetHeldOut,
  measureAll,
  measureSettings,
  settingsProblem,
  numberOption,
  reaches,
  readBaseline,
  readCandidateFolder,
  readPlan,
  readRecord,
  replayCommands,
  shown,
  summary,
  writeRecord,
} from './lib/tune.mjs';

const DEFAULT_MARGIN = 0.05;
const DEFAULT_TOKEN_RISE = 0.1;
const MAX_LISTED = 6;
const MAX_FAILURE_CHARS = 400;

const unjudged = (message, evidence) => ({
  pass: false,
  evaluated: false,
  message,
  ...(evidence === undefined ? {} : {evidence}),
});

function lastFailures(replays, id) {
  const said = new Map();
  for (const replay of replays.filter(each => each.id === id)) {
    for (const gate of replay.gates) {
      if (typeof gate?.lastFailure !== 'string' || gate.failures === 0)
        continue;
      said.set(
        `${gate.phase} / ${gate.gate}`,
        gate.lastFailure.slice(0, MAX_FAILURE_CHARS)
      );
    }
  }
  return [...said].map(([gate, message]) => `    ${gate}: ${message}`);
}

export default async (context, gate) => {
  const commands = replayCommands(gate);
  if (!commands.ok) return unjudged(commands.message);
  const plan = readPlan(context, gate);
  if (!plan.ok) return unjudged(plan.message);
  const recorded = readBaseline(plan);
  if (!recorded.ok) return unjudged(recorded.message);
  const {baseline} = recorded;
  const settings = {
    ...measureSettings(gate),
    times: baseline.times,
    rounds: baseline.rounds,
  };
  const tooLong = settingsProblem(settings);
  if (tooLong !== null) return unjudged(tooLong);

  const folder = readCandidateFolder(context, plan);
  if (folder.changed.length === 0) {
    return {
      pass: false,
      message: `There is no candidate yet: nothing under ${folder.rel}/ differs from .lilcaddie/. Copy the one file you will reword (a skill's SKILL.md, or a loop file) from .lilcaddie/<path> to ${folder.rel}/<path>, make one change in the copy, and call loop_advance again. Nothing was run.`,
    };
  }
  const earlier = readRecord(plan.folder, RESULTS_FILE);
  const lostSoFar =
    earlier !== null && typeof earlier.round === 'number' ? earlier.round : 0;
  if (earlier?.pass === false && earlier.candidateSha256 === folder.sha256) {
    return {
      pass: false,
      message: `This is the candidate that was measured and did not win: ${folder.rel}/ has not changed since. Doing the same work again would only measure chance. Change the candidate, then call loop_advance again. Nothing was run.`,
      evidence: {round: lostSoFar},
    };
  }

  const measured = await measureAll(context, plan, {
    role: CANDIDATE,
    candidate: folder.dir,
    commands,
    settings,
    definitions: baseline.definitions,
  });
  forgetHeldOut(plan, CANDIDATE);
  if (measured.outcome !== null) return measured.outcome;
  if (measured.notFound !== null) {
    return unjudged(
      `A command of this gate does not run here. ${measured.notFound}\nA person must correct it in the loop file under .lilcaddie/loops/. Stop and tell the user.`
    );
  }
  if (measured.unmeasured !== null) {
    return unjudged(
      `The candidate was not measured: the agent command failed. ${measured.unmeasured}\nA usage limit, a login that has run out or a command that does not start looks like this. It is not the candidate. Stop and tell the user.`
    );
  }
  if (measured.problem !== null) {
    return {
      pass: false,
      message: `The candidate was not measured. ${measured.problem}\nIf lilcaddie refused the candidate, it says above what a candidate may hold: correct ${folder.rel}/ and call loop_advance again. If it is anything else, stop and tell the user.`,
    };
  }
  if (measured.otherDefinitions) {
    return unjudged(
      `What .lilcaddie/ defines changed after the baseline was measured, so the two scores are for different text. A candidate lives under ${folder.rel}/ and nowhere else. Stop and tell the user.`
    );
  }

  const margin = numberOption(gate, 'margin', DEFAULT_MARGIN);
  const tokenRise = numberOption(gate, 'tokenRise', DEFAULT_TOKEN_RISE);
  const scores = summary(plan, measured.replays);
  const heldNeeded = baseline.held + margin;
  const winsHeld = reaches(scores.held, heldNeeded);
  const holdsAll = reaches(scores.all, baseline.all);
  const tokensCompared =
    scores.tokens !== null && typeof baseline.tokens === 'number';
  const tokenLimit = tokensCompared ? baseline.tokens * (1 + tokenRise) : null;
  const withinTokens = tokenLimit === null || scores.tokens <= tokenLimit;
  const baselineHasTokens = typeof baseline.tokens === 'number';
  if (baselineHasTokens !== (scores.tokens !== null)) {
    return unjudged(
      `Token readings were recorded for ${baselineHasTokens ? 'the baseline and not for the candidate' : 'the candidate and not for the baseline'}, so what the candidate costs cannot be set beside what the text as it stands costs. Something changed in how tokens are recorded between the two measurements. Stop and tell the user.`
    );
  }
  if (!tokensCompared && gate.options.requireTokens === true) {
    return unjudged(
      'No token reading was recorded for the baseline or for the candidate, and this gate is set to require one (options.requireTokens). The hooks record tokens, for Claude Code only. Stop and tell the user.'
    );
  }
  const pass = winsHeld && holdsAll && withinTokens;
  const open = plan.cases.filter(each => !each.holdout);
  const openScores = Object.fromEntries(
    open.map(each => [each.id, scores.scores[each.id]])
  );
  writeRecord(plan.folder, [RESULTS_FILE], {
    pass,
    round: lostSoFar + (pass ? 0 : 1),
    planSha256: plan.sha256,
    candidateSha256: folder.sha256,
    candidateDigest: measured.candidate.digest,
    changes: measured.candidate.changes,
    definitions: measured.definitions,
    agent: commands.agent,
    margin,
    tokenRise,
    candidate: {all: scores.all, held: scores.held, tokens: scores.tokens},
    baseline: {
      all: baseline.all,
      held: baseline.held,
      tokens: baseline.tokens ?? null,
    },
    scores: openScores,
  });
  const evidence = {
    candidate: scores.all,
    baseline: baseline.all,
    candidateHeldOut: scores.held,
    baselineHeldOut: baseline.held,
    neededHeldOut: heldNeeded,
    heldOut: scores.heldCount,
    cases: scores.count,
    candidateTokens: scores.tokens,
    baselineTokens: baseline.tokens ?? null,
    changes: measured.candidate.changes,
    candidateDigest: measured.candidate.digest,
    scores: openScores,
  };
  const changed = measured.candidate.changes
    .map(
      change =>
        `.lilcaddie/${change.path} (+${change.added} −${change.removed} lines)`
    )
    .join(', ');
  const heldOut = `Over the ${scores.heldCount} held-out case(s) it scores ${shown(scores.held)} against ${shown(baseline.held)}, needing ${shown(heldNeeded)}`;
  const overall = `over all ${scores.count} it scores ${shown(scores.all)} against ${shown(baseline.all)}`;
  const cost = tokensCompared
    ? `A replay used ${Math.round(scores.tokens)} tokens on average against ${Math.round(baseline.tokens)}, where at most ${Math.round(tokenLimit)} are allowed${scores.tokenReadings === scores.replays ? '' : ` (${scores.replays - scores.tokenReadings} of the candidate's ${scores.replays} replays had no reading and are left out)`}.`
    : 'Tokens were not compared: no reading was recorded for both.';
  if (pass) {
    return {
      pass: true,
      message: `The candidate wins: ${changed}. ${heldOut}; ${overall}. ${cost} Each case was done ${settings.times} time(s) under each text.`,
      evidence,
    };
  }

  const behind = open
    .map(each => ({
      id: each.id,
      goal: each.goal,
      now: scores.scores[each.id],
      before: Number(baseline.scores[each.id] ?? 0),
    }))
    .sort((a, b) => a.now - a.before - (b.now - b.before));
  const lines = behind
    .slice(0, MAX_LISTED)
    .flatMap(each => [
      `- ${each.id}${each.goal === null ? '' : ` ("${each.goal}")`}: ${shown(each.now)} with the candidate, ${shown(each.before)} without.`,
      ...lastFailures(measured.replays, each.id),
    ]);
  const why = [
    winsHeld
      ? null
      : `${heldOut.charAt(0).toLowerCase()}${heldOut.slice(1)}. What their checks said is withheld: a change that helps only the cases you can read was written to those cases and not to the work`,
    holdsAll ? null : `${overall}, which is worse`,
    withinTokens ? null : `it costs too much. ${cost}`,
  ]
    .filter(part => part !== null)
    .join('; and ');
  return {
    pass: false,
    message: `The candidate (${changed}) does not win: ${why}.\nThe cases that are not held out, worst first, with what a failing check last said under the candidate:\n${lines.join('\n')}\nEach replay is in ${plan.folder.rel}/runs/${CANDIDATE}/, and the baseline's in ${plan.folder.rel}/runs/${BASELINE}/. Copy the file again from .lilcaddie/ so that the candidate starts from the text as it stands, make one different change, and call loop_advance again.`,
    evidence,
  };
};
