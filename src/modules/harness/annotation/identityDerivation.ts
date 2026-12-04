const COMMENT_UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function isCommentUuid(value: unknown): value is string {
  return typeof value === "string" && COMMENT_UUID_PATTERN.test(value);
}

function cyrb128(input: string): [number, number, number, number] {
  let h1 = 1779033703;
  let h2 = 3144134277;
  let h3 = 1013904242;
  let h4 = 2773480762;
  for (let index = 0; index < input.length; index += 1) {
    const code = input.charCodeAt(index);
    h1 = h2 ^ Math.imul(h1 ^ code, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ code, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ code, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ code, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  return [
    (h1 ^ h2 ^ h3 ^ h4) >>> 0,
    (h2 ^ h1) >>> 0,
    (h3 ^ h1) >>> 0,
    (h4 ^ h1) >>> 0,
  ];
}

function hex(value: number): string {
  return (value >>> 0).toString(16).padStart(8, "0");
}

/**
 * Deterministic comment identity for one structural anchor.
 *
 * The same (namespace, anchor, salt) always yields the same UUID so a
 * regenerated page keeps existing Open Design comments anchored, while a new
 * anchor always yields a new identity.
 */
export function deriveAnchorUuid(
  namespace: string,
  anchor: string,
  salt = 0,
): string {
  const [a, b, c, d] = cyrb128(`${namespace}\n${anchor}\n${salt}`);
  const part1 = hex(a);
  const part2 = hex(b).slice(0, 4);
  const part3 = `5${hex(c).slice(1, 4)}`;
  const variantNibble = Number.parseInt(hex(d).slice(0, 1), 16) % 4;
  const part4 = `${"89ab"[variantNibble]}${hex(d).slice(1, 4)}`;
  const part5 = `${hex(c).slice(4, 8)}${hex(d).slice(0, 8)}`;
  return `${part1}-${part2}-${part3}-${part4}-${part5}`;
}
