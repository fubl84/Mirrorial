// For a field with a name or an address: a phone changes nothing in it.
export const AS_TYPED = { inputMode: 'url', autoCapitalize: 'none', autoCorrect: 'off', spellCheck: false };

const SETUP = 'https://raw.githubusercontent.com/fubl84/Mirrorial/main/relay/setup.sh';
// Two parts at least, and the last one begins with a letter, so an address made of numbers is none.
const NAME = /^(?=.{4,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z](?:[a-z0-9-]{0,61}[a-z0-9])$/;

// The name of a server, out of what somebody has typed or pasted: "zettel.example.org", or an address with https:// and more behind it.
//   -> '' when there is none
export const serverNameIn = (typed) => {
  const [, name] = /^(?:https?:\/\/)?([\p{L}\p{M}\p{N}.-]+)(?:[/?#]\S*)?$/iu.exec(typed.trim()) ?? [];
  if (!name) return '';
  try {
    const { hostname } = new URL(`https://${name}`); // small letters, and a name with an umlaut as the internet writes it
    return NAME.test(hostname) ? hostname : '';
  } catch {
    return '';
  }
};

// What somebody pastes into a terminal, where it runs with all rights. `name` comes from serverNameIn(), and nothing else may get in here.
export const setupCommandFor = (name) => {
  if (!NAME.test(name)) throw new Error('This is no name of a server.');
  return `curl -fsSL ${SETUP} | sudo bash -s -- ${name}`;
};
