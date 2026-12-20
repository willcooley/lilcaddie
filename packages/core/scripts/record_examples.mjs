/**
 * Writes `packages/testing/records`: values, records and signed messages, each with the answer lilcaddie and the
 * Clubhouse server must both give. Every answer is stated here by hand; where lilcaddie's own code gives another,
 * nothing is written.
 *
 * The keys are made on each run and thrown away, so every run writes other keys, seals and signatures, and the rest
 * is the same. Build the package first, then: node packages/core/scripts/record_examples.mjs
 */
import {generateKeyPairSync, verify} from 'node:crypto';
import * as fs from 'node:fs';
import * as path from 'node:path';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';

import * as prettier from 'prettier';

import {canonicalJson, sha256, writeFileWhole} from '@lilcaddie/shared';

import {checkoutSigner, sealDigest} from '../dist/engine/origin.js';
import {
  linkMessage,
  readSentKey,
  sendMessage,
  sentKey,
  sentSignature,
} from '../dist/forward/messages.js';
import {checkRecord, recordText, sealRecord} from '../dist/forward/record.js';
import {
  FIRST,
  GOAL,
  LATER,
  SHORT_RUN,
  START,
  STARTED,
  activeRecordOf,
  byAnother,
  ledgerHash,
  recordOf,
  sealedBy,
  withCheckouts,
  withEvent,
} from './made_records.mjs';

const out = fileURLToPath(new URL('../../testing/records', import.meta.url));

const SMALLEST_DOUBLE = '5e-324';
const LARGEST_DOUBLE = '1.7976931348623157e+308';
const EURO = '\u20ac';
const GRINNING = '\ud83d\ude00';
const DALET = '\ufb33';
const LINE_SEPARATOR = '\u2028';

