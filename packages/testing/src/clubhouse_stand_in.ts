import * as http from 'node:http';

/** A request the stand-in was sent, whole. */
export interface AskedOfClubhouse {
  readonly path: string;
  readonly body: string;
}

/** What the stand-in answers a reading of a ticket: a status, and a body written as JSON, or as it is where it is text. */
export interface AnswerOfClubhouse {
  readonly status: number;
  readonly body: unknown;
}

/** A small HTTP server that stands in for an organisation's Clubhouse server, on this machine only. */
export interface ClubhouseStandIn {
  readonly address: string;
  /** The readings of a ticket it was sent, oldest first. */
  readonly readings: () => readonly AskedOfClubhouse[];
  /** The bodies of the requests to be linked it was sent, oldest first. */
  readonly links: () => readonly string[];
  /** The records it was sent, oldest first. */
  readonly records: () => readonly string[];
  /** Has it answer every reading from now on with this; with null it takes the request and never answers. */
  readonly answerWith: (answer: AnswerOfClubhouse | null) => void;
  readonly stop: () => Promise<void>;
}

/** Starts a stand-in that links whoever asks, takes every record, and answers a reading as it was last told to. */
export async function standInForClubhouse(): Promise<ClubhouseStandIn> {
  const asked: AskedOfClubhouse[] = [];
  let reading: AnswerOfClubhouse | null = {status: 500, body: 'Not told.'};
  const answers = (path: string): AnswerOfClubhouse | null => {
    switch (path) {
      case '/api/links':
        return {status: 200, body: {checkout: 'c1', repository: 'shop'}};
      case '/api/records':
        return {status: 200, body: {mark: 'signed'}};
      default:
        return reading;
    }
  };
  const server = http.createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const path = request.url ?? '';
      asked.push({path, body: Buffer.concat(chunks).toString('utf8')});
      const answer = answers(path);
      if (answer === null) return;
      const isText = typeof answer.body === 'string';
      response.writeHead(answer.status, {
        'content-type': isText ? 'text/html' : 'application/json',
      });
      response.end(isText ? answer.body : JSON.stringify(answer.body));
    });
  });
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const bound = server.address();
  const port = typeof bound === 'object' && bound !== null ? bound.port : 0;
  const to = (path: string): readonly AskedOfClubhouse[] =>
    asked.filter(request => request.path === path);
  return {
    address: `http://127.0.0.1:${port}`,
    readings: () => to('/api/ticket-readings'),
    links: () => to('/api/links').map(request => request.body),
    records: () => to('/api/records').map(request => request.body),
    answerWith: answer => {
      reading = answer;
    },
    stop: () =>
      new Promise<void>(resolve => {
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      }),
  };
}
