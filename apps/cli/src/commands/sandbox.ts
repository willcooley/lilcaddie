/**
 * The sandbox: building its image, and running a command inside it.
 *
 * The rules of the container are in `@looprig/harness` (`sandbox.ts`). This
 * file finds what this looprig is made of, runs `docker`, and prints.
 */
import {spawn} from 'node:child_process';
import * as fs from 'node:fs';
import {createRequire} from 'node:module';
import * as os from 'node:os';
import * as path from 'node:path';

import {findProjectRoot} from '@looprig/core';
import {
  SANDBOX_ENV_ALLOWED,
  SANDBOX_IMAGE,
  SANDBOX_MCP_CONFIG,
  SANDBOX_NETWORKS,
  SANDBOX_HOMES,
  SANDBOX_STATES,
  runInSandbox,
  sandboxBuildArgs,
  sandboxDockerfile,
  sandboxRunArgs,
  writeSandboxContext,
  type SandboxRunOptions,
} from '@looprig/harness';
import {
  HARNESS_IDS,
  LooprigError,
  errorChain,
  isHarnessId,
  type HarnessId,
} from '@looprig/shared';

import {
  EXIT_ERROR,
  EXIT_OK,
  UsageError,
  text,
  whole,
  type CliIo,
  type Command,
  type Parsed,
} from '../command.js';
import {manifestVersion, selfDist} from '../self.js';

/** The program that runs containers: `docker`, or one that takes its arguments. */
function dockerProgram(args: Parsed): string {
  const program = text(args, 'docker') ?? 'docker';
  if (program === '' || program.startsWith('-')) {
    throw new UsageError(
      `--docker must name a program, such as docker or podman, got "${program}".`
    );
  }
  return program;
}

/** Every value given for an option that may be repeated. */
function each(args: Parsed, name: string): string[] {
  const value = args.values[name];
  return Array.isArray(value) ? value : [];
}

/** One argument as a person would type it in a shell. */
function shown(argument: string): string {
  return /^[A-Za-z0-9_./:=@,+-]+$/.test(argument)
    ? argument
    : `"${argument.replaceAll('"', '\\"')}"`;
}

/**
 * Runs the container program with the terminal handed to it, and resolves
 * with its exit code.
 *
 * @throws LooprigError (as a rejection) `E_NOT_FOUND` when the program
 *     cannot be started.
 */
function startDocker(
  program: string
): (dockerArgs: readonly string[]) => Promise<number> {
  return dockerArgs =>
    new Promise((resolve, reject) => {
      // Ctrl+C reaches the container program too, and it stops the
      // container. This process must outlive it, to give the store back.
      const wait = (): void => {
        // Nothing to do: the child is being stopped.
      };
      process.on('SIGINT', wait);
      // The program is `docker` or what the person named with --docker, run
      // without a shell; its arguments are built and checked in
      // @looprig/harness.
      // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
      const child = spawn(program, [...dockerArgs], {
        stdio: 'inherit',
        windowsHide: true,
      });
      child.once('error', error => {
        process.off('SIGINT', wait);
        reject(
          new LooprigError(
            `Could not start "${program}": ${errorChain(error)}`,
            {
              code: 'E_NOT_FOUND',
              hint: 'The sandbox needs Docker, installed and running. If it is installed under another name or is not on the PATH, pass --docker <program>.',
              cause: error,
            }
          )
        );
      });
      child.once('exit', code => {
        process.off('SIGINT', wait);
        // No code: stopped by a signal, which is not success.
        resolve(code ?? EXIT_ERROR);
      });
    });
}

/** The exact better-sqlite3 this looprig runs with. */
function sqliteVersion(): string {
  const require = createRequire(import.meta.url);
  let version: string | null;
  try {
    version = manifestVersion(require.resolve('better-sqlite3/package.json'));
  } catch (error) {
    throw new LooprigError(
      `Could not find better-sqlite3, which looprig runs with: ${errorChain(error)}`,
      {
        code: 'E_NOT_FOUND',
        hint: 'Reinstall looprig’s dependencies with `pnpm install`.',
        cause: error,
      }
    );
  }
  if (version === null) {
    throw new LooprigError('better-sqlite3 does not state its version.', {
      code: 'E_NOT_FOUND',
      hint: 'Reinstall looprig’s dependencies with `pnpm install`.',
    });
  }
  return version;
}

function harnesses(args: Parsed): HarnessId[] {
  const named = each(args, 'harness');
  const chosen: HarnessId[] = [];
  for (const name of named.length === 0 ? ['claude'] : named) {
    if (!isHarnessId(name)) {
      throw new UsageError(
        `Unknown harness "${name}". Use any of: ${HARNESS_IDS.join(', ')}.`
      );
    }
    chosen.push(name);
  }
  return chosen;
}

function runOptions(io: CliIo, args: Parsed): SandboxRunOptions {
  return {
    root: findProjectRoot(io.cwd),
    command: args.positionals,
    image: text(args, 'image'),
    state: text(args, 'state'),
    home: text(args, 'home'),
    env: each(args, 'env'),
    network: text(args, 'network'),
    memory: text(args, 'memory'),
    pids: whole(args, 'pids'),
    // Standard input is always passed on, so a prompt can be piped in. A
    // terminal is given only when this process has one to give.
    interactive: true,
    terminal: process.stdin.isTTY && process.stdout.isTTY,
  };
}

