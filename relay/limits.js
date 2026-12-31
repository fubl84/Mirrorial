import { BlockList, isIP } from 'node:net';

// How much may come, and from whom. Counted in memory only: no address of a visitor is ever written down.

const MOST_KEYS = 50_000;

// At most `most` in `time` ms for each key.
//   take   (key) -> whether it is still allowed, and counts it
//   sweep  forgets what is over
// When too many different ones come at once, the oldest is forgotten. A flood can then ask a little more, and shuts nobody else out.
export const createCounter = ({ most, time }, now, mostKeys = MOST_KEYS) => {
  const counts = new Map(); // in the order in which they end
  const sweep = () => {
    for (const [key, { ends }] of counts) {
      if (ends > now()) return;
      counts.delete(key);
    }
  };
  const begin = (key) => {
    counts.delete(key); // else it would keep its old place in the order
    if (counts.size >= mostKeys) counts.delete(counts.keys().next().value);
    const count = { sum: 0, ends: now() + time };
    counts.set(key, count);
    return count;
  };
  return {
    sweep,
    take: (key) => {
      const known = counts.get(key);
      const count = known && known.ends > now() ? known : begin(key);
      count.sum += 1;
      return count.sum <= most;
    },
  };
};

const bare = (address = '') => address.trim().replace(/^::ffff:(?=\d+\.)/i, '').replace(/^\[(.*)\](:\d+)?$/, '$1');
const kindOf = (address) => (isIP(address) === 6 ? 'ipv6' : 'ipv4');
const proxiesIn = (list) => {
  const proxies = new BlockList();
  for (const entry of list.split(',').map((each) => each.trim()).filter(Boolean)) {
    const [address, bits] = entry.split('/');
    const kind = isIP(address);
    const most = kind === 6 ? 128 : 32;
    if (!kind || (bits !== undefined && !(/^\d+$/.test(bits) && Number(bits) <= most))) throw new Error(`This is no address and no network: ${entry}`);
    proxies.addSubnet(address, bits === undefined ? most : Number(bits), kindOf(address));
  }
  return proxies;
};

// A home with IPv6 has more addresses than anybody can count, and all of them begin with the same four groups.
const homeOf = (address) => {
  if (isIP(address) !== 6) return address;
  const [head, tail = ''] = address.split('%')[0].split('::');
  const [left, right] = [head, tail].map((part) => part.split(':').filter(Boolean));
  const groups = address.includes('::') ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right] : left;
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, '').toLowerCase()).join(':');
};

// Who is asking. X-Forwarded-For counts only when the connection comes from a proxy of the list, and then it is read from its end: each
// proxy adds there whom it has seen itself, and what stands before that, the visitor can have written.
//   trusted  addresses and networks with commas between them, "127.0.0.1, 172.30.80.0/24"
export const createVisitors = (trusted) => {
  const proxies = proxiesIn(trusted);
  const isProxy = (address) => isIP(address) > 0 && proxies.check(address, kindOf(address));
  return (request) => {
    const seen = `${request.headers['x-forwarded-for'] ?? ''}`.split(',').map(bare).filter(Boolean);
    let address = bare(request.socket.remoteAddress);
    while (isProxy(address) && seen.length) address = seen.pop();
    return homeOf(address);
  };
};
