import {
  hasWord,
  idsIn,
  readDoc,
  sectionBody,
  withoutCode,
  notApplicable,
} from './lib/work.mjs';

export default (context, gate) => {
  const skip = notApplicable(context, gate);
  if (skip !== null) return {pass: true, message: skip};
  const options = gate.options;
  const doc = readDoc(context, gate, String(options.doc));
  if (!doc.ok) return {pass: false, message: doc.message};
  const problems = [];

  for (const section of options.sections ?? []) {
    const body = sectionBody(doc.text, section);
    if (body === null) problems.push(`add a "## ${section}" section`);
    else if (body === '') {
      problems.push(
        `"${section}" is empty: write it, or write "None" and say why`
      );
    }
  }
  if (typeof options.ids === 'string') {
    const found = idsIn(withoutCode(doc.text), options.ids);
    const wanted = Number(options.minIds ?? 1);
    if (found.length === 0) {
      problems.push(
        `number the items ${options.ids}-1, ${options.ids}-2, ... so later phases can refer to them`
      );
    } else if (found.length < wanted) {
      problems.push(
        `it has ${found.length} ${options.ids} item(s) and needs at least ${wanted}`
      );
    }
  }
  if (options.diagrams !== undefined) {
    const drawn = [
      ...doc.text.matchAll(
        /^ {0,3}```mermaid[ \t]*\r?\n([\s\S]*?)^ {0,3}```/gm
      ),
    ].filter(match => match[1].trim() !== '');
    if (drawn.length < Number(options.diagrams)) {
      problems.push(
        `it has ${drawn.length} diagram(s) and needs at least ${options.diagrams}: draw each as a fenced block that opens with \`\`\`mermaid`
      );
    }
  }
  if (options.links !== undefined) {
    const links = new Set(doc.text.match(/https?:\/\/[^\s)>\]]+/g) ?? []);
    if (links.size < Number(options.links)) {
      problems.push(
        `it cites ${links.size} source URL(s) and needs at least ${options.links}: give the page each claim comes from`
      );
    }
  }
  const absent = (options.mentions ?? []).filter(
    word => !hasWord(doc.text, String(word))
  );
  if (absent.length > 0) {
    problems.push(
      `address ${absent.join(', ')}: each must be named, with what you found or why it does not apply`
    );
  }
  for (const marker of options.forbid ?? []) {
    if (doc.text.includes(marker)) {
      problems.push(
        `resolve every "${marker}": ask the user, then write the answer in`
      );
    }
  }
  return problems.length === 0
    ? {pass: true, message: `${doc.rel} is complete.`}
    : {
        pass: false,
        message: `${doc.rel} is not finished: ${problems.join('; ')}.`,
        evidence: {problems},
      };
};
