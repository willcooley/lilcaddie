import {z} from 'zod';

import {NAME_PATTERN} from '@lilcaddie/shared';

/** The most of each thing a document may hold: data from a file is bounded like any other input. */
export const MAX_CHECKS_PER_CONTROL = 10;
export const MAX_CASES_PER_CHECK = 50;
export const MAX_STEPS_PER_CHECK = 10;
export const MAX_STEP_REPEATS = 50;
export const MAX_SAMPLES = 10;
export const MAX_SAMPLE_CHARS = 20_000;
const MAX_TEXT_CHARS = 2_000;
const MAX_PATTERN_CHARS = 1_000;
const MAX_LIST = 500;

export const DOMAINS = ['security', 'architecture', 'business'] as const;
export type Domain = (typeof DOMAINS)[number];

export const PROFILES = [
  'prototype',
  'internal',
  'public',
  'regulated',
] as const;
export type ProfileName = (typeof PROFILES)[number];

export const SENSITIVE_DATA = ['money', 'health', 'identity'] as const;
export type SensitiveData = (typeof SENSITIVE_DATA)[number];

export const SCALES = ['small', 'medium', 'large'] as const;
export type Scale = (typeof SCALES)[number];

export const SECURITY_LEVELS = [1, 2, 3] as const;
export type SecurityLevel = (typeof SECURITY_LEVELS)[number];

export const HTTP_METHODS = [
  'GET',
  'HEAD',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

/** The stages a standards gate is judged at. */
export const STANDARDS_STAGES = [
  'resolve',
  'enforce',
  'bindings',
  'approved',
] as const;
export type StandardsStage = (typeof STANDARDS_STAGES)[number];

const text = z.string().trim().min(1).max(MAX_TEXT_CHARS);
const name = z.string().regex(NAME_PATTERN, {
  error:
    'must be lower-case letters, digits and dashes, starting with a letter',
});
/** A control's id: dotted lower-case words, such as `auth.password.min-length`. */
export const controlIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)+$/, {
    error: 'must be dotted lower-case words, such as auth.password.min-length',
  })
  .max(120);
const globs = z.array(z.string().min(1).max(500)).min(1).max(50);
const flags = z
  .string()
  .regex(/^[imsu]*$/, {error: 'may hold only the flags i, m, s and u'})
  .default('');

function compiles(pattern: string, withFlags: string): boolean {
  try {
    // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp
    new RegExp(pattern, withFlags);
    return true;
  } catch {
    return false;
  }
}

const PATTERN_PROBLEM = {
  error: 'is not a regular expression that compiles with its flags',
  path: ['pattern'],
};

/** A pattern and its flags, checked to compile together. */
const matcher = z
  .strictObject({
    pattern: z.string().min(1).max(MAX_PATTERN_CHARS),
    flags,
    absent: z.boolean().default(false),
  })
  .refine(one => compiles(one.pattern, one.flags), PATTERN_PROBLEM);

const grepCheck = z
  .strictObject({
    type: z.literal('grep'),
    /** A file set the library names (`source`, `markup`), or a binding's own. */
    files: name.optional(),
    paths: globs.optional(),
    exclude: globs.optional(),
    pattern: z.string().min(1).max(MAX_PATTERN_CHARS),
    flags,
    /** The pattern must be absent from every file, not present in one. */
    absent: z.boolean().default(false),
    /** The pattern must be present in every file the paths match, and there must be one. */
    every: z.boolean().default(false),
  })
  .refine(one => compiles(one.pattern, one.flags), PATTERN_PROBLEM)
  .refine(one => (one.files === undefined) !== (one.paths === undefined), {
    error: 'names either a file set (files) or its own paths, not both',
  })
  .refine(one => !(one.absent && one.every), {
    error: 'cannot be both absent and every',
  });
export type GrepCheck = z.output<typeof grepCheck>;

const jsonObject = z.record(z.string(), z.unknown());

const casesCheck = z.strictObject({
  type: z.literal('cases'),
  operation: z
    .string()
    .regex(/^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/)
    .max(80),
  cases: z
    .array(
      z.strictObject({
        input: jsonObject,
        expect: jsonObject,
        note: text.optional(),
      })
    )
    .min(1)
    .max(MAX_CASES_PER_CHECK),
});
export type CasesCheck = z.output<typeof casesCheck>;

