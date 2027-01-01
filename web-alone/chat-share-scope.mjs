// Guard asynchronous device APIs against account/family changes and route exits.
// This module has no storage or network access.
export function createShareScope() {
  let revision = 0;
  return {
    capture() { return revision; },
    invalidate() { revision += 1; },
    isCurrent(ticket) { return Number.isSafeInteger(ticket) && ticket === revision; }
  };
}