/** Each is a name, a JSON text and the canonical form of its value. */
const CANONICAL = [
  // The samples of RFC 8785: sections 3.2.2 and 3.2.3, and appendix B. The second differs from the RFC's own
  // answer: lilcaddie writes the key "1" first.
  [
    'RFC 8785: numbers, text and literals',
    String.raw`{"numbers": [333333333.33333329, 1E30, 4.50, 2e-3, 0.000000000000000000000000001], "string": "\u20ac$\u000F\u000aA'\u0042\u0022\u005c\\\"\/", "literals": [null, true, false]}`,
    `{"literals":[null,true,false],"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27],"string":"${EURO}${String.raw`$\u000f\nA'B\"\\\\\"/`}"}`,
  ],
  [
    'RFC 8785: the order of keys, whole-number keys first',
    String.raw`{"\u20ac":"Euro Sign","\r":"Carriage Return","\ufb33":"Hebrew Letter Dalet With Dagesh","1":"One","\ud83d\ude00":"Emoji: Grinning Face","\u0080":"Control","\u00f6":"Latin Small Letter O With Diaeresis"}`,
    `{"1":"One","\\r":"Carriage Return","\u0080":"Control","\u00f6":"Latin Small Letter O With Diaeresis","${EURO}":"Euro Sign","${GRINNING}":"Emoji: Grinning Face","${DALET}":"Hebrew Letter Dalet With Dagesh"}`,
  ],
  ['RFC 8785: zero', '0.0', '0'],
  ['RFC 8785: minus zero', '-0.0', '0'],
  ['RFC 8785: the smallest number', '4.9406564584124654e-324', SMALLEST_DOUBLE],
  [
    'RFC 8785: the smallest negative number',
    '-4.9406564584124654e-324',
    `-${SMALLEST_DOUBLE}`,
  ],
  ['RFC 8785: the largest number', '1.7976931348623157E308', LARGEST_DOUBLE],
  [
    'RFC 8785: the largest negative number',
    '-1.7976931348623157E308',
    `-${LARGEST_DOUBLE}`,
  ],
  ['RFC 8785: 2^53', '9007199254740992', '9007199254740992'],
  ['RFC 8785: minus 2^53', '-9007199254740992', '-9007199254740992'],
  ['RFC 8785: 2^68', '295147905179352825856', '295147905179352830000'],
  [
    'RFC 8785: just below 1e23',
    '99999999999999974834176',
    '9.999999999999997e+22',
  ],
  ['RFC 8785: 1e23', '99999999999999991611392', '1e+23'],
  [
    'RFC 8785: just above 1e23',
    '100000000000000008388608',
    '1.0000000000000001e+23',
  ],
  [
    'RFC 8785: two below 1e21',
    '999999999999999737856',
    '999999999999999700000',
  ],
  [
    'RFC 8785: one below 1e21',
    '999999999999999868928',
    '999999999999999900000',
  ],
  ['RFC 8785: 1e21', '1000000000000000000000', '1e+21'],
  [
    'RFC 8785: just below 0.000001',
    '0.0000009999999999999997',
    '9.999999999999997e-7',
  ],
  ['RFC 8785: 0.000001', '1e-6', '0.000001'],
  ['RFC 8785: a third, first', '333333333.3333332', '333333333.3333332'],
  ['RFC 8785: a third, second', '333333333.33333325', '333333333.33333325'],
  ['RFC 8785: a third, third', '333333333.3333333', '333333333.3333333'],
  ['RFC 8785: a third, fourth', '333333333.3333334', '333333333.3333334'],
  ['RFC 8785: a third, fifth', '333333333.33333343', '333333333.33333343'],
  [
    'RFC 8785: a small negative fraction',
    '-3.3333333333333333e-6',
    '-0.0000033333333333333333',
  ],
  [
    'RFC 8785: a half rounded to even',
    '1424953923781206.25',
    '1424953923781206.2',
  ],

  ['a whole number written with a fraction', '1.0', '1'],
  ['a whole number written with an exponent', '12E+2', '1200'],
  ['minus zero written whole', '-0', '0'],
  ['zero with an exponent', '0e10', '0'],
  ['a fraction with a zero at its end', '-1.50', '-1.5'],
  ['0.1 + 0.2', '0.30000000000000004', '0.30000000000000004'],
  ['more digits than a number holds', '0.1000000000000000055511151231', '0.1'],
  [
    'a whole number of 21 digits',
    '100000000000000000000',
    '100000000000000000000',
  ],
  ['21 digits that round up to 1e21', '999999999999999999999', '1e+21'],
  ['a power of ten below 1e21', '1e20', '100000000000000000000'],
  ['17 digits before zeros', '123456789012345678901', '123456789012345680000'],
  ['2^53 - 1', '9007199254740991', '9007199254740991'],
  ['2^53 + 1, between two numbers', '9007199254740993', '9007199254740992'],
  ['2^53 + 3, between two numbers', '9007199254740995', '9007199254740996'],
  [
    'a little over the middle of two numbers',
    '9007199254740993.00000000001',
    '9007199254740994',
  ],
  ['2^63 - 1', '9223372036854775807', '9223372036854776000'],
  ['-2^63', '-9223372036854775808', '-9223372036854776000'],
  ['2^64', '18446744073709551616', '18446744073709552000'],
  ['1e-7', '0.0000001', '1e-7'],
  ['the last exponent written out', '1.5e-6', '0.0000015'],
  ['the first exponent not written out', '1.5e-7', '1.5e-7'],
  ['1e23 as it is usually written', '1e23', '1e+23'],
  ['2e23', '2e23', '2e+23'],
  ['twice the smallest number', '1e-323', '1e-323'],
  ['three times the smallest number', '1.5e-323', '1.5e-323'],
  ['a number too small to be one', '1e-400', '0'],
  [
    'the smallest number of full precision',
    '2.2250738585072014e-308',
    '2.2250738585072014e-308',
  ],
  ['a number just over the largest', '1.7976931348623158e308', LARGEST_DOUBLE],

  [
    'whole-number keys in number order, before every other',
    '{"a":1,"4294967295":2,"4294967294":3,"1e3":4,"1.5":5,"01":6,"00":7,"-1":8,"-0":9,"+1":10," 1":11,"10":12,"2":13,"0":14}',
    '{"0":14,"2":13,"10":12,"4294967294":3," 1":11,"+1":10,"-0":9,"-1":8,"00":7,"01":6,"1.5":5,"1e3":4,"4294967295":2,"a":1}',
  ],
  [
    'whole-number keys too large to be an index',
    '{"9007199254740993":1,"4294967296":2,"10000000000":3,"9":4}',
    '{"9":4,"10000000000":3,"4294967296":2,"9007199254740993":1}',
  ],
  [
    'digits that are not ASCII are no whole-number key',
    String.raw`{"\u0661":1,"a":2,"7":3}`,
    '{"7":3,"a":2,"\u0661":1}',
  ],
  [
    'keys by UTF-16 unit, not by code point',
    String.raw`{"\uffff":1,"\ue000":2,"\ud83d\ude00":3,"\ud7ff":4}`,
    `{"\ud7ff":4,"${GRINNING}":3,"\ue000":2,"\uffff":1}`,
  ],
  [
    'keys that begin alike, and the empty key',
    String.raw`{"ab":1,"a":2,"":3,"a\u0000":4,"B":5,"a-b":6,"a_b":7}`,
    String.raw`{"":3,"B":5,"a":2,"a\u0000":4,"a-b":6,"a_b":7,"ab":1}`,
  ],
  [
    'keys every JavaScript object has',
    '{"toString":1,"constructor":2,"__proto__":{"b":1,"a":2},"hasOwnProperty":3}',
    '{"__proto__":{"a":2,"b":1},"constructor":2,"hasOwnProperty":3,"toString":1}',
  ],
  [
    'keys sorted at every level',
    '{"b":[{"d":1,"c":[{"f":2,"e":3}]}],"a":{"h":4,"10":5,"9":6}}',
    '{"a":{"9":6,"10":5,"h":4},"b":[{"c":[{"e":3,"f":2}],"d":1}]}',
  ],

  ['a surrogate pair', String.raw`"\ud83d\ude00"`, `"${GRINNING}"`],
  ['a lone high surrogate', String.raw`"a\uD800b"`, String.raw`"a\ud800b"`],
  ['a lone low surrogate', String.raw`"\uDFFF"`, String.raw`"\udfff"`],
  [
    'a pair the wrong way round',
    String.raw`"\uDE00\uD83D"`,
    String.raw`"\ude00\ud83d"`,
  ],
  [
    'a lone surrogate before a pair',
    String.raw`"\ud83d\ud83d\ude00"`,
    String.raw`"\ud83d${GRINNING}"`,
  ],
  [
    'line and paragraph separators',
    String.raw`"\u2028\u2029"`,
    '"\u2028\u2029"',
  ],
  [
    'the control characters with a short form',
    String.raw`"\u0008\u0009\u000a\u000c\u000d"`,
    String.raw`"\b\t\n\f\r"`,
  ],
  [
    'the control characters without one',
    String.raw`"\u0000\u0007\u000B\u000e\u001B\u001F"`,
    String.raw`"\u0000\u0007\u000b\u000e\u001b\u001f"`,
  ],
  [
    'control characters above 0x1f',
    String.raw`"\u007f\u0080\u009f"`,
    '"\u007f\u0080\u009f"',
  ],
  [
    'characters some writers escape',
    String.raw`"\/<>&'=\u00a0\ufeff\ufffe"`,
    `"/<>&'=\u00a0\ufeff\ufffe"`,
  ],
  [
    'an accent beside its letter is not joined to it',
    String.raw`"e\u0301\u00e9"`,
    '"e\u0301\u00e9"',
  ],

  [
    'empty values',
    ' { "c" : "" , "b" : [ ] , "a" : { } } ',
    '{"a":{},"b":[],"c":""}',
  ],
  [
    'nothing in a list and under a key',
    '[null,[null],{"a":null}]',
    '[null,[null],{"a":null}]',
  ],
  ['a list keeps its order', '[3,"10",2,"1",true]', '[3,"10",2,"1",true]'],
];

