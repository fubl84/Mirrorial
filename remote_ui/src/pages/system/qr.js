// The code that a phone scans, "Add a phone or tablet" and "Notes from outside". It is a QR code of the levels that these addresses
// need: bytes, versions 1 to 13, and error correction M, so it is read from a screen with reflections too.
// The rules are ISO/IEC 18004. test/qr.test.js holds the result to codes that other programs have read.

//   blocks  how many blocks the text is split into, check: how many bytes of each are for the correction
//   marks   where the small squares are, beside the one near the lower right corner
const VERSIONS = [
  { bytes: 26, blocks: 1, check: 10, marks: [] },
  { bytes: 44, blocks: 1, check: 16, marks: [6, 18] },
  { bytes: 70, blocks: 1, check: 26, marks: [6, 22] },
  { bytes: 100, blocks: 2, check: 18, marks: [6, 26] },
  { bytes: 134, blocks: 2, check: 24, marks: [6, 30] },
  { bytes: 172, blocks: 4, check: 16, marks: [6, 34] },
  { bytes: 196, blocks: 4, check: 18, marks: [6, 22, 38] },
  { bytes: 242, blocks: 4, check: 22, marks: [6, 24, 42] },
  { bytes: 292, blocks: 5, check: 22, marks: [6, 26, 46] },
  { bytes: 346, blocks: 5, check: 26, marks: [6, 28, 50] },
  { bytes: 404, blocks: 5, check: 30, marks: [6, 30, 54] },
  { bytes: 466, blocks: 8, check: 22, marks: [6, 32, 58] },
  { bytes: 532, blocks: 9, check: 22, marks: [6, 34, 62] },
];
const roomIn = ({ bytes, blocks, check }) => bytes - blocks * check;
const lengthBits = (version) => (version < 10 ? 8 : 16);

const range = (length) => Array.from({ length }, (_, index) => index);
const bitsOf = (value, length) => range(length).map((index) => (value >> (length - 1 - index)) & 1);

// Multiplication in the field with 256 numbers.
const times = (x, y) => range(8).reduce((sum, index) => ((sum << 1) ^ ((sum >> 7) * 0x11d)) ^ (((y >> (7 - index)) & 1) * x), 0);
const divisorOf = (degree) => {
  let root = 1;
  return range(degree).reduce((result) => {
    const next = result.map((value, index) => times(value, root) ^ (result[index + 1] ?? 0));
    root = times(root, 2);
    return next;
  }, [...Array(degree - 1).fill(0), 1]);
};
const checkOf = (data, divisor) => data.reduce((rest, byte) => {
  const factor = byte ^ rest[0];
  return [...rest.slice(1), 0].map((value, index) => value ^ times(divisor[index], factor));
}, divisor.map(() => 0));

const bytesFor = (text, version, spec) => {
  const room = roomIn(spec);
  const bits = [0, 1, 0, 0, ...bitsOf(text.length, lengthBits(version)), ...[...text].flatMap((byte) => bitsOf(byte, 8))];
  bits.push(...Array(Math.min(4, room * 8 - bits.length)).fill(0));
  bits.push(...Array((8 - (bits.length % 8)) % 8).fill(0));
  const bytes = range(bits.length / 8).map((index) => parseInt(bits.slice(index * 8, index * 8 + 8).join(''), 2));
  return [...bytes, ...range(room - bytes.length).map((index) => (index % 2 ? 0x11 : 0xec))];
};

// The blocks one after the other, always one byte of each.
const mixed = (data, { bytes, blocks, check }) => {
  const divisor = divisorOf(check);
  const isLong = (index) => index >= blocks - (bytes % blocks);
  let from = 0;
  const parts = range(blocks).map((index) => {
    const part = data.slice(from, from + Math.floor(bytes / blocks) - check + (isLong(index) ? 1 : 0));
    from += part.length;
    return part;
  });
  const inTurns = (lists) => range(Math.max(...lists.map(({ length }) => length))).flatMap((index) => lists.map((list) => list[index]).filter((byte) => byte !== undefined));
  return [...inTurns(parts), ...inTurns(parts.map((part) => checkOf(part, divisor)))];
};

const MASKS = [
  (x, y) => (x + y) % 2, (x, y) => y % 2, (x) => x % 3, (x, y) => (x + y) % 3,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3),
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2,
];

const withCheck = (value, length, generator) => {
  const rest = range(length).reduce((sum) => (sum << 1) ^ ((sum >> (length - 1)) * generator), value);
  return (value << length) | rest;
};

