import {
  idsIn,
  readDoc,
  withoutCode,
  notApplicableOutcome,
} from './lib/work.mjs';

export default (context, gate) => {
  const skip = notApplicableOutcome(context, gate);
  if (skip !== null) return skip;
  const {from, ids, in: targets} = gate.options;
  const source = readDoc(context, gate, String(from));
  if (!source.ok) {
    return gate.options.optionalSource === true && source.missing === true
      ? {
          pass: true,
          message: `${from}.md is not written yet, so there is nothing to trace.`,
        }
      : {pass: false, message: source.message};
  }
  const wanted = idsIn(withoutCode(source.text), String(ids));
  if (wanted.length === 0) {
    if (gate.options.allowNone === true) {
      return {
        pass: true,
        message: `${source.rel} has no ${ids} items, so there is nothing to trace.`,
      };
    }
    return {
      pass: false,
      message: `${source.rel} has no ${ids}-<n> items to trace. Number them there first.`,
    };
  }
  const gaps = [];
  for (const target of targets ?? []) {
    const doc = readDoc(context, gate, String(target));
    if (!doc.ok) return {pass: false, message: doc.message};
    const present = new Set(idsIn(doc.text, String(ids)));
    const missing = wanted.filter(id => !present.has(id));
    if (missing.length > 0) gaps.push({doc: doc.rel, missing});
  }
  if (gaps.length === 0) {
    return {
      pass: true,
      message: `All ${wanted.length} ${ids} item(s) from ${source.rel} are covered.`,
    };
  }
  return {
    pass: false,
    message: gaps
      .map(
        gap =>
          `${gap.doc} does not mention ${gap.missing.join(', ')} from ${source.rel}. Cover each one, or change ${source.rel} if it no longer applies.`
      )
      .join(' '),
    evidence: {gaps},
  };
};