const MIDNIGHT = '2026-03-01T00:00:00.000Z';
/** Each is a name, a time not written as lilcaddie writes one, and the time a lenient reader takes it for. */
const OTHERWISE_WRITTEN = [
  ['that is none', 'this morning', STARTED],
  ['without milliseconds', '2026-03-01T10:00:00Z', STARTED],
  ['in another time zone', '2026-03-01T11:00:00.000+01:00', STARTED],
  ['with an offset of nothing', '2026-03-01T10:00:00.000+00:00', STARTED],
  ['without a zone', '2026-03-01T10:00:00.000', STARTED],
  ['on 30 February', '2026-02-30T10:00:00.000Z', '2026-03-02T10:00:00.000Z'],
  ['at hour 24', '2026-02-28T24:00:00.000Z', MIDNIGHT],
  ['as a date alone', '2026-03-01', MIDNIGHT],
  ['in words', 'Mar 1 2026 UTC', MIDNIGHT],
];
/** The record, its events, the event and its payload are the four levels above a payload's field. */
const LEVEL_OF_A_FIELD = 5;
const MAX_LEVELS = 64;
/** One more than Jackson reads in a key where nobody tells it otherwise. */
const LONG_KEY_CHARS = 50_001;
const HIGHEST_NUMBER = Number.MAX_SAFE_INTEGER;

/** Numbers 6, 7 and 11 are another run's. */
const LONG_RUN = [
  {
    seq: 3,
    kind: 'run.started',
    payload: {
      ...START,
      head: 'abc',
      pins: {policy: 'p1', gates: 'g1', other: 'o1'},
    },
  },
  {
    seq: 4,
    kind: 'phase.entered',
    payload: {phase: 'build', index: 0, tree: {head: 'abc', dirty: ['a.ts']}},
  },
  {
    seq: 5,
    kind: 'evidence.added',
    payload: {
      phase: 'build',
      source: 'observed',
      exitCode: 0,
      timedOut: false,
      summary: 'The tests pass',
    },
  },
  {
    seq: 8,
    kind: 'gates.evaluated',
    payload: {
      phase: 'build',
      results: [
        {
          gate: 'command:test',
          pass: true,
          evaluated: true,
          enforced: true,
          message: 'Exit 0',
        },
        {
          gate: 'evidence:built',
          pass: false,
          evaluated: false,
          enforced: false,
          message: 'None yet',
        },
      ],
    },
  },
  {
    seq: 9,
    kind: 'decision.recorded',
    payload: {
      id: 'd_1',
      phase: 'build',
      confidence: 0.9,
      question: 'Which one?',
    },
  },
  {seq: 10, kind: 'phase.passed', payload: {phase: 'build'}},
  {seq: 12, kind: 'run.completed', payload: {reason: 'Done'}},
];

const startedWith = payload => [{...FIRST, payload}];

function nestedLists(count, inner) {
  let value = inner;
  for (let made = 0; made < count; made += 1) value = [value];
  return value;
}

/** An event whose hash, or at `results` whose fingerprint, was made again after a change. */
function remade(event) {
  return event.kept === undefined
    ? {...event, hash: ledgerHash(event)}
    : {...event, kept: sha256(canonicalJson({...event, kept: undefined}))};
}

const withoutEvent = (record, seq) => ({
  ...record,
  events: record.events.filter(event => event.seq !== seq),
});

const withRun = (record, fields) => ({
  ...record,
  run: {...record.run, ...fields},
});

const without = (value, field) =>
  Object.fromEntries(Object.entries(value).filter(([name]) => name !== field));

/** The text with its one `from` replaced, so that no example is left unspoiled unnoticed. */
function swapped(text, from, to) {
  const parts = text.split(from);
  if (parts.length !== 2) {
    throw new Error(
      `record_examples: ${JSON.stringify(from)} is ${parts.length - 1} times in a text that must hold it once.`
    );
  }
  return parts.join(to);
}

const BASE64URL =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

/** Another text a lenient reader takes for the same bytes: the last character's unused bits are not zero. */
function withSpareBits(text) {
  return text.slice(0, -1) + BASE64URL[BASE64URL.indexOf(text.at(-1)) + 1];
}

const ED25519_ORDER = 2n ** 252n + 27742317777372353535851937790883648493n;
const HALF_SIGNATURE_BYTES = 32;

/** The signature with the group's order added to its second half, which a careless check takes as well. */
function withOrderAdded(signature) {
  const bytes = Buffer.from(signature, 'base64url');
  const half = bytes.subarray(HALF_SIGNATURE_BYTES);
  const scalar = BigInt(`0x${Buffer.from(half).reverse().toString('hex')}`);
  const raised = (scalar + ED25519_ORDER)
    .toString(16)
    .padStart(2 * HALF_SIGNATURE_BYTES, '0');
  Buffer.from(raised, 'hex').reverse().copy(half);
  return bytes.toString('base64url');
}

/** A name for each text that is not the key `key` as it is sent, with the text. */
const notThatKey = key => [
  ['that is none', 'MCow'],
  ['with padding', `${key}=`],
  ['with bits nothing reads', withSpareBits(key)],
  [
    'with a byte after it',
    Buffer.concat([Buffer.from(key, 'base64url'), Buffer.of(0)]).toString(
      'base64url'
    ),
  ],
  ['of X25519', sentKey(generateKeyPairSync('x25519').publicKey)],
  [
    'of P-256',
    sentKey(generateKeyPairSync('ec', {namedCurve: 'P-256'}).publicKey),
  ],
];

/** The same for a signature. */
const notThatSignature = signature => [
  ['that is not base64url', 'not base64url!'],
  ['cut short', signature.slice(0, -4)],
  ['with padding', `${signature}==`],
  ['with a space in it', `${signature.slice(0, 4)} ${signature.slice(4)}`],
  ['with bits nothing reads', withSpareBits(signature)],
  ['with the order of the group added', withOrderAdded(signature)],
];

