/**
 * Links a checkout with a fresh key to a running Clubhouse server, sends it a record of each kind the shared examples
 * hold, and prints one line of JSON: for each kind, lilcaddie's answer beside the server's. The key lives only in a
 * folder under the system's temporary folder while this runs, and is removed with it.
 *
 * Build the package first, then:
 * node packages/core/scripts/send_fresh_records.mjs <address to reach> <address the server knows> <link code> <time>
 */
import {
  LilCaddieError,
  errorChain,
  isLilCaddieError,
  sha256,
} from '@lilcaddie/shared';

import {checkoutSigner} from '../dist/engine/origin.js';
import {
  LINKS_PATH,
  assertLinkCode,
  linkedSchema,
  postToServer,
  problemOf,
  toldText,
} from '../dist/forward/link.js';
import {
  linkMessage,
  normalAddress,
  sendMessage,
  sentKey,
  sentSignature,
} from '../dist/forward/messages.js';
import {checkRecord, recordText, sealRecord} from '../dist/forward/record.js';
import {
  MESSAGE_HEADER,
  RECORDS_PATH,
  SIGNATURE_HEADER,
  takenSchema,
} from '../dist/forward/send.js';
import {
  SHORT_RUN,
  byAnother,
  recordOf,
  sealedBy,
  withCheckouts,
  withEvent,
} from './made_records.mjs';

const CALLED = 'send_fresh_records';
const USAGE = `${CALLED}: expected four arguments: the address to reach the server on (https://, or http:// on this machine), the address the server knows itself by, a link code whole as the server gave it, and the time to sign with as lilcaddie writes one, such as 2026-03-01T11:00:00.000Z.`;
/** The most one request may take. `postToServer` reads an answer only up to its own limit of bytes. */
const REQUEST_LIMIT_MS = 10_000;
const HTTP_OK = 200;
const ARGUMENT_COUNT = 4;
const EXIT_FAILED = 1;
const EXIT_USAGE = 2;
/** The changed event of the record refused for a changed event. */
const CHANGED_SEQ = 2;

/** Whether `code` is a link code as core takes one. Any error but core's refusal of the code is thrown on. */
function isLinkCode(code) {
  try {
    assertLinkCode(code);
    return true;
  } catch (error) {
    if (isLilCaddieError(error, 'E_INVALID_INPUT')) return false;
    throw error;
  }
}

/** The four arguments, checked, or null where they are not the four expected. */
function readArguments(given) {
  if (given.length !== ARGUMENT_COUNT) return null;
  const [reach, known, code, time] = given;
  const address = normalAddress(reach);
  const server = normalAddress(known);
  const written =
    !Number.isNaN(Date.parse(time)) && new Date(time).toISOString() === time;
  return address !== null && server !== null && isLinkCode(code) && written
    ? {address, server, code, time}
    : null;
}

/** Links the checkout whose state folder is `checkout`, giving the id the server knows it by. */
async function linkedId(checkout, {address, server, code}) {
  const signer = checkoutSigner(checkout);
  const message = linkMessage({server, code, key: sentKey(signer.publicKey)});
  const answer = await postToServer(
    address,
    LINKS_PATH,
    JSON.stringify({message, signature: sentSignature(signer.sign(message))}),
    AbortSignal.timeout(REQUEST_LIMIT_MS)
  );
  const linked = linkedSchema.safeParse(answer.body);
  if (!answer.ok || !linked.success) {
    throw new LilCaddieError(
      `The checkout was not linked. ${problemOf(answer).reason}`,
      {
        code: 'E_FETCH',
        hint: 'Give a fresh link code made by an administrator of that server. Nothing was sent.',
      }
    );
  }
  return linked.data.checkout;
}

/** The server's answer to the record `text`, sent by the checkout it knows as `id`: its mark, or the status it refused with. */
async function serverAnswer(checkout, id, {address, server, time}, text) {
  const body = Buffer.from(text, 'utf8');
  const message = sendMessage({
    server,
    checkout: id,
    digest: sha256(body),
    length: body.byteLength,
    time,
  });
  const answer = await postToServer(
    address,
    RECORDS_PATH,
    body,
    AbortSignal.timeout(REQUEST_LIMIT_MS),
    {
      [MESSAGE_HEADER]: Buffer.from(message, 'utf8').toString('base64url'),
      [SIGNATURE_HEADER]: sentSignature(checkoutSigner(checkout).sign(message)),
    }
  );
  if (answer.status !== HTTP_OK) return answer.status;
  const taken = takenSchema.safeParse(answer.body);
  if (!taken.success) {
    throw new LilCaddieError(
      `The server took a record with ${HTTP_OK} and gave no mark.`,
      {
        code: 'E_FETCH',
        hint: 'Check that the address is that of a Clubhouse server.',
      }
    );
  }
  return taken.data.mark;
}

/** lilcaddie's answer to the record `text` from the checkout whose key is `key`: its mark, or the status it refuses with. */
function lilcaddieAnswer(text, key) {
  const verdict = checkRecord(text, key);
  return verdict.ok ? verdict.mark : verdict.status;
}

/** A record of each kind, as the text sent, each of a run of its own and sealed by the checkout `checkout`. */
function freshRecords(checkout) {
  const verified = recordOf('full', SHORT_RUN, {}, 'r_verified');
  const changed = recordOf('full', SHORT_RUN, {}, 'r_changed');
  const broken = recordOf('results', SHORT_RUN, {}, 'r_broken');
  return {
    verified: sealedBy(checkout, verified),
    signed: sealedBy(checkout, recordOf('results', SHORT_RUN, {}, 'r_signed')),
    changedEvent: recordText({
      ...withEvent(changed, CHANGED_SEQ, byAnother),
      seal: sealRecord(checkout, changed).seal,
    }),
    brokenSeal: recordText({
      ...broken,
      seal: {
        ...sealRecord(checkout, broken).seal,
        value: sealRecord(checkout, verified).seal.value,
      },
    }),
  };
}

async function sendFreshRecords(checkout, given) {
  const key = sentKey(checkoutSigner(checkout).publicKey);
  const id = await linkedId(checkout, given);
  const answers = {};
  for (const [kind, text] of Object.entries(freshRecords(checkout))) {
    answers[kind] = {
      lilcaddie: lilcaddieAnswer(text, key),
      server: await serverAnswer(checkout, id, given, text),
    };
  }
  return answers;
}

const given = readArguments(process.argv.slice(2));
if (given === null) {
  process.stderr.write(`${USAGE}\n`);
  process.exitCode = EXIT_USAGE;
} else {
  try {
    const answers = await withCheckouts(ours => sendFreshRecords(ours, given));
    process.stdout.write(`${JSON.stringify(answers)}\n`);
  } catch (error) {
    process.stderr.write(`${CALLED}: ${toldText(errorChain(error))}\n`);
    process.exitCode = EXIT_FAILED;
  }
}