const headerExpectation = z
  .strictObject({
    name: z
      .string()
      .regex(/^[a-z0-9-]+$/, {error: 'must be a lower-case header name'}),
    pattern: z.string().min(1).max(MAX_PATTERN_CHARS),
    flags,
    absent: z.boolean().default(false),
    /** The first group the pattern captures, read as a whole number, must be at least this. */
    minimum: z.number().int().nonnegative().optional(),
  })
  .refine(one => compiles(one.pattern, one.flags), PATTERN_PROBLEM);

const httpExpect = z.strictObject({
  status: z.array(z.number().int().min(100).max(599)).min(1).optional(),
  headers: z.array(headerExpectation).max(20).optional(),
  /** Patterns the session cookie's Set-Cookie value must match: the binding names the cookie. */
  cookie: z.array(matcher).max(10).optional(),
  body: z.array(matcher).max(10).optional(),
});
export type HttpExpect = z.output<typeof httpExpect>;

const httpStep = z.strictObject({
  endpoint: name,
  method: z.enum(HTTP_METHODS).optional(),
  path: z.string().startsWith('/').max(500).optional(),
  repeat: z.number().int().min(1).max(MAX_STEP_REPEATS).default(1),
  /** With `repeat`: whether every answer must meet `expect`, or one is enough. */
  passWhen: z.enum(['every', 'any']).default('every'),
  expect: httpExpect.optional(),
});
export type HttpStep = z.output<typeof httpStep>;

const httpCheck = z.strictObject({
  type: z.literal('http'),
  /** An endpoint sent first, whose cookies every step then carries. */
  session: name.optional(),
  steps: z.array(httpStep).min(1).max(MAX_STEPS_PER_CHECK),
});
export type HttpCheck = z.output<typeof httpCheck>;

const conceptCheck = z.strictObject({
  type: z.literal('concept'),
  concept: name,
});
export type ConceptCheck = z.output<typeof conceptCheck>;

const commandCheck = z.strictObject({
  type: z.literal('command'),
  /** Run through the shell in the folder checked, which `{{target}}` stands for: the repository's root, or a sample's own folder. */
  run: z.string().trim().min(1).max(2_000),
  expectExit: z.number().int().default(0),
  timeoutMs: z
    .number()
    .int()
    .positive()
    .max(30 * 60_000)
    .optional(),
});
export type CommandCheck = z.output<typeof commandCheck>;

/** A check the library may hold: nothing in it runs a program it names. */
const libraryCheck = z.discriminatedUnion('type', [
  grepCheck,
  casesCheck,
  httpCheck,
  conceptCheck,
]);
/** A check a project's own pack may hold: approved by a person, so it may run a command. */
const projectCheck = z.discriminatedUnion('type', [
  grepCheck,
  casesCheck,
  httpCheck,
  conceptCheck,
  commandCheck,
]);
export type Check = z.output<typeof projectCheck>;

/** A binding's check for a concept: something that can be tried on samples. */
const conceptCheckSpec = z.discriminatedUnion('type', [
  grepCheck,
  commandCheck,
]);
export type BindingCheck = z.output<typeof conceptCheckSpec>;

const conditionSchema = z.strictObject({
  all: z.array(name).max(20).optional(),
  any: z.array(name).min(1).max(20).optional(),
});
export type Condition = z.output<typeof conditionSchema>;

function controlSchema<C extends z.ZodType>(check: C) {
  return z
    .strictObject({
      id: controlIdSchema,
      title: text,
      domain: z.enum(DOMAINS),
      level: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
      when: conditionSchema.optional(),
      checks: z.array(check).min(1).max(MAX_CHECKS_PER_CONTROL),
    })
    .refine(one => one.domain !== 'security' || one.level !== undefined, {
      error: 'a security control needs its level, 1 to 3',
      path: ['level'],
    });
}

const crosswalkRow = z.strictObject({
  control: controlIdSchema,
  standard: z
    .string()
    .regex(/^[a-z][a-z0-9.-]*$/)
    .max(60),
  version: z.string().min(1).max(40).optional(),
  ref: z.string().min(1).max(120),
});
export type CrosswalkRow = z.output<typeof crosswalkRow>;