const VERIFIED = {ok: true, mark: 'verified'};
const SIGNED = {ok: true, mark: 'signed'};
const refused = (status, event = null) => ({ok: false, status, event});
const NOT_A_RECORD = refused(400);
const NOT_ITS_SEAL = refused(403);
const disagreesAt = event => refused(422, event);

const LEVELS = [
  ['full', VERIFIED],
  ['results', SIGNED],
];

/** Each is a name, a record and its answer, for a record of either level. */
function examplesAt(level, mark) {
  const long = recordOf(level, LONG_RUN);
  const short = recordOf(level, SHORT_RUN);
  const [first, second, third] = short.events;
  const [six, eleven] = long.withheld;
  const unfinished = SHORT_RUN.slice(0, 2);
  const unstarted = recordOf(level, LONG_RUN.slice(1));
  const reopened = activeRecordOf(level, [
    ...SHORT_RUN,
    {seq: 4, kind: 'run.active', payload: {}},
  ]);
  const attached = recordOf(level, [
    ...SHORT_RUN,
    {
      seq: 4,
      kind: 'run.attached',
      payload: {commits: ['c1', 'c2'], branch: 'feature/x'},
    },
  ]);
  return [
    ['a completed run with two stretches left out', long, mark],
    ['a completed run with nothing left out', short, mark],
    ['a run that has only started', activeRecordOf(level, [FIRST]), mark],
    ...['paused', 'escalated', 'failed', 'aborted'].map(status => [
      `a run that is ${status}`,
      recordOf(
        level,
        [...unfinished, {seq: 3, kind: `run.${status}`, payload: {}}],
        {status}
      ),
      mark,
    ]),
    ['a run taken up again after it completed', reopened, mark],
    ['an event after the one that completed the run', attached, mark],
    [
      'the highest numbers an event may have',
      recordOf(
        level,
        SHORT_RUN.map((event, index) => ({
          ...event,
          seq: HIGHEST_NUMBER - 2 + index,
        }))
      ),
      mark,
    ],
    [
      'a kind of event this version does not know',
      activeRecordOf(level, [
        FIRST,
        {seq: 2, kind: 'phase.newer', payload: {newer: {than: [1, null]}}},
      ]),
      mark,
    ],
    [
      'a payload with nothing in it and nobody who acted',
      recordOf(level, [
        FIRST,
        {seq: 2, kind: 'run.completed', actor: '', payload: {}},
      ]),
      mark,
    ],
    [
      'a start 60 seconds before the first event',
      withRun(short, {startedAt: '2026-03-01T09:59:00.000Z'}),
      mark,
    ],
    [
      'an event left out, and the break named by the checkout itself',
      {...withoutEvent(short, 2), withheld: [{from: 2, to: 2}]},
      mark,
    ],

    ['an actor changed', withEvent(long, 8, byAnother), disagreesAt(8)],
    [
      'a kind changed',
      withEvent(long, 9, event => ({...event, kind: 'decision.made'})),
      disagreesAt(9),
    ],
    [
      'a time changed',
      withEvent(long, 4, event => ({...event, createdAt: LATER})),
      disagreesAt(4),
    ],
    [
      'the result of a check changed',
      withEvent(long, 8, event => ({
        ...event,
        payload: {
          ...event.payload,
          results: event.payload.results.map(result => ({
            ...result,
            pass: true,
          })),
        },
      })),
      disagreesAt(8),
    ],
    [
      'a number in a payload turned into text',
      withEvent(long, 5, event => ({
        ...event,
        payload: {...event.payload, exitCode: '0'},
      })),
      disagreesAt(5),
    ],
    [
      'a field taken out of a payload',
      withEvent(long, 10, event => ({...event, payload: {}})),
      disagreesAt(10),
    ],
    [
      'a hash in capitals',
      withEvent(long, 5, event => ({
        ...event,
        hash: event.hash.toUpperCase(),
      })),
      disagreesAt(5),
    ],
    ['the last event changed', withEvent(long, 12, byAnother), disagreesAt(12)],
    [
      'two events changed: the first is named',
      withEvent(withEvent(long, 9, byAnother), 5, byAnother),
      disagreesAt(5),
    ],

    ['the first event removed', withoutEvent(long, 3), disagreesAt(4)],
    ['an event removed', withoutEvent(long, 4), disagreesAt(5)],
    ['an event removed before a break', withoutEvent(long, 5), disagreesAt(8)],
    ['an event removed after a break', withoutEvent(long, 8), disagreesAt(9)],
    [
      'the last event removed, after a break',
      withoutEvent(long, 12),
      disagreesAt(10),
    ],
    [
      'the last event removed, with no break before it',
      withoutEvent(short, 3),
      disagreesAt(1),
    ],
    [
      'two events the other way round',
      {...short, events: [first, third, second]},
      disagreesAt(3),
    ],
    [
      'an event twice',
      {...short, events: [first, second, second, third]},
      disagreesAt(2),
    ],
    [
      'an earlier event again at the end',
      {...short, events: [first, second, third, first]},
      disagreesAt(1),
    ],

    ['no break named', {...long, withheld: []}, disagreesAt(8)],
    ['the second break not named', {...long, withheld: [six]}, disagreesAt(12)],
    [
      'a break named one wider at its start',
      {...long, withheld: [{...six, from: 5}, eleven]},
      disagreesAt(8),
    ],
    [
      'a break named one wider at its end',
      {...long, withheld: [{...six, to: 8}, eleven]},
      disagreesAt(8),
    ],
    [
      'one break named as two',
      {...long, withheld: [{from: 6, to: 6}, {from: 7, to: 7}, eleven]},
      disagreesAt(8),
    ],
    [
      'the breaks named the other way round',
      {...long, withheld: [eleven, six]},
      disagreesAt(8),
    ],
    [
      'a break named before the first event',
      {...long, withheld: [{from: 1, to: 2}, six, eleven]},
      disagreesAt(8),
    ],
    [
      'a break named after the last event',
      {...long, withheld: [six, eleven, {from: 13, to: 13}]},
      disagreesAt(12),
    ],
    [
      'a break named where there is none',
      {...short, withheld: [{from: 2, to: 2}]},
      disagreesAt(3),
    ],

    [
      'an event that does not follow the one before it',
      withEvent(long, 10, event =>
        remade({...event, prevHash: sha256('another')})
      ),
      disagreesAt(10),
    ],
    [
      'an event of another run',
      withEvent(long, 10, event => remade({...event, runId: 'r_other'})),
      disagreesAt(10),
    ],
    [
      'an event of no run',
      withEvent(long, 10, event => remade({...event, runId: null})),
      disagreesAt(10),
    ],
    ['the id of another run', withRun(long, {id: 'r_other'}), disagreesAt(3)],

    ['a run that does not start', unstarted, disagreesAt(4)],
    ['another loop', withRun(long, {loop: 'other'}), disagreesAt(3)],
    [
      'another loop hash',
      withRun(long, {loopHash: sha256('another loop')}),
      disagreesAt(3),
    ],
    [
      'a first event that names no loop',
      activeRecordOf(level, startedWith(without(START, 'loop'))),
      disagreesAt(1),
    ],
    [
      'a start 60.001 seconds before the first event',
      withRun(long, {startedAt: '2026-03-01T09:58:59.999Z'}),
      disagreesAt(3),
    ],
    [
      'a start a millisecond after the first event',
      withRun(long, {startedAt: '2026-03-01T10:00:00.001Z'}),
      disagreesAt(3),
    ],
    // The other of the two times is the same moment, so that only the way it is written is at fault.
    ...OTHERWISE_WRITTEN.flatMap(([name, written, moment]) =>
      [
        ['a start', {startedAt: written}, moment],
        ['a first event', {startedAt: moment}, written],
      ].map(([what, described, createdAt]) => [
        `${what} with a time ${name}`,
        withRun(activeRecordOf(level, [{...FIRST, createdAt}]), described),
        disagreesAt(1),
      ])
    ),

    [
      'a completed run called failed',
      withRun(long, {status: 'failed'}),
      disagreesAt(12),
    ],
    [
      'a completed run called active',
      withRun(long, {status: 'active'}),
      disagreesAt(12),
    ],
    [
      'a started run called completed',
      recordOf(level, unfinished),
      disagreesAt(1),
    ],
    [
      'a run taken up again and called completed',
      withRun(reopened, {status: 'completed'}),
      disagreesAt(4),
    ],
    [
      'a state that is none',
      withRun(long, {status: 'Completed'}),
      disagreesAt(12),
    ],
    [
      'a wrong state, with an event after the one that gives it',
      withRun(attached, {status: 'failed'}),
      disagreesAt(3),
    ],

    // Where two rules apply, the one that is asked first answers.
    [
      'an event changed and a first event that starts no run',
      withEvent(unstarted, 9, byAnother),
      disagreesAt(9),
    ],
    [
      'an event changed and another loop',
      withRun(withEvent(long, 9, byAnother), {loop: 'other'}),
      disagreesAt(9),
    ],
    [
      'a break named after the last event and a wrong state',
      {
        ...withRun(attached, {status: 'failed'}),
        withheld: [{from: 5, to: 5}],
      },
      disagreesAt(4),
    ],
    [
      'another loop and a wrong state',
      withRun(long, {loop: 'other', status: 'failed'}),
      disagreesAt(3),
    ],
    [
      'an event changed and an unknown field',
      {...withEvent(long, 5, byAnother), extra: 1},
      NOT_A_RECORD,
    ],
  ].map(([name, record, answer]) => [`${level}: ${name}`, record, answer]);
}

