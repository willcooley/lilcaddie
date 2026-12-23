/** Calls back in a later turn of the page, once what already waits its turn has had it, whatever the test does to its timers. */
export function inAnotherTurn(call: () => void): void {
  const {port1, port2} = new MessageChannel();
  port1.addEventListener('message', () => {
    port1.close();
    call();
  });
  port1.start();
  port2.postMessage(null);
}
