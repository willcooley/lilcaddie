import {
  SYMBOL_KINDS,
  coverageNotes,
  describeAffected,
  describeAppContext,
  describeOutline,
  describeReferences,
  describeRefresh,
  describeSymbols,
} from '@lilcaddie/core';
import {
  EXIT_OK,
  UsageError,
  required,
  text,
  whole,
  type Command,
} from '../command.js';

export const MAP_COMMANDS: Readonly<Record<string, Command>> = {
  index: {
    usage: 'lilcaddie index [--full]',
    summary: 'Bring the code map up to date with the source tree.',
    options: {full: {type: 'boolean'}},
    needs: 'project',
    run: async ({io, args, engine}) => {
      const refreshed = await engine.refreshCodeMap({
        full: args.values['full'] === true,
      });
      io.out(describeRefresh(refreshed, engine.codeMapStats()));
      return EXIT_OK;
    },
  },

  context: {
    usage: 'lilcaddie context',
    summary:
      'What lilcaddie knows about this application: packages, commands, what imports what, and what has been written about it.',
    needs: 'project',
    run: async ({io, engine}) => {
      const refreshed = await engine.refreshCodeMap();
      io.out(describeAppContext(engine.appContext()));
      for (const note of coverageNotes(refreshed)) io.out(note);
      return EXIT_OK;
    },
  },

  'map search': {
    usage: 'lilcaddie map search <name> [--kind <kind>] [--limit <n>]',
    summary: 'Find where something is defined.',
    options: {kind: {type: 'string'}, limit: {type: 'string'}},
    needs: 'project',
    run: async ({io, args, engine}) => {
      const query = required(args, 0, 'the name to look for');
      const kindText = text(args, 'kind');
      const kind = SYMBOL_KINDS.find(value => value === kindText);
      if (kindText !== undefined && kind === undefined) {
        throw new UsageError(
          `--kind must be one of: ${SYMBOL_KINDS.join(', ')}.`
        );
      }
      const refreshed = await engine.refreshCodeMap();
      io.out(
        describeSymbols(
          query,
          engine.searchSymbols({query, kind, limit: whole(args, 'limit')})
        )
      );
      for (const note of coverageNotes(refreshed)) io.out(note);
      return EXIT_OK;
    },
  },

  'map file': {
    usage: 'lilcaddie map file <path>',
    summary: 'Outline a file: what it defines, imports and is imported by.',
    needs: 'project',
    run: async ({io, args, engine}) => {
      const file = required(args, 0, 'the file');
      const refreshed = await engine.refreshCodeMap();
      const outline = engine.fileOutline(file);
      io.out(describeOutline(file, outline, engine.recallForPaths([file])));
      for (const note of coverageNotes(refreshed)) io.out(note);
      return EXIT_OK;
    },
  },

  'map refs': {
    usage: 'lilcaddie map refs <name> [--limit <n>]',
    summary: 'Find where a name is used. Matched by name alone.',
    options: {limit: {type: 'string'}},
    needs: 'project',
    run: async ({io, args, engine}) => {
      const name = required(args, 0, 'the name');
      const refreshed = await engine.refreshCodeMap();
      io.out(
        describeReferences(
          name,
          engine.findReferences(name, whole(args, 'limit'))
        )
      );
      for (const note of coverageNotes(refreshed)) io.out(note);
      return EXIT_OK;
    },
  },

  'map affected': {
    usage: 'lilcaddie map affected <path> [--depth <n>] [--limit <n>]',
    summary: 'List the files that depend on a file.',
    options: {depth: {type: 'string'}, limit: {type: 'string'}},
    needs: 'project',
    run: async ({io, args, engine}) => {
      const file = required(args, 0, 'the file');
      const refreshed = await engine.refreshCodeMap();
      io.out(
        describeAffected(
          file,
          engine.affectedBy(file, {
            depth: whole(args, 'depth'),
            limit: whole(args, 'limit'),
          })
        )
      );
      for (const note of coverageNotes(refreshed)) io.out(note);
      return EXIT_OK;
    },
  },
};