/** A payload with the values the two sides are likeliest to write differently. */
const UNUSUAL = {
  numbers: [
    5e-324,
    1e-7,
    0.000001,
    0.1 + 0.2,
    1e20,
    1e21,
    2 ** 53,
    -(2 ** 63),
    Number.MAX_VALUE,
    -1.5,
  ],
  text: `${EURO}${GRINNING}${LINE_SEPARATOR}\u0000\u001f\u007f"\\/\ud800`,
  keys: {
    10: 1,
    9: 2,
    '01': 3,
    '-1': 4,
    4294967294: 5,
    4294967295: 6,
    [GRINNING]: 7,
    [DALET]: 8,
    '': 9,
    constructor: 10,
  },
  empty: [{}, [], '', null, false],
};

/** Not among the canonical forms: Jackson reads no such key, so a server's own code would never be asked. */
const LONE_SURROGATES_IN_KEYS = {
  keys: {'\ue000': 1, '\udc00': 2, '\ud800': 3, [GRINNING]: 4},
};

/** The same for what only a full record holds: the goal, and payloads whole. */
function fullExamples(full) {
  const startedAlso = fields =>
    activeRecordOf('full', startedWith({...START, ...fields}));
  const listsToLimit = MAX_LEVELS - LEVEL_OF_A_FIELD;
  return [
    [
      'unusual numbers, text and keys in a payload',
      startedAlso(UNUSUAL),
      VERIFIED,
    ],
    [
      'a lone surrogate in a key',
      startedAlso(LONE_SURROGATES_IN_KEYS),
      VERIFIED,
    ],
    [
      'a run with no goal',
      recordOf(
        'full',
        [{...FIRST, payload: {...START, goal: null}}, ...SHORT_RUN.slice(1)],
        {goal: null}
      ),
      VERIFIED,
    ],
    [
      'no goal, and a first event that does not say so',
      recordOf(
        'full',
        [{...FIRST, payload: without(START, 'goal')}, ...SHORT_RUN.slice(1)],
        {goal: null}
      ),
      disagreesAt(1),
    ],
    ['another goal', withRun(full, {goal: 'Another goal'}), disagreesAt(1)],
    [
      'an event changed and its hash made again: the next is named',
      withEvent(full, 2, event => remade(byAnother(event))),
      disagreesAt(3),
    ],
    [
      'a key longer than 50,000 characters',
      startedAlso({['k'.repeat(LONG_KEY_CHARS)]: 1}),
      VERIFIED,
    ],
    // A plain value counts as a level, as a list does.
    [
      'an empty list at level 64',
      startedAlso({deep: nestedLists(listsToLimit, [])}),
      VERIFIED,
    ],
    [
      'an empty list at level 65',
      startedAlso({deep: nestedLists(listsToLimit + 1, [])}),
      NOT_A_RECORD,
    ],
    [
      'a number at level 64',
      startedAlso({deep: nestedLists(listsToLimit, 1)}),
      VERIFIED,
    ],
    [
      'a number at level 65',
      startedAlso({deep: nestedLists(listsToLimit + 1, 1)}),
      NOT_A_RECORD,
    ],
    [
      'a "__proto__" key in a payload',
      startedAlso({['__proto__']: 1}),
      NOT_A_RECORD,
    ],
    [
      'a "__proto__" key deep in a payload',
      startedAlso({a: [{['__proto__']: {}}]}),
      NOT_A_RECORD,
    ],
  ].map(([name, record, answer]) => [`full: ${name}`, record, answer]);
}

