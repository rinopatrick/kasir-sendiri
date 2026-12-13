// Test-only clock virtualization for packaged evidence-CLI integration tests.
// It preserves the generator's logical 120-second observation interval without
// making the automated suite spend ten real minutes in sleeps.
const realNow = Date.now.bind(Date);
let virtualNow = realNow() - 10 * 60_000;

Date.now = () => virtualNow;

Atomics.wait = (typedArray, index, value, timeout) => {
  if (typeof timeout === 'number' && Number.isFinite(timeout) && timeout > 0) {
    virtualNow += timeout;
  }
  return 'ok';
};