// The squares that every code of this size has. `null` is where the text goes.
const frameOf = (version, { marks }, mask) => {
  const size = 17 + version * 4;
  const grid = range(size).map(() => Array(size).fill(null));
  const set = (x, y, isDark) => { if (x >= 0 && y >= 0 && x < size && y < size) grid[y][x] = Boolean(isDark); };
  const square = (centerX, centerY, reach, isDark) => {
    range(reach * 2 + 1).forEach((row) => range(reach * 2 + 1).forEach((column) => {
      const [dx, dy] = [column - reach, row - reach];
      set(centerX + dx, centerY + dy, isDark(Math.max(Math.abs(dx), Math.abs(dy))));
    }));
  };
  range(size).forEach((index) => {
    set(6, index, index % 2 === 0);
    set(index, 6, index % 2 === 0);
  });
  [[3, 3], [size - 4, 3], [3, size - 4]].forEach(([x, y]) => square(x, y, 4, (distance) => distance !== 2 && distance !== 4));
  const last = marks.length - 1;
  marks.forEach((x, column) => marks.forEach((y, row) => {
    const isInCorner = (column === 0 && row === 0) || (column === 0 && row === last) || (column === last && row === 0);
    if (!isInCorner) square(x, y, 2, (distance) => distance !== 1);
  }));
  // Level M is 00, so these five bits are the mask alone.
  const format = withCheck(mask, 10, 0x537) ^ 0x5412;
  range(15).forEach((index) => {
    const bit = (format >> index) & 1;
    const nearCorner = index < 6 ? index : index + 1; // the line of the pattern is left out
    if (index < 8) {
      set(8, nearCorner, bit);
      set(size - 1 - index, 8, bit);
    } else {
      set(index === 8 ? 7 : 14 - index, 8, bit);
      set(8, size - 15 + index, bit);
    }
  });
  set(8, size - 8, true);
  if (version >= 7) {
    const number = withCheck(version, 12, 0x1f25);
    range(18).forEach((index) => {
      const [far, near] = [size - 11 + (index % 3), Math.floor(index / 3)];
      set(far, near, (number >> index) & 1);
      set(near, far, (number >> index) & 1);
    });
  }
  return grid;
};

// From the lower right corner in pairs of columns, up and down in turns.
const fill = (grid, bytes, mask) => {
  const bits = bytes.flatMap((byte) => bitsOf(byte, 8));
  const { length: size } = grid;
  let next = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < size; step += 1) {
      const y = ((right + 1) & 2) === 0 ? size - 1 - step : step;
      for (const x of [right, right - 1]) {
        if (grid[y][x] === null) {
          grid[y][x] = Boolean((bits[next] ?? 0) ^ (MASKS[mask](x, y) === 0 ? 1 : 0));
          next += 1;
        }
      }
    }
  }
  return grid;
};

// How hard it is to read: long lines, blocks, what looks like a corner, and too much of one colour.
const LIKE_A_CORNER = ['10111010000', '00001011101'];
const penaltyOf = (grid) => {
  const { length: size } = grid;
  const lines = [...grid, ...range(size).map((x) => grid.map((row) => row[x]))].map((line) => line.map(Number).join(''));
  const runs = lines.flatMap((line) => line.match(/0{5,}|1{5,}/g) ?? []).reduce((sum, { length }) => sum + length - 2, 0);
  const corners = lines.reduce((sum, line) => sum + LIKE_A_CORNER.reduce((count, wanted) => count + range(size - 10).filter((at) => line.startsWith(wanted, at)).length, 0), 0);
  const blocks = range(size - 1).reduce((sum, y) => sum + range(size - 1).filter((x) => grid[y][x] === grid[y][x + 1] && grid[y][x] === grid[y + 1][x] && grid[y][x] === grid[y + 1][x + 1]).length, 0);
  const dark = grid.flat().filter(Boolean).length / size ** 2;
  return runs + blocks * 3 + corners * 40 + Math.floor(Math.abs(dark - 0.5) * 20) * 10;
};

// -> rows of squares, true is dark. null when the text is too long
export const qrOf = (text) => {
  const bytes = new TextEncoder().encode(text);
  const index = VERSIONS.findIndex((spec, at) => roomIn(spec) * 8 >= 4 + lengthBits(at + 1) + bytes.length * 8);
  if (index < 0) return null;
  const [version, spec] = [index + 1, VERSIONS[index]];
  const content = mixed(bytesFor(bytes, version, spec), spec);
  const codes = MASKS.map((_, mask) => fill(frameOf(version, spec, mask), content, mask));
  const penalties = codes.map(penaltyOf);
  return codes[penalties.indexOf(Math.min(...penalties))];
};
