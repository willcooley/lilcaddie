/** Rendering and verifying deterministic artifacts. */
import {EXIT_NOT_YET, EXIT_OK, required, type Command} from '../command.js';

export const ARTIFACT_COMMANDS: Readonly<Record<string, Command>> = {
  'artifact render': {
    usage: 'looprig artifact render <name>',
    summary: 'Render an artifact from the current run.',
    needs: 'project',
    run: ({io, args, engine}) => {
      const rendered = engine.renderArtifact(required(args, 0, 'the name'));
      io.out(
        `${rendered.unchanged ? 'Unchanged' : 'Rendered'}: ${rendered.path}`
      );
      return EXIT_OK;
    },
  },

  'artifact verify': {
    usage: 'looprig artifact verify',
    summary: 'Check every artifact is unedited and reproducible.',
    needs: 'project',
    run: ({io, engine}) => {
      const checks = engine.verifyArtifacts();
      if (checks.length === 0) io.out('No artifacts have been rendered.');
      for (const check of checks) {
        const reproducible =
          check.reproducible === null
            ? 'template changed, cannot re-render'
            : check.reproducible
              ? 'reproducible'
              : 'NOT reproducible';
        io.out(
          `${check.ok ? '✓' : '✗'} ${check.path} — on disk: ${check.onDisk}; ${reproducible}`
        );
      }
      return checks.every(check => check.ok) ? EXIT_OK : EXIT_NOT_YET;
    },
  },
};
