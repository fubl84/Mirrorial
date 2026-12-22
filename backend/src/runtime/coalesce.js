// Runs an async task so that it never overlaps with itself, without losing a request:
//   - nothing running            -> the task starts at once
//   - something running          -> exactly ONE follow-up run is queued; every request that arrives meanwhile
//                                   joins it and waits for that follow-up
// The follow-up exists because a request that arrives mid-run may have newer inputs (a calendar that was
// just saved, a household that just changed) which the running task has already read.
//
//   const runner = createCoalescedRunner(async () => buildSomething());
//   await runner.request();                          // waits for a run that started after this call
//   runner.trigger();                                // fire and forget, never throws, never waits

const createCoalescedRunner = (task, { onError = () => {} } = {}) => {
  let running = false;
  let queued = null; // who waits for the follow-up run

  const loop = async (firstWaiters) => {
    let waiters = firstWaiters;
    while (waiters) {
      try {
        const value = await task();
        waiters.forEach(({ resolve }) => resolve(value));
      } catch (error) {
        waiters.forEach(({ reject }) => reject(error));
      }
      // No await between taking the queue and clearing `running`: a request can never fall into the gap.
      waiters = queued;
      queued = null;
    }
    running = false;
  };

  const request = () => new Promise((resolve, reject) => {
    const waiter = { resolve, reject };
    if (running) {
      queued = [...(queued ?? []), waiter];
      return;
    }
    running = true;
    loop([waiter]);
  });

  // For callers that only want it to happen: failures go to onError, nobody waits.
  const trigger = () => {
    request().catch(onError);
  };

  return { request, trigger };
};

module.exports = { createCoalescedRunner };
