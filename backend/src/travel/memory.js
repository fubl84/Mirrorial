// The answers of services, each kept until it is due. Whoever wants the same while it is being asked waits for that answer.
// So it does not matter how often the mirror, its picture on a page and the page itself ask. Google charges for every
// question.
//
//   const remember = createMemory(now);
//   await remember(question, ask, lasts)
//     ask     () -> Promise of the answer. A failure is an answer too, otherwise it would be asked again at once
//     lasts   (answer) -> how many ms it counts

const createMemory = (now) => {
  const answers = new Map();
  return (question, ask, lasts) => {
    for (const [key, { dueAt }] of answers) if (dueAt <= now()) answers.delete(key);
    if (!answers.has(question)) {
      const entry = { dueAt: Infinity };
      entry.answer = ask().then((answer) => {
        entry.dueAt = now() + lasts(answer);
        return answer;
      });
      answers.set(question, entry);
    }
    return answers.get(question).answer;
  };
};

module.exports = { createMemory };
