// Runs one piece of work after the other, in the order in which they were asked for. For reading a file, changing it and
// writing it back: two that overlap would undo each other. Work that fails does not stop the next one.
//
//   const inTurn = createQueue();
//   const saved = await inTurn(async () => write(change(await read())));

const createQueue = () => {
  let last = Promise.resolve();
  return (work) => {
    const result = last.then(work);
    last = result.catch(() => {});
    return result;
  };
};

module.exports = { createQueue };
