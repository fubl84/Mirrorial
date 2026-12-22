// The CPU time of some work in ms, the best of three runs. The clock would also count the time in which other programs had
// the processor, so tests that measured with it failed on a busy machine.
const cpuTimeOf = (work) => Math.min(...Array.from({ length: 3 }, () => {
  const before = process.cpuUsage();
  work();
  const { user, system } = process.cpuUsage(before);
  return (user + system) / 1000;
}));

module.exports = { cpuTimeOf };