function packSchema(kinds: z.ZodType<Domain>) {
  return z.strictObject({
    id: name,
    title: text,
    kind: kinds,
    description: text.optional(),
    when: conditionSchema.default({}),
    controls: z.array(controlIdSchema).min(1).max(MAX_LIST),
  });
}

const rangeSchema = z
  .strictObject({
    min: z.number().int().nonnegative().optional(),
    max: z.number().int().nonnegative().optional(),
  })
  .refine(one => one.min !== undefined || one.max !== undefined, {
    error: 'needs min, max or both',
  });

const signalConditionSchema = z.strictObject({
  services: rangeSchema.optional(),
  teamSize: rangeSchema.optional(),
  frontend: z.boolean().optional(),
  /** The project ships a command-line program. */
  cli: z.boolean().optional(),
  scale: z.array(z.enum(SCALES)).min(1).optional(),
});
export type SignalCondition = z.output<typeof signalConditionSchema>;

const patternSchema = z.strictObject({
  id: name,
  name: text,
  reference: z
    .strictObject({
      standard: z.string().min(1).max(60),
      ref: z.string().min(1).max(120),
      url: z.url().optional(),
    })
    .optional(),
  problem: text,
  context: text,
  forces: z.array(text).max(20),
  solution: text,
  requires: z.array(controlIdSchema).min(1).max(20),
  leadsTo: z.array(name).max(20),
  appliesWhen: signalConditionSchema,
  /** Included without a tag wherever its signals hold. */
  auto: z.boolean(),
});
export type Pattern = z.output<typeof patternSchema>;

const conceptSchema = z.strictObject({
  id: name,
  meaning: text,
  hints: z.record(z.string(), text).default({}),
});
export type Concept = z.output<typeof conceptSchema>;

const signalSchema = matcher;

const capabilitySchema = z.strictObject({
  id: name,
  description: text,
  signals: z.array(signalSchema).max(20),
});
export type Capability = z.output<typeof capabilitySchema>;

const fileSetSchema = z.strictObject({
  paths: globs,
  exclude: z.array(z.string().min(1).max(500)).max(50).default([]),
});
export type FileSet = z.output<typeof fileSetSchema>;

export const catalogueSchema = z.strictObject({
  standard: z.string().min(1).max(60),
  version: z.string().min(1).max(40),
  title: text,
  source: z.string().min(1).max(500),
  license: text,
  readOn: z.string().optional(),
  complete: z.boolean(),
  chapters: z.array(z.strictObject({id: z.string().min(1), name: text})),
  requirements: z
    .array(
      z.strictObject({
        id: z.string().regex(/^\d+(\.\d+)+$/),
        level: z.union([z.literal(1), z.literal(2), z.literal(3)]),
      })
    )
    .max(5_000),
});
export type Catalogue = z.output<typeof catalogueSchema>;

export const librarySchema = z.strictObject({
  name: z.string().min(1).max(100),
  version: z.string().min(1).max(40),
  description: text,
  fileSets: z.record(z.string(), fileSetSchema),
  controls: z.array(controlSchema(libraryCheck)).max(MAX_LIST),
  crosswalk: z.array(crosswalkRow).max(5_000),
  packs: z
    .array(packSchema(z.enum(['security', 'architecture'])))
    .max(MAX_LIST),
  patterns: z.array(patternSchema).max(MAX_LIST),
  concepts: z.array(conceptSchema).max(MAX_LIST),
  capabilities: z.array(capabilitySchema).max(MAX_LIST),
  interfaces: z.strictObject({
    operations: z.array(
      z.strictObject({id: z.string().min(1), input: text, output: text})
    ),
    endpoints: z.array(z.strictObject({id: name, description: text})),
  }),
  catalogues: z.record(z.string(), catalogueSchema),
});
export type Library = z.output<typeof librarySchema>;
const projectControlSchema = controlSchema(projectCheck);
/** A control, from the library or a project's pack: a library control is one whose checks run no command. */
export type Control = z.output<typeof projectControlSchema>;
export type LibraryPack = Library['packs'][number];

