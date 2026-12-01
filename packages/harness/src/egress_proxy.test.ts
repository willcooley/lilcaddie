import * as net from 'node:net';
import {afterEach, describe, expect, it} from 'vitest';

import {isLilCaddieError} from '@lilcaddie/shared';

import {
  hostAllowed,
  isPublicAddress,
  startEgressProxy,
  type EgressProxy,
  type EgressProxyOptions,
} from './egress_proxy.js';

let proxy: EgressProxy | undefined;
let upstream: net.Server | undefined;
let said: string[];

afterEach(async () => {
  await proxy?.close();
  proxy = undefined;
  await new Promise<void>(resolve => {
    if (upstream === undefined) {
      resolve();
      return;
    }
    upstream.close(() => {
      resolve();
    });
  });
  upstream = undefined;
});

async function startUpstream(): Promise<number> {
  const server = net.createServer(socket => {
    socket.on('data', chunk => socket.write(`heard ${chunk.toString()}`));
    socket.on('error', () => {
      // The test ended the connection; nothing to do.
    });
  });
  upstream = server;
  await new Promise<void>(resolve => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  return typeof address === 'object' && address !== null ? address.port : 0;
}

async function start(
  options: Partial<EgressProxyOptions> = {}
): Promise<EgressProxy> {
  said = [];
  proxy = await startEgressProxy({
    allow: ['api.example.com', '.models.example'],
    port: 0,
    host: '127.0.0.1',
    log: line => said.push(line),
    ...options,
  });
  return proxy;
}

function ask(
  started: EgressProxy,
  requestLine: string,
  send?: string
): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({host: '127.0.0.1', port: started.port});
    let heard = '';
    let sent = false;
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      heard += chunk;
      if (send !== undefined && !sent && heard.includes('\r\n\r\n')) {
        sent = true;
        socket.write(send);
      }
      if (send !== undefined && heard.includes(`heard ${send}`)) socket.end();
    });
    socket.on('close', () => {
      resolve(heard);
    });
    socket.on('error', reject);
    socket.write(`${requestLine}\r\nHost: x\r\n\r\n`);
  });
}

describe('hostAllowed', () => {
  it('allows a host named exactly, and every host under a dotted entry', () => {
    const allow = ['api.example.com', '.models.example'];

    expect(hostAllowed('api.example.com', allow)).toBe(true);
    expect(hostAllowed('API.Example.com', allow)).toBe(true);
    expect(hostAllowed('eu.models.example', allow)).toBe(true);
  });

  it('allows nothing else: not a parent, a look-alike, or an address', () => {
    const allow = ['api.example.com', '.models.example', '127.0.0.1'];

    for (const host of [
      'example.com',
      'evil-api.example.com',
      'api.example.com.evil.test',
      'models.example',
      'badmodels.example',
      '127.0.0.1',
      '::1',
    ]) {
      expect([host, hostAllowed(host, allow)]).toEqual([host, false]);
    }
  });
});

describe('isPublicAddress', () => {
  it('is false for this machine, the networks beside it, and what is not an address', () => {
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.65.254',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      '::',
      'fe80::1',
      '::7f00:1',
      '64:ff9b::7f00:1',
      '64:ff9b:1::7f00:1',
      '2002:7f00:1::1',
      '2001:0:4136:e378:8000:63bf:3fff:fdd2',
      '100::1',
      'fec0::1',
      'fd00::1',
      '::ffff:127.0.0.1',
      'localhost',
      '',
    ]) {
      expect([address, isPublicAddress(address)]).toEqual([address, false]);
    }
  });

  it('is true for an address on the internet', () => {
    expect(isPublicAddress('93.184.216.34')).toBe(true);
    expect(isPublicAddress('2606:4700:4700::1111')).toBe(true);
  });
});

describe('the allow-list proxy', () => {
  it('carries bytes to a host on the list, at the address that was checked', async () => {
    const port = await startUpstream();
    const looked: string[] = [];
    const started = await start({
      ports: [port],
      lookup: host => {
        looked.push(host);
        return Promise.resolve(['127.0.0.1']);
      },
      reachable: () => true,
    });

    const heard = await ask(
      started,
      `CONNECT api.example.com:${port} HTTP/1.1`,
      'hello'
    );

    expect(heard).toMatch(/^HTTP\/1\.1 200 /);
    expect(heard).toContain('heard hello');
    expect(looked).toEqual(['api.example.com']);
    expect(said).toEqual([]);
  });

  it('refuses a host that is not on the list, and never looks it up', async () => {
    const looked: string[] = [];
    const started = await start({
      lookup: host => {
        looked.push(host);
        return Promise.resolve(['93.184.216.34']);
      },
    });

    const heard = await ask(started, 'CONNECT evil.test:443 HTTP/1.1');
    await ask(started, 'CONNECT evil.test:443 HTTP/1.1');

    expect(heard).toMatch(/^HTTP\/1\.1 403 /);
    expect(heard).toContain('not on the sandbox’s list');
    expect(looked).toEqual([]);
    expect(said).toHaveLength(1);
    expect(said[0]).toContain('evil.test:443');
  });

  it('refuses a listed host whose name leads to this machine or the local network', async () => {
    const port = await startUpstream();
    for (const addresses of [
      ['127.0.0.1'],
      ['192.168.65.254'],
      ['93.184.216.34', '10.0.0.5'],
      [],
    ]) {
      const started = await start({
        ports: [port],
        lookup: () => Promise.resolve(addresses),
      });

      const heard = await ask(
        started,
        `CONNECT api.example.com:${port} HTTP/1.1`,
        'hello'
      );

      expect([addresses, heard.split('\r\n')[0]]).toEqual([
        addresses,
        'HTTP/1.1 403 Forbidden',
      ]);
      expect(heard).not.toContain('heard hello');
      await started.close();
    }
  });

  it('refuses another port, an address in place of a name, and plain HTTP', async () => {
    const started = await start({
      lookup: () => Promise.resolve(['93.184.216.34']),
    });

    expect(await ask(started, 'CONNECT api.example.com:22 HTTP/1.1')).toMatch(
      /^HTTP\/1\.1 403 /
    );
    expect(await ask(started, 'CONNECT 93.184.216.34:443 HTTP/1.1')).toMatch(
      /^HTTP\/1\.1 403 /
    );
    expect(await ask(started, 'CONNECT nonsense HTTP/1.1')).toMatch(
      /^HTTP\/1\.1 400 /
    );
    expect(await ask(started, 'GET http://api.example.com/ HTTP/1.1')).toMatch(
      /^HTTP\/1\.1 403 /
    );
  });

  it('says so when a listed host cannot be found, and passes nothing on', async () => {
    const started = await start({
      lookup: () => Promise.reject(new Error('ENOTFOUND')),
    });

    const heard = await ask(started, 'CONNECT api.example.com:443 HTTP/1.1');

    expect(heard).toMatch(/^HTTP\/1\.1 502 /);
    expect(said.join('\n')).toContain('ENOTFOUND');
  });

  it('is not started with nothing to allow', async () => {
    await expect(
      startEgressProxy({allow: [], port: 0, host: '127.0.0.1'})
    ).rejects.toSatisfy(
      error => isLilCaddieError(error) && error.code === 'E_INVALID_INPUT'
    );
  });
});