export const SANDBOX_COMMANDS: Readonly<Record<string, Command>> = {
  'sandbox build': {
    usage: `looprig sandbox build [--harness <${HARNESS_IDS.join('|')}>]... [--image <name>] [--docker <program>] [--print]`,
    summary:
      'Build the sandbox image: Node, git, this looprig (its commands and its MCP server) and the harness command lines named (claude unless told). --print shows the Dockerfile and builds nothing.',
    options: {
      harness: {type: 'string', multiple: true},
      image: {type: 'string'},
      docker: {type: 'string'},
      print: {type: 'boolean'},
    },
    needs: 'nothing',
    run: async ({io, args}) => {
      const program = dockerProgram(args);
      const spec = {harnesses: harnesses(args), sqliteVersion: sqliteVersion()};
      const image = text(args, 'image');
      if (args.values['print'] === true) {
        io.out(sandboxDockerfile(spec));
        io.out(
          [program, ...sandboxBuildArgs('<context>', image)]
            .map(shown)
            .join(' ')
        );
        return EXIT_OK;
      }
      const dist = selfDist();
      if (dist === null) {
        throw new LooprigError(
          'This is not the built looprig, so there is nothing to put in the image.',
          {
            code: 'E_NOT_FOUND',
            hint: 'Build it with `pnpm build`, then run the built CLI: node apps/cli/dist/looprig.js sandbox build',
          }
        );
      }
      const context = fs.mkdtempSync(
        path.join(os.tmpdir(), 'looprig-sandbox-')
      );
      try {
        writeSandboxContext(context, {
          ...spec,
          cliDist: dist,
          version:
            manifestVersion(path.join(dist, '..', 'package.json')) ?? '0.0.0',
        });
        const code = await startDocker(program)(
          sandboxBuildArgs(context, image)
        );
        if (code !== EXIT_OK) {
          io.err(
            `looprig: the image was not built (${program} exited ${code}).`
          );
          return EXIT_ERROR;
        }
      } finally {
        fs.rmSync(context, {recursive: true, force: true});
      }
      io.out(
        `Built ${image ?? SANDBOX_IMAGE}. Run a harness in it with: looprig sandbox run -- <command>`
      );
      return EXIT_OK;
    },
  },

  'sandbox mcp': {
    usage: `looprig sandbox mcp [--state <${SANDBOX_STATES.join('|')}>] [--image <name>] [--network <${SANDBOX_NETWORKS.join('|')}>] [--memory <4g>] [--pids <n>] [--docker <program>] [--print]`,
    summary:
      'Called by a harness. Serve looprig’s MCP tools from the sandbox over standard input and output: the harness runs on this machine as it always does, and the server, and the record it keeps, are in the container (a Docker volume, unless --state bind). `looprig mcp config <harness> --sandbox` prints the entry.',
    options: {
      image: {type: 'string'},
      state: {type: 'string'},
      network: {type: 'string'},
      memory: {type: 'string'},
      pids: {type: 'string'},
      docker: {type: 'string'},
      print: {type: 'boolean'},
    },
    needs: 'nothing',
    // The server records every call itself, in the store it serves. An
    // entry here would go to the repository's store, which it does not use.
    unrecorded: true,
    run: async ({io, args}) => {
      const program = dockerProgram(args);
      if (args.positionals.length > 0) {
        throw new UsageError(
          `"${args.positionals.join(' ')}" was not expected: this command takes options only.`
        );
      }
      const options: SandboxRunOptions = {
        ...runOptions(io, args),
        command: ['looprig-mcp'],
        // Its own store unless told otherwise: with the repository's, every
        // looprig command on this machine would be refused for the session.
        state: text(args, 'state') ?? 'volume',
        // The server logs in to nothing, so it keeps no home.
        home: 'none',
        // Standard output carries the protocol; a terminal would alter it.
        terminal: false,
      };
      if (args.values['print'] === true) {
        io.out([program, ...sandboxRunArgs(options)].map(shown).join(' '));
        return EXIT_OK;
      }
      return runInSandbox(options, startDocker(program));
    },
  },

  'sandbox run': {
    usage: `looprig sandbox run [--state <${SANDBOX_STATES.join('|')}>] [--home <${SANDBOX_HOMES.join('|')}>] [--image <name>] [--env <NAME>]... [--network <${SANDBOX_NETWORKS.join('|')}>] [--memory <4g>] [--pids <n>] [--docker <program>] [--print] -- <command>`,
    summary: `Run a command in the sandbox: a container that holds this repository and nothing else of yours. Only ${SANDBOX_ENV_ALLOWED.join(', ')} and what --env names are passed in. Other looprig commands here are refused until it ends, unless --state volume keeps the sandbox’s record in a Docker volume of its own. In the container, ${SANDBOX_MCP_CONFIG} starts looprig’s MCP server. No API key is needed: log the harness in once inside the sandbox, and its home, a Docker volume, remembers it (--home none does not).`,
    options: {
      image: {type: 'string'},
      state: {type: 'string'},
      home: {type: 'string'},
      env: {type: 'string', multiple: true},
      network: {type: 'string'},
      memory: {type: 'string'},
      pids: {type: 'string'},
      docker: {type: 'string'},
      print: {type: 'boolean'},
    },
    needs: 'nothing',
    run: async ({io, args}) => {
      const program = dockerProgram(args);
      const options = runOptions(io, args);
      if (args.values['print'] === true) {
        io.out([program, ...sandboxRunArgs(options)].map(shown).join(' '));
        return EXIT_OK;
      }
      return runInSandbox(options, startDocker(program));
    },
  },
};