/** The same for what only a results record holds: fingerprints, and payloads cut down to the fields that are kept. */
function resultsExamples(results) {
  return [
    [
      'unusual numbers and text in fields that are kept',
      activeRecordOf('results', [
        FIRST,
        {
          seq: 2,
          kind: 'decision.recorded',
          payload: {
            id: `${EURO}${GRINNING}${LINE_SEPARATOR}\ud800`,
            confidence: 0.1 + 0.2,
            status: '',
          },
        },
        {
          seq: 3,
          kind: 'decision.made',
          payload: {id: 'a/b\\c"', attempt: 1e21, rule: 1e-7, target: null},
        },
        {
          seq: 4,
          kind: 'evidence.added',
          payload: {exitCode: -(2 ** 53), phase: 'build'},
        },
      ]),
      SIGNED,
    ],
    [
      'a field this version does not know, kept by a newer one',
      withEvent(results, 2, event =>
        remade({...event, payload: {newer: {than: [1, null]}}})
      ),
      SIGNED,
    ],
    [
      'a goal left in the first event',
      withEvent(results, 1, event =>
        remade({...event, payload: {...event.payload, goal: GOAL}})
      ),
      disagreesAt(1),
    ],
    [
      'a fingerprint changed',
      withEvent(results, 2, event => ({...event, kept: sha256('another')})),
      disagreesAt(2),
    ],
    [
      'a ledger hash changed and the fingerprint made again: the next is named',
      withEvent(results, 2, event =>
        remade({...event, hash: sha256('another')})
      ),
      disagreesAt(3),
    ],
  ].map(([name, record, answer]) => [`results: ${name}`, record, answer]);
}

/** Each is a name and a record that breaks the format in one way. */
function malformed(full, results) {
  const firstWith = fields =>
    withEvent(results, 1, event => ({...event, ...fields}));
  const withheldAs = stretch => ({...results, withheld: [stretch]});
  return [
    ['a goal at results', withRun(results, {goal: GOAL})],
    ['a goal at results that is null', withRun(results, {goal: null})],
    ['no goal at full', {...full, run: without(full.run, 'goal')}],
    [
      'an event without a fingerprint at results',
      withEvent(results, 2, event => without(event, 'kept')),
    ],
    [
      'an event with a fingerprint at full',
      withEvent(full, 2, event => ({...event, kept: event.hash})),
    ],
    ['another format', {...results, format: 'lilcaddie.record/2'}],
    ['a level that is none', {...results, level: 'off'}],
    ['no events', {...results, events: []}],
    ['events that are no list', {...results, events: {}}],
    ['no stretches', without(results, 'withheld')],
    ['an unknown field', {...results, extra: true}],
    ['an unknown field of the run', withRun(results, {attempt: 1})],
    ['an unknown field of an event', firstWith({idemKey: null})],
    ['an unknown field of a stretch', withheldAs({from: 2, to: 2, why: 'x'})],
    ['a stretch from 0', withheldAs({from: 0, to: 2})],
    ['a stretch to a fraction', withheldAs({from: 2, to: 2.5})],
    [
      'a run without an end',
      {...results, run: without(results.run, 'endedAt')},
    ],
    ['a run with an empty id', withRun(results, {id: ''})],
    ['a run whose state is null', withRun(results, {status: null})],
    ['a number below zero', firstWith({seq: -1})],
    ['the number zero', firstWith({seq: 0})],
    ['a fractional number', firstWith({seq: 1.5})],
    ['a number as text', firstWith({seq: '1'})],
    ['a number past the highest', firstWith({seq: HIGHEST_NUMBER + 1})],
    ['a number written with an exponent', firstWith({seq: 1e21})],
    [
      'an event without a run id',
      withEvent(results, 1, event => without(event, 'runId')),
    ],
    ['an event whose actor is null', firstWith({actor: null})],
    ['an event with an empty kind', firstWith({kind: ''})],
    ['an event with an empty time', firstWith({createdAt: ''})],
    ['an event with an empty hash', firstWith({hash: ''})],
    ['an event with an empty hash before it', firstWith({prevHash: ''})],
    ['an event with an empty fingerprint', firstWith({kept: ''})],
    ['a payload that is a list', firstWith({payload: []})],
    ['a payload that is null', firstWith({payload: null})],
  ];
}

