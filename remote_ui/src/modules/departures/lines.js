// Which lines and directions of a stop somebody has chosen: [{ id, to: [end] }], as in the settings. Without an end it is every
// direction of the line, and without a line it is everything.
//
//   known   what leaves there, as the mirror says it: [{ line, ways: [[end]] }]. A way has the ends of one direction, because
//           some trains end earlier than others
//   A choice stays on the page when it does not leave right now, or when nobody could be asked.

const isOf = (id) => (line) => line.id === id;
const natural = new Intl.Collator('de', { numeric: true });

//   -> [{ id, isChosen, isWhole, ways: [{ ends, isChosen }] }], isWhole: every direction
export const linesOf = (known, chosen) => {
  const ids = [...new Set([...known.map(({ line }) => line), ...chosen.map(({ id }) => id)])].sort(natural.compare);
  return ids.map((id) => {
    const to = chosen.find(isOf(id))?.to;
    const ways = known.find(({ line }) => line === id)?.ways ?? [];
    const others = (to ?? []).filter((end) => !ways.flat().includes(end));
    return {
      id,
      isChosen: Boolean(to),
      isWhole: to?.length === 0,
      ways: [...ways, ...others.map((end) => [end])].map((ends) => ({ ends, isChosen: ends.some((end) => to?.includes(end)) })),
    };
  });
};

export const toggleLine = (chosen, id) => (chosen.some(isOf(id)) ? chosen.filter((line) => line.id !== id) : [...chosen, { id, to: [] }]);

// The last direction that goes leaves the whole line behind.
export const toggleWay = (chosen, id, ends) => chosen.map((line) => {
  if (line.id !== id) return line;
  const rest = line.to.filter((end) => !ends.includes(end));
  return { ...line, to: rest.length < line.to.length ? rest : [...rest, ...ends] };
});

export const wholeLine = (chosen, id) => chosen.map((line) => (line.id === id ? { ...line, to: [] } : line));