/** A project's own pack: business rules no standard knows, written by the project and counted once a person approved it. */
export const projectPackSchema = z.strictObject({
  $schema: z.string().optional(),
  id: name,
  title: text,
  kind: z.enum(DOMAINS).default('business'),
  description: text.optional(),
  when: conditionSchema.default({}),
  /** Tags of the project's own that a specification may use. */
  capabilities: z.array(capabilitySchema).max(50).default([]),
  controls: z.array(projectControlSchema).min(1).max(MAX_LIST),
  crosswalk: z.array(crosswalkRow).max(MAX_LIST).default([]),
});
export type ProjectPack = z.output<typeof projectPackSchema>;

/** A path relative to a folder that cannot leave it: no `..` step, no root, no drive. */
const relativePath = z
  .string()
  .min(1)
  .max(300)
  .refine(
    one => !one.split(/[\\/]/).includes('..') && !/^[\\/]|^[A-Za-z]:/.test(one),
    {error: 'must be a relative path that stays inside its folder'}
  );

const sampleSchema = z.strictObject({
  path: relativePath,
  content: z.string().max(MAX_SAMPLE_CHARS),
});

const endpointSchema = z
  .strictObject({
    method: z.enum(HTTP_METHODS),
    path: z.string().startsWith('/').max(500),
    headers: z.record(z.string(), z.string().max(2_000)).default({}),
    json: z.unknown().optional(),
    form: z.record(z.string(), z.string().max(2_000)).optional(),
    body: z.string().max(20_000).optional(),
  })
  .refine(
    one =>
      [one.json, one.form, one.body].filter(part => part !== undefined)
        .length <= 1,
    {error: 'takes one of json, form and body, not more'}
  );
export type Endpoint = z.output<typeof endpointSchema>;

/** What a framework makes of each concept, and the check that finds it: drafted by an agent, approved by a person. */
export const bindingSchema = z.strictObject({
  $schema: z.string().optional(),
  framework: name,
  language: z.string().min(1).max(40).optional(),
  detect: z
    .strictObject({
      file: z.string().min(1).max(500),
      pattern: z.string().min(1).max(MAX_PATTERN_CHARS),
    })
    .optional(),
  fileSets: z.record(z.string(), fileSetSchema).default({}),
  adapter: z
    .strictObject({
      command: z.string().trim().min(1).max(2_000),
      /**
       * The files the adapter's command runs, relative to the root. A person's approval of the binding covers their
       * content too: once one changes, the binding needs approving again.
       */
      files: z.array(relativePath).min(1).max(20),
    })
    .optional(),
  service: z
    .strictObject({
      baseUrl: z
        .url()
        .refine(one => /^https?:/.test(one), {error: 'must be http or https'}),
      sessionCookie: z.string().min(1).max(200).optional(),
      timeoutMs: z.number().int().positive().max(120_000).optional(),
    })
    .optional(),
  endpoints: z.record(name, endpointSchema).default({}),
  concepts: z
    .record(
      name,
      z.strictObject({
        means: text,
        scaffold: text.optional(),
        check: conceptCheckSpec,
        samples: z.strictObject({
          good: z.array(sampleSchema).min(1).max(MAX_SAMPLES),
          bad: z.array(sampleSchema).min(1).max(MAX_SAMPLES),
        }),
      })
    )
    .default({}),
});
export type Binding = z.output<typeof bindingSchema>;
export type BoundConcept = Binding['concepts'][string];

/** The project's risk profile, set once: what security level it is held to and the signals patterns go by. */
export const profileSchema = z.strictObject({
  $schema: z.string().optional(),
  profile: z.enum(PROFILES),
  sensitive: z.array(z.enum(SENSITIVE_DATA)).default([]),
  securityLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional(),
  signals: z
    .strictObject({
      services: z.number().int().nonnegative().max(10_000).optional(),
      teamSize: z.number().int().nonnegative().max(100_000).optional(),
      frontend: z.boolean().optional(),
      cli: z.boolean().optional(),
      scale: z.enum(SCALES).optional(),
    })
    .default({}),
});
export type Profile = z.output<typeof profileSchema>;
export type Signals = Profile['signals'];
