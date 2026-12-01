// Project discovery and configuration.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const CONFIG_NAMES = ['lilcaddie.config.mjs', 'lilcaddie.config.js', 'lilcaddie.config.json'];

export const DEFAULTS = {
  /** Harnesses `lilcaddie sync` compiles skills, commands, hooks and MCP config for. */
  harnesses: ['claude', 'codex', 'gemini', 'opencode'],
  /** How generated harness configs invoke lilcaddie. Must resolve on PATH (npm i -g / npm link / Docker image). */
  command: 'lilcaddie',
  hooks: {
    sessionStart: true, // inject loop state + memory at session start
    stop: true, // enforce gates when the agent tries to finish a turn
    preToolUse: false, // per-tool-call path guards; ~90ms/call on Node, so opt-in (see docs/ARCHITECTURE.md)
  },
  policy: {
    retry: 3, // failed gate evaluations allowed per phase before `then`
    then: 'escalate', // escalate | abort | { goto: '<phase>' }
    maxIterations: 30, // hard cap on advance() calls per run
    minConfidence: 0.5, // agent decisions below this need approval
    oneWayRequiresApproval: true, // irreversible agent decisions always need a human
  },
  orchestrator: {
    maxHops: 12, // cursor moves per epoch before the orchestrator halts
  },
  context: {
    maxChars: 6000, // ceiling for injected context (session start, driver prompts)
    memories: 8,
  },
  drivers: {
    // Headless invocations for `lilcaddie run`. The prompt goes on stdin unless prompt: 'arg'.
    // `{mode}` expands to sandboxArgs inside the Docker sandbox, hostArgs elsewhere.
    claude: { command: 'claude', args: ['-p', '{mode}'], prompt: 'stdin', hostArgs: ['--permission-mode', 'acceptEdits'], sandboxArgs: ['--dangerously-skip-permissions'] },
    codex: { command: 'codex', args: ['exec', '{mode}', '-'], prompt: 'stdin', hostArgs: ['--full-auto'], sandboxArgs: ['--dangerously-bypass-approvals-and-sandbox'] },
    gemini: { command: 'gemini', args: ['{mode}'], prompt: 'stdin', hostArgs: [], sandboxArgs: ['--yolo'] },
    opencode: { command: 'opencode', args: ['run', '{prompt}'], prompt: 'arg', hostArgs: [], sandboxArgs: [] },
  },
  /** Custom gate types: { name: async (ctx, gate) => ({ pass, message, evidence }) }. Also auto-loaded from .lilcaddie/gates/*.mjs. */
  gates: {},
  sandbox: {
    image: 'lilcaddie:local',
    harnesses: ['claude'], // CLIs baked into the image at `lilcaddie sandbox build`
    state: 'bind', // bind: the repo's .lilcaddie/state (one store, host locked out while running) | volume: per-repo named volume
    env: ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'GOOGLE_API_KEY', 'OPENROUTER_API_KEY'],
    network: 'bridge',
    memory: '4g',
    pidsLimit: 512,
    mounts: [],
  },
};

export function findRoot(start = process.cwd()) {
  if (process.env.LILCADDIE_ROOT) return path.resolve(process.env.LILCADDIE_ROOT);
  let dir = path.resolve(start);
  let gitRoot = null;
  for (;;) {
    if (fs.existsSync(path.join(dir, '.lilcaddie')) || CONFIG_NAMES.some((n) => fs.existsSync(path.join(dir, n)))) return dir;
    if (!gitRoot && fs.existsSync(path.join(dir, '.git'))) gitRoot = dir;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return gitRoot || path.resolve(start);
}

/** Import an ES module, bypassing the module cache when the file changed. */
export async function importFresh(file) {
  const { mtimeMs } = fs.statSync(file);
  const mod = await import(`${pathToFileURL(file).href}?v=${mtimeMs}`);
  return mod.default ?? mod;
}

export function mergeConfig(base, over) {
  if (!isPlain(over)) return base;
  const out = { ...base };
  for (const [k, v] of Object.entries(over)) {
    out[k] = isPlain(v) && isPlain(base[k]) ? mergeConfig(base[k], v) : v;
  }
  return out;
}

function isPlain(v) {
  return v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
}

export async function loadProject(cwd = process.cwd()) {
  const root = findRoot(cwd);
  const dir = path.join(root, '.lilcaddie');
  const configFile = CONFIG_NAMES.map((n) => path.join(root, n)).find((f) => fs.existsSync(f)) || null;
  let user = {};
  if (configFile) {
    user = configFile.endsWith('.json') ? JSON.parse(fs.readFileSync(configFile, 'utf8')) : await importFresh(configFile);
  }
  const config = mergeConfig(DEFAULTS, user);
  const db = process.env.LILCADDIE_DB ? path.resolve(process.env.LILCADDIE_DB) : path.join(dir, 'state', 'lilcaddie.db');
  const stateDir = path.dirname(db);
  return {
    root,
    config,
    initialized: fs.existsSync(dir),
    paths: {
      root,
      dir,
      stateDir,
      db,
      configFile,
      loops: path.join(dir, 'loops'),
      skills: path.join(dir, 'skills'),
      commands: path.join(dir, 'commands'),
      gates: path.join(dir, 'gates'),
      artifacts: path.join(dir, 'artifacts'),
      lock: path.join(dir, 'lilcaddie.lock.json'),
      guards: path.join(stateDir, 'guards.json'),
    },
  };
}