/** Each is a name and a text that is not a record as lilcaddie writes one, made of three that are. */
function spoiledTexts(good, unusual, loneInKeys) {
  const indexAs = (written, name) => [
    name,
    swapped(good, '"index":0', `"index":${written}`),
  ];
  return [
    ['nothing', ''],
    ['null', 'null'],
    ['a list', '[]'],
    ['an object without a field', '{}'],
    ['a record in a list', `[${good}]`],
    ['a record as text', canonicalJson(good)],
    ['a record cut short', good.slice(0, -1)],
    ['two records', `${good}${good}`],
    ['a byte-order mark', `\ufeff${good}`],
    ['a space before', ` ${good}`],
    ['a line feed after', `${good}\n`],
    ['a space inside', swapped(good, '"level":', '"level": ')],
    [
      'a comma after the last field',
      swapped(good, '"withheld":[]}', '"withheld":[],}'),
    ],
    ['a comment', swapped(good, '"withheld":[]}', '"withheld":[]/**/}')],
    [
      'a key twice with one value',
      swapped(good, '"level":"results"', '"level":"results","level":"results"'),
    ],
    [
      'a key twice, the last as it was sealed',
      swapped(good, '"level":"results"', '"level":"full","level":"results"'),
    ],
    indexAs('1,"index":0', 'a key twice in a payload'),
    [
      'keys in another order',
      swapped(good, '"index":0,"phase":"build"', '"phase":"build","index":0'),
    ],
    indexAs('0.0', 'a number with a fraction of zero'),
    indexAs('-0', 'minus zero'),
    indexAs('00', 'a number with a zero before it'),
    indexAs('1e400', 'a number too large to be one'),
    indexAs('1e-400', 'a number too small to be one'),
    indexAs('NaN', 'NaN'),
    [
      'an event number with a fraction of zero',
      swapped(good, '"seq":1}', '"seq":1.0}'),
    ],
    ['a letter escaped', swapped(good, '"level":', String.raw`"\u006cevel":`)],
    [
      'a slash escaped',
      swapped(good, 'lilcaddie.record/1', String.raw`lilcaddie.record\/1`),
    ],
    [
      'whole-number keys as text sorts them',
      swapped(unusual, '"9":2,"10":1', '"10":1,"9":2'),
    ],
    [
      'keys by code point',
      swapped(
        unusual,
        `"${GRINNING}":7,"${DALET}":8`,
        `"${DALET}":8,"${GRINNING}":7`
      ),
    ],
    [
      'a whole number past 2^53 in full',
      swapped(unusual, '9007199254740992', '9007199254740993'),
    ],
    [
      'a large number without its exponent',
      swapped(unusual, '1e+21', '1000000000000000000000'),
    ],
    ['an exponent without its sign', swapped(unusual, '1e+21', '1e21')],
    [
      'the smallest number in two digits',
      swapped(unusual, SMALLEST_DOUBLE, '4.9e-324'),
    ],
    [
      'a character past ASCII escaped',
      swapped(unusual, EURO, String.raw`\u20ac`),
    ],
    [
      'a line separator escaped',
      swapped(unusual, LINE_SEPARATOR, String.raw`\u2028`),
    ],
    [
      'a control character escaped in capitals',
      swapped(unusual, String.raw`\u001f`, String.raw`\u001F`),
    ],
    [
      'a control character as it is',
      swapped(unusual, String.raw`\u001f`, '\u001f'),
    ],
    [
      'a lone surrogate escaped in capitals',
      swapped(unusual, String.raw`\ud800`, String.raw`\uD800`),
    ],
    [
      'a lone surrogate in a key escaped in capitals',
      swapped(loneInKeys, String.raw`\ud800`, String.raw`\uD800`),
    ],
  ];
}

function recordExamples(ours, theirs) {
  const key = sentKey(checkoutSigner(ours).publicKey);
  const theirKey = sentKey(checkoutSigner(theirs).publicKey);
  const example = (name, text, answer, asked = key) => ({
    name,
    key: asked,
    text,
    answer,
  });
  const full = recordOf('full', SHORT_RUN);
  const results = recordOf('results', SHORT_RUN);

  const sealings = LEVELS.flatMap(([level]) => {
    const record = level === 'full' ? full : results;
    const changed = withEvent(record, 2, byAnother);
    const inWrongState = withRun(record, {status: 'failed'});
    return [
      ['no seal', recordText(record), NOT_ITS_SEAL],
      ['the seal of another checkout', sealedBy(theirs, record), NOT_ITS_SEAL],
      [
        'asked of another checkout',
        sealedBy(ours, record),
        NOT_ITS_SEAL,
        theirKey,
      ],
      [
        'the end changed after it was sealed, which no event shows',
        swapped(
          sealedBy(ours, record),
          `"endedAt":"${LATER}"`,
          '"endedAt":null'
        ),
        NOT_ITS_SEAL,
      ],
      ['an event changed and no seal', recordText(changed), disagreesAt(2)],
      [
        'an event changed and the seal of before',
        recordText({...changed, seal: sealRecord(ours, record).seal}),
        disagreesAt(2),
      ],
      [
        'a wrong state and the seal of another checkout',
        sealedBy(theirs, inWrongState),
        disagreesAt(3),
      ],
      [
        'an event changed in a text with a space after it',
        `${sealedBy(ours, changed)} `,
        NOT_A_RECORD,
      ],
      [
        'no seal in a text with a space after it',
        `${recordText(record)} `,
        NOT_A_RECORD,
      ],
    ].map(([name, ...rest]) => example(`${level}: ${name}`, ...rest));
  });

  const {seal} = sealRecord(ours, results);
  const withSeal = changed => recordText({...results, seal: changed});
  const sealForms = [
    ['a seal that is null', null],
    ['a seal with an unknown field', {...seal, checkout: 'c1'}],
    ['a seal without a value', {key: seal.key}],
    ['a seal with an empty value', {...seal, value: ''}],
    ['a seal with an empty key', {...seal, key: ''}],
  ].map(([name, changed]) =>
    example(`form: ${name}`, withSeal(changed), NOT_A_RECORD)
  );
  const bundleSeal = sealDigest(ours, sha256(recordText(results)));
  const sealValues = [
    ['made as the seal of a bundle', sentSignature(bundleSeal.value)],
    ['made over another record', sealRecord(ours, full).seal.value],
    ['made with another key', sealRecord(theirs, results).seal.value],
    ...notThatSignature(seal.value),
  ].map(([name, value]) =>
    example(`seal: a value ${name}`, withSeal({...seal, value}), NOT_ITS_SEAL)
  );
  // The record names the key it is asked of, so that only the key's own form is at fault.
  const sealKeys = notThatKey(key).map(([name, text]) =>
    example(
      `seal: a key ${name}`,
      withSeal({...seal, key: text}),
      NOT_ITS_SEAL,
      text
    )
  );

  return [
    ...[
      ...LEVELS.flatMap(([level, mark]) => examplesAt(level, mark)),
      ...fullExamples(full),
      ...resultsExamples(results),
      ...malformed(full, results).map(([name, record]) => [
        `form: ${name}`,
        record,
        NOT_A_RECORD,
      ]),
    ].map(([name, record, answer]) =>
      example(name, sealedBy(ours, record), answer)
    ),
    ...spoiledTexts(
      sealedBy(ours, results),
      ...[UNUSUAL, LONE_SURROGATES_IN_KEYS].map(fields =>
        sealedBy(
          ours,
          activeRecordOf('full', startedWith({...START, ...fields}))
        )
      )
    ).map(([name, text]) => example(`text: ${name}`, text, NOT_A_RECORD)),
    ...sealings,
    ...sealForms,
    ...sealValues,
    ...sealKeys,
  ];
}

