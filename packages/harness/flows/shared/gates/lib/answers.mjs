export function jsonAnswer(output) {
  const lines = String(output).split(/\r?\n/);
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index].trim();
    if (!line.startsWith('{') && !line.startsWith('[')) continue;
    try {
      return {found: true, value: JSON.parse(line)};
    } catch {
      // Not the answer: an earlier line may be.
    }
  }
  return {found: false};
}

export function shown(text, max) {
  return String(text).replace(/\s+/g, ' ').trim().slice(0, max);
}
