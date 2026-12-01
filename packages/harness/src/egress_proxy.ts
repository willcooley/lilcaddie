import {lookup as dnsLookup} from 'node:dns/promises';
import * as http from 'node:http';
import * as net from 'node:net';
import type {Duplex} from 'node:stream';

import {LilCaddieError, errorChain} from '@lilcaddie/shared';

const HTTPS_PORT = 443;
const MAX_TUNNELS = 256;
const CONNECT_TIMEOUT_MS = 15_000;
const IDLE_TUNNEL_MS = 15 * 60 * 1000;
const HEADERS_TIMEOUT_MS = 10_000;
const MAX_REFUSALS_SAID = 256;

const NOT_PUBLIC = new net.BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  NOT_PUBLIC.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 127],
  ['::', 96],
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['2001::', 32],
  ['2002::', 16],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['fec0::', 10],
  ['ff00::', 8],
] as const) {
  NOT_PUBLIC.addSubnet(network, prefix, 'ipv6');
}

export function isPublicAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 0) return false;
  if (family === 6 && /^(?:0*:)*:?ffff:/i.test(address)) return false;
  return !NOT_PUBLIC.check(address, family === 4 ? 'ipv4' : 'ipv6');
}

export function hostAllowed(host: string, allow: readonly string[]): boolean {
  const name = host.toLowerCase();
  if (net.isIP(name) !== 0) return false;
  return allow.some(entry =>
    entry.startsWith('.') ? name.endsWith(entry) : name === entry
  );
}

export interface EgressProxyOptions {
  readonly allow: readonly string[];
  readonly port: number;
  readonly host: string;
  readonly log?: ((line: string) => void) | undefined;
  readonly ports?: readonly number[] | undefined;
  readonly lookup?: ((host: string) => Promise<readonly string[]>) | undefined;
  readonly reachable?: ((address: string) => boolean) | undefined;
}

export interface EgressProxy {
  readonly port: number;
  close(): Promise<void>;
}

async function addressesOf(host: string): Promise<readonly string[]> {
  const found = await dnsLookup(host, {all: true});
  return found.map(entry => entry.address);
}

function target(
  requested: string | undefined
): {host: string; port: number} | null {
  const match = /^([A-Za-z0-9.-]{1,253}):(\d{1,5})$/.exec(requested ?? '');
  if (match === null) return null;
  const [, host, port] = match;
  return host === undefined ? null : {host, port: Number(port)};
}

export async function startEgressProxy(
  options: EgressProxyOptions
): Promise<EgressProxy> {
  const allow = options.allow.map(entry => entry.toLowerCase());
  if (allow.length === 0) {
    throw new LilCaddieError('The proxy was given no host to allow.', {
      code: 'E_INVALID_INPUT',
      hint: 'A sandbox that should reach nothing is started with --network none.',
    });
  }
  const ports = options.ports ?? [HTTPS_PORT];
  const lookup = options.lookup ?? addressesOf;
  const reachable = options.reachable ?? isPublicAddress;
  const said = new Set<string>();
  const refusal = (what: string, why: string): string => {
    if (!said.has(what) && said.size < MAX_REFUSALS_SAID) {
      said.add(what);
      options.log?.(`lilcaddie proxy: refused ${what}: ${why}`);
    }
    return why;
  };
  const tunnels = new Set<Duplex>();
  const callers = new Set<Duplex>();

  const refuse = (socket: Duplex, status: string, why: string): void => {
    const body = `${why}\n`;
    socket.resume();
    socket.end(
      `HTTP/1.1 ${status}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: ${Buffer.byteLength(body)}\r\nConnection: close\r\n\r\n${body}`
    );
  };

  const connect = async (
    request: http.IncomingMessage,
    client: Duplex,
    head: Buffer
  ): Promise<void> => {
    const wanted = target(request.url);
    if (wanted === null) {
      refuse(client, '400 Bad Request', 'Ask for a host and a port.');
      return;
    }
    const {host, port} = wanted;
    const what = `${host}:${port}`;
    if (!ports.includes(port)) {
      refuse(
        client,
        '403 Forbidden',
        refusal(what, `only port ${ports.join(', ')} is passed on.`)
      );
      return;
    }
    if (!hostAllowed(host, allow)) {
      refuse(
        client,
        '403 Forbidden',
        refusal(
          what,
          'this host is not on the sandbox’s list. The person running the sandbox adds one with --allow-host.'
        )
      );
      return;
    }
    if (tunnels.size >= MAX_TUNNELS) {
      refuse(
        client,
        '503 Service Unavailable',
        `${MAX_TUNNELS} connections are open already.`
      );
      return;
    }
    let addresses: readonly string[];
    try {
      addresses = await lookup(host);
    } catch (error) {
      refuse(
        client,
        '502 Bad Gateway',
        refusal(what, `its address was not found (${errorChain(error)}).`)
      );
      return;
    }
    const [address] = addresses;
    if (address === undefined || !addresses.every(reachable)) {
      refuse(
        client,
        '403 Forbidden',
        refusal(
          what,
          'its name leads to an address that is not on the public internet.'
        )
      );
      return;
    }
    const upstream = net.connect({host: address, port});
    tunnels.add(client);
    const done = (): void => {
      tunnels.delete(client);
      upstream.destroy();
      client.destroy();
    };
    upstream.setTimeout(CONNECT_TIMEOUT_MS, done);
    upstream.once('error', error => {
      if (upstream.connecting || !client.writableEnded) {
        refusal(what, `it could not be reached (${errorChain(error)}).`);
      }
      done();
    });
    client.once('error', done);
    client.once('close', done);
    upstream.once('close', done);
    upstream.once('connect', () => {
      upstream.setTimeout(IDLE_TUNNEL_MS, done);
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
      if (head.length > 0) upstream.write(head);
      upstream.pipe(client);
      client.pipe(upstream);
    });
  };

  const server = http.createServer((_request, response) => {
    const body =
      'This proxy passes on HTTPS only, to the hosts on the sandbox’s list.\n';
    response.writeHead(403, {
      'content-type': 'text/plain; charset=utf-8',
      'content-length': Buffer.byteLength(body),
      connection: 'close',
    });
    response.end(body);
  });
  server.headersTimeout = HEADERS_TIMEOUT_MS;
  server.on('connect', (request, client: Duplex, head: Buffer) => {
    callers.add(client);
    client.once('close', () => callers.delete(client));
    client.on('error', () => {
      // A caller that went away: its connection is closed, which is all
      // there is to do about it.
    });
    void connect(request, client, head).catch((error: unknown) => {
      options.log?.(`lilcaddie proxy: a request failed: ${errorChain(error)}`);
      client.destroy();
    });
  });

  try {
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(options.port, options.host, () => {
        server.off('error', reject);
        resolve();
      });
    });
  } catch (error) {
    throw new LilCaddieError(
      `The proxy could not listen on port ${options.port}: ${errorChain(error)}`,
      {
        code: 'E_STORE',
        hint: 'Something else has the port. Stop it, or start the sandbox again.',
        cause: error,
      }
    );
  }
  const listening = server.address();
  let closed = false;
  return {
    port:
      typeof listening === 'object' && listening !== null
        ? listening.port
        : options.port,
    close: async () => {
      if (closed) return;
      closed = true;
      for (const caller of callers) caller.destroy();
      await new Promise<void>(resolve => {
        server.close(() => {
          resolve();
        });
        server.closeAllConnections();
      });
    },
  };
}
