// Each process has independent rolling windows for sprite and portrait launches.
// Reserve synchronously just before spawning. Failed attempts still count.
function launchBudget() {
  const starts = [];
  return () => {
    const now = performance.now();
    while (starts.length && starts[0] <= now - 60_000) starts.shift();
    if (starts.length >= 12) return false;
    starts.push(now);
    return true;
  };
}

export const takeDesignSlot = launchBudget();
export const takePortraitSlot = launchBudget();
