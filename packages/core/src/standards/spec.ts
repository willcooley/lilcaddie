/** What a specification's `## Capabilities` section says: the capabilities it tags, and the patterns. */
export interface Tags {
  readonly capabilities: readonly string[];
  readonly patterns: readonly string[];
}

export type ReadTags =
  | {readonly ok: true; readonly tags: Tags}
  | {readonly ok: false; readonly problem: string};

/** The most tags a section may hold. */
const MAX_TAGS = 100;
const HEADING = /^(#{1,6})\s+capabilities\s*#*\s*$/i;
const ANY_HEADING = /^(#{1,6})\s/;
const BULLET = /^\s*[-*+]\s+(.*)$/;
const TAG = /^`?(pattern\s*:\s*)?([a-z][a-z0-9-]*)`?(?=\s|$|[,.;:—–-])/;
/** What follows a tag when the bullet lists another: a comma or semicolon, then a word ending there or at a separator. */
const ANOTHER_TAG =
  /^\s*[,;]\s*`?(pattern\s*:\s*)?[a-z][a-z0-9-]*`?\s*([,;]|$)/;

/**
 * Reads the tags under the specification's `## Capabilities` heading: one bullet each, the tag first, any words after
 * it ignored. `- pattern: <id>` tags a pattern; `- none` says there is nothing to tag. The trigger is the tag, never
 * a guess at what the text means.
 */
export function readTags(markdown: string): ReadTags {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex(line => HEADING.test(line.trim()));
  if (start === -1) {
    return {
      ok: false,
      problem:
        'The specification has no "## Capabilities" section. Add one that lists what the feature does, one tag to a bullet (for example "- handles-passwords"), or "- none".',
    };
  }
  const depth = HEADING.exec(lines[start]?.trim() ?? '')?.[1]?.length ?? 2;
  const capabilities: string[] = [];
  const patterns: string[] = [];
  let none = false;
  const unread: string[] = [];
  const crowded: string[] = [];
  let inFence = false;
  for (const line of lines.slice(start + 1)) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    if (inFence) continue;
    const heading = ANY_HEADING.exec(line);
    if (heading !== null && (heading[1]?.length ?? 0) <= depth) break;
    const bullet = BULLET.exec(line);
    if (bullet === null) continue;
    const content = (bullet[1] ?? '').trim();
    const tag = TAG.exec(content);
    if (tag?.[2] === undefined) {
      unread.push(content);
      continue;
    }
    if (ANOTHER_TAG.test(content.slice(tag[0].length))) {
      crowded.push(content);
      continue;
    }
    if (tag[1] === undefined && tag[2] === 'none') {
      none = true;
      continue;
    }
    (tag[1] === undefined ? capabilities : patterns).push(tag[2]);
  }
  if (unread.length > 0) {
    return {
      ok: false,
      problem: `These bullets under "Capabilities" do not start with a tag: ${unread
        .slice(0, 5)
        .map(one => `"${one.slice(0, 60)}"`)
        .join(
          ', '
        )}. Start each with the tag itself, such as "- handles-passwords" or "- pattern: api-gateway".`,
    };
  }
  if (crowded.length > 0) {
    return {
      ok: false,
      problem: `These bullets under "Capabilities" list more than one tag: ${crowded
        .slice(0, 5)
        .map(one => `"${one.slice(0, 60)}"`)
        .join(
          ', '
        )}. Only the first tag of a bullet is read, so give each tag a bullet of its own.`,
    };
  }
  if (capabilities.length + patterns.length > MAX_TAGS) {
    return {
      ok: false,
      problem: `The "Capabilities" section holds more than ${MAX_TAGS} tags.`,
    };
  }
  if (!none && capabilities.length === 0 && patterns.length === 0) {
    return {
      ok: false,
      problem:
        'The "Capabilities" section lists nothing. List each capability as a bullet, or write "- none" when the feature has none.',
    };
  }
  if (none && capabilities.length + patterns.length > 0) {
    return {
      ok: false,
      problem:
        'The "Capabilities" section says "none" and also lists tags. Keep one.',
    };
  }
  return {
    ok: true,
    tags: {
      capabilities: [...new Set(capabilities)].sort(),
      patterns: [...new Set(patterns)].sort(),
    },
  };
}