const SERVER = 'https://clubhouse.example.com';
/** About one signature in fifteen holds neither "-" nor "_", so this many in a row do not happen. */
const MAX_SIGNATURES_TRIED = 100;

function messageExamples(ours, theirs) {
  const signer = checkoutSigner(ours);
  const key = sentKey(signer.publicKey);
  const theirKey = sentKey(checkoutSigner(theirs).publicKey);
  const signed = message => sentSignature(signer.sign(message));
  const link = linkMessage({server: SERVER, code: 'example-code', key});
  const send = {
    server: SERVER,
    checkout: 'c_example',
    digest: sha256('a body'),
    length: 6,
    time: STARTED,
  };
  const sent = sendMessage(send);
  const signature = signed(sent);
  const ownToBase64url = Array.from(
    {length: MAX_SIGNATURES_TRIED},
    (_, length) => sendMessage({...send, length})
  ).find(message => /[-_]/.test(signed(message)));
  if (ownToBase64url === undefined) {
    throw new Error(
      'record_examples: no signature holds "-" or "_", so nothing was written. Run it again.'
    );
  }
  const inBase64 = signed(ownToBase64url)
    .replaceAll('-', '+')
    .replaceAll('_', '/');
  const pastAscii = canonicalJson({
    text: `${EURO}${GRINNING}${LINE_SEPARATOR}\u0000`,
  });
  return [
    [link, signed(link), key, true],
    [sent, signature, key, true],
    [ownToBase64url, signed(ownToBase64url), key, true],
    [pastAscii, signed(pastAscii), key, true],
    ['', signed(''), key, true],

    [sent, signature, theirKey, false],
    [link, signature, key, false],
    [`${sent} `, signature, key, false],
    [
      sendMessage({...send, server: 'https://other.example.com'}),
      signature,
      key,
      false,
    ],
    [sendMessage({...send, length: 7}), signature, key, false],
    [sent, '', key, false],
    [ownToBase64url, inBase64, key, false],
    ...notThatSignature(signature).map(([, text]) => [sent, text, key, false]),
    [sent, signature, '', false],
    ...notThatKey(key).map(([, text]) => [sent, signature, text, false]),
  ].map(([message, by, under, holds]) => ({
    message,
    signature: by,
    key: under,
    holds,
  }));
}

function answerTo({text, key}) {
  const verdict = checkRecord(text, key);
  return verdict.ok
    ? {ok: true, mark: verdict.mark}
    : {ok: false, status: verdict.status, event: verdict.event};
}

function holdsFor({message, signature, key}) {
  const publicKey = readSentKey(key);
  const bytes = Buffer.from(signature, 'base64url');
  return (
    publicKey !== null &&
    bytes.toString('base64url') === signature &&
    verify(null, Buffer.from(message, 'utf8'), publicKey, bytes)
  );
}

/** Stops everything where lilcaddie's own code does not give the answers stated here. */
function assertAnswers(examples, {called, stated, given}) {
  const wrong = examples
    .filter(example => !isDeepStrictEqual(given(example), stated(example)))
    .map(
      example =>
        `  ${called(example)}: stated ${JSON.stringify(stated(example))}, lilcaddie gives ${JSON.stringify(given(example))}`
    );
  if (wrong.length > 0) {
    throw new Error(
      `record_examples: lilcaddie does not answer as stated, so nothing was written. Find out which of the two is wrong.\n${wrong.join('\n')}`
    );
  }
}

/** JSON in ASCII only, so that no tool changes a character on its way. */
async function fileText(file, examples) {
  const ascii = JSON.stringify(examples).replace(
    /[\u007f-\uffff]/g,
    unit => `\\u${unit.charCodeAt(0).toString(16).padStart(4, '0')}`
  );
  return prettier.format(ascii, {
    ...(await prettier.resolveConfig(file)),
    filepath: file,
  });
}

const canonical = CANONICAL.map(([name, json, form]) => ({
  name,
  json,
  canonical: form,
}));
const {records, messages} = await withCheckouts((ours, theirs) => ({
  records: recordExamples(ours, theirs),
  messages: messageExamples(ours, theirs),
}));

assertAnswers(canonical, {
  called: example => example.name,
  stated: example => example.canonical,
  given: example => canonicalJson(JSON.parse(example.json)),
});
assertAnswers(records, {
  called: example => example.name,
  stated: example => example.answer,
  given: answerTo,
});
assertAnswers(messages, {
  called: example => JSON.stringify(example),
  stated: example => example.holds,
  given: holdsFor,
});

const files = await Promise.all(
  Object.entries({canonical, records, messages}).map(
    async ([name, examples]) => {
      const file = path.join(out, `${name}.json`);
      const text = await fileText(file, examples);
      return {file, text, count: examples.length};
    }
  )
);
fs.mkdirSync(out, {recursive: true});
for (const {file, text, count} of files) {
  writeFileWhole(file, text);
  process.stdout.write(
    `Wrote ${path.relative(process.cwd(), file)}: ${count} examples\n`
  );
}
