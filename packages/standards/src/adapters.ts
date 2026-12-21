/**
 * Adapters: the small program a project writes once per language, through which lilcaddie's language-free cases
 * reach its own code.
 *
 * The protocol. lilcaddie runs the adapter command from the project's approved binding with one argument: a file of
 * JSON lines, each `{"case": <n>, "op": "<operation>", "input": {...}}`. The adapter answers on standard output with
 * one JSON line per case: `{"case": <n>, "output": {...}}`, `{"case": <n>, "error": "<why>"}`, or
 * `{"case": <n>, "unsupported": true}` for an operation the project does not have. Any other line it prints is
 * ignored. A case with no answer is a failure.
 */
export const ADAPTER_LANGUAGES = ['node', 'python'] as const;
export type AdapterLanguage = (typeof ADAPTER_LANGUAGES)[number];

const NODE = `#!/usr/bin/env node
// lilcaddie adapter (JavaScript and TypeScript projects).
// Reads one case per line from the file named on the command line (or standard input),
// calls this project's own code, and prints one JSON answer per line.
// Fill in OPERATIONS. Leave out an operation the project does not have: lilcaddie is
// told it is unsupported, and the control that needs it fails until it exists.
import * as fs from 'node:fs';
import * as readline from 'node:readline';

const OPERATIONS = {
  // 'password.check': async ({password}) => {
  //   const {acceptsPassword} = await import('../dist/auth/password-policy.js');
  //   return {accepted: await acceptsPassword(password)};
  // },
  // 'password.change': async ({actual, given, next}) => { ... return {accepted}; },
  // 'upload.check': async ({filename, size, contentBase64}) => { ... return {accepted, storedAs}; },
  //   storedAs is where the file would be kept, or null when it is refused; leaving it out fails the case.
};

const input = process.argv[2] ? fs.createReadStream(process.argv[2]) : process.stdin;
const lines = readline.createInterface({input, crlfDelay: Infinity});
for await (const line of lines) {
  if (line.trim() === '') continue;
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    continue;
  }
  const answer = {case: request.case};
  const run = Object.hasOwn(OPERATIONS, request.op) ? OPERATIONS[request.op] : undefined;
  if (run === undefined) {
    answer.unsupported = true;
  } else {
    try {
      answer.output = await run(request.input);
    } catch (error) {
      answer.error = String(error?.message ?? error);
    }
  }
  process.stdout.write(JSON.stringify(answer) + '\\n');
}
`;

const PYTHON = `#!/usr/bin/env python3
"""lilcaddie adapter (Python projects).

Reads one case per line from the file named on the command line (or standard input),
calls this project's own code, and prints one JSON answer per line.
Fill in OPERATIONS. Leave out an operation the project does not have: lilcaddie is
told it is unsupported, and the control that needs it fails until it exists.
"""
import json
import sys

OPERATIONS = {
    # "password.check": lambda case: {"accepted": myapp.auth.accepts_password(case["password"])},
    # "password.change": lambda case: {...},
    # "upload.check": lambda case: {"accepted": ..., "storedAs": ...},
    #   storedAs is where the file would be kept, or None when it is refused; leaving it out fails the case.
}


def main() -> None:
    source = open(sys.argv[1], encoding="utf-8") if len(sys.argv) > 1 else sys.stdin
    with source:
        for line in source:
            if not line.strip():
                continue
            try:
                request = json.loads(line)
            except ValueError:
                continue
            answer = {"case": request.get("case")}
            run = OPERATIONS.get(request.get("op"))
            if run is None:
                answer["unsupported"] = True
            else:
                try:
                    answer["output"] = run(request.get("input"))
                except Exception as error:  # the case fails; lilcaddie reports why
                    answer["error"] = str(error)
            print(json.dumps(answer), flush=True)


if __name__ == "__main__":
    main()
`;

const TEMPLATES: Readonly<Record<AdapterLanguage, string>> = {
  node: NODE,
  python: PYTHON,
};

/** The adapter a project starts from, for a language lilcaddie ships one for. */
export function adapterTemplate(language: AdapterLanguage): string {
  return TEMPLATES[language];
}
