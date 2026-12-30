// Who a note is from, as it stands on the mirror.

const { shortNameOf } = require('../brief/who');

const createWriters = ({ readHousehold }) => {
  const loadPeople = () => import('../settings/people.mjs'); // a module of its own kind, because the page uses the same file
  // -> { id, name, color }, null when nobody with this id lives here. The name is '' when it may not be on the mirror
  const memberOf = async (id) => {
    const { members } = await readHousehold();
    const place = members.findIndex((member) => member.id === id);
    if (place < 0) return null;
    const { colorOf } = await loadPeople();
    return { id, name: members[place].shareInBrief ? shortNameOf(members[place]) : '', color: colorOf(place) };
  };
  return { memberOf };
};

module.exports = { createWriters };
