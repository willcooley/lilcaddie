const NAME = /^[a-z][a-z0-9-]*$/;
const DEFAULT_MIN_CHARS = 80;

export default (context, gate) => {
  const {prefix, notes} = gate?.options ?? {};
  const minChars = gate?.options?.minChars ?? DEFAULT_MIN_CHARS;
  if (
    typeof prefix !== 'string' ||
    !NAME.test(prefix) ||
    !Array.isArray(notes) ||
    notes.length === 0 ||
    notes.some(note => typeof note !== 'string' || !NAME.test(note)) ||
    !Number.isInteger(minChars) ||
    minChars < 1
  ) {
    return {
      pass: false,
      evaluated: false,
      message:
        'This gate needs a "prefix" such as "app-" and a list of "notes" such as ["purpose"]. A person must fix it in the loop file. Stop and tell the user.',
    };
  }
  const recorded = new Map(
    context.memories(prefix).map(memory => [memory.key, memory])
  );
  const problems = [];
  for (const note of notes) {
    const key = `${prefix}${note}`;
    const memory = recorded.get(key);
    if (memory === undefined) {
      problems.push(
        `${key} is not written. Write it with memory_write, with key "${key}".`
      );
    } else if (!memory.thisRun) {
      problems.push(
        `${key} is on record from ${memory.createdAt.slice(0, 10)}, but was not written in this run. Check it against the code as it is now, then write it again with memory_write, key "${key}" and replaces set to its id (memory_recall shows it): that replaces it.`
      );
    } else if (memory.content.trim().length < minChars) {
      problems.push(
        `${key} is ${memory.content.trim().length} characters. Say enough for someone who has never seen this code to act on it: at least ${minChars}.`
      );
    }
  }
  return problems.length === 0
    ? {
        pass: true,
        message: `All ${notes.length} notes were written in this run: ${notes.join(', ')}.`,
      }
    : {
        pass: false,
        message: problems.join(' '),
        evidence: {missing: problems.length},
      };
};
