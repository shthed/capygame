/**
 * Browser shim for `node:assert` and `node:assert/strict` used by Capytorio
 * `*.test.ts` suites running inside Sim Lab.
 *
 * Every assertion notifies `SimLabObserver` with structured pass/fail telemetry
 * so the live 3D Director HUD can highlight and check off each verification step.
 */

import {
  nextSimLabAssertionIndex,
  notifySimLabAssertion,
} from '../SimLabObserver';

export class AssertionError extends Error {
  public readonly actual: unknown;
  public readonly expected: unknown;
  public readonly operator: string;

  constructor(opts: {
    message?: string;
    actual?: unknown;
    expected?: unknown;
    operator?: string;
  }) {
    const op = opts.operator ?? 'assert';
    const fallback =
      opts.actual !== undefined || opts.expected !== undefined
        ? `${op} failed: actual=${formatPreview(opts.actual)}, expected=${formatPreview(opts.expected)}`
        : `${op} failed`;
    super(opts.message || fallback);
    this.name = 'AssertionError';
    this.actual = opts.actual;
    this.expected = opts.expected;
    this.operator = op;
  }
}

function formatPreview(value: unknown, depth = 0): string {
  if (value === null) return 'null';
  if (value === undefined) return 'undefined';
  if (typeof value === 'string') {
    const clipped = value.length > 64 ? `${value.slice(0, 61)}...` : value;
    return JSON.stringify(clipped);
  }
  const t = typeof value;
  if (t === 'number' || t === 'boolean' || t === 'bigint') return String(value);
  if (t === 'symbol') return value.toString();
  if (t === 'function') return `[Function ${(value as { name?: string }).name || 'anonymous'}]`;
  if (value instanceof RegExp) return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return `${value.name}: ${value.message}`;
  if (depth >= 2) {
    if (Array.isArray(value)) return `Array(${value.length})`;
    if (value instanceof Map) return `Map(${value.size})`;
    if (value instanceof Set) return `Set(${value.size})`;
    return '{...}';
  }
  if (Array.isArray(value)) {
    const slice = value.slice(0, 5).map((v) => formatPreview(v, depth + 1));
    return `[${slice.join(', ')}${value.length > 5 ? `, +${value.length - 5}` : ''}]`;
  }
  if (ArrayBuffer.isView(value)) {
    const arr = value as unknown as { length?: number; constructor?: { name?: string } };
    return `${arr.constructor?.name ?? 'TypedArray'}(${arr.length ?? 0})`;
  }
  if (value instanceof Map) {
    return `Map(${value.size})`;
  }
  if (value instanceof Set) {
    return `Set(${value.size})`;
  }
  try {
    const keys = Object.keys(value as Record<string, unknown>);
    const parts = keys
      .slice(0, 5)
      .map((k) => `${k}: ${formatPreview((value as Record<string, unknown>)[k], depth + 1)}`);
    return `{ ${parts.join(', ')}${keys.length > 5 ? `, +${keys.length - 5}` : ''} }`;
  } catch {
    return String(value);
  }
}

function messageText(msg: unknown, fallback: string): string {
  if (typeof msg === 'string' && msg.trim().length > 0) return msg.trim();
  if (msg instanceof Error && msg.message) return msg.message;
  return fallback;
}

function isDeepStrictEqual(a: unknown, b: unknown, seen?: Map<object, object>): boolean {
  if (Object.is(a, b)) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
    return false;
  }
  const protoA = Object.getPrototypeOf(a);
  const protoB = Object.getPrototypeOf(b);
  if (protoA !== protoB) return false;

  if (a instanceof Date && b instanceof Date) {
    return Object.is(a.getTime(), b.getTime());
  }
  if (a instanceof RegExp && b instanceof RegExp) {
    return a.source === b.source && a.flags === b.flags;
  }

  const visited = seen ?? new Map<object, object>();
  if (visited.get(a) === b) return true;
  visited.set(a, b);

  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!isDeepStrictEqual(a[i], b[i], visited)) return false;
    }
    return true;
  }

  if (ArrayBuffer.isView(a) && ArrayBuffer.isView(b)) {
    const bytesA = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
    const bytesB = new Uint8Array(b.buffer, b.byteOffset, b.byteLength);
    if (bytesA.length !== bytesB.length) return false;
    for (let i = 0; i < bytesA.length; i += 1) {
      if (bytesA[i] !== bytesB[i]) return false;
    }
    return true;
  }

  if (a instanceof Set && b instanceof Set) {
    if (a.size !== b.size) return false;
    for (const val of a) {
      if (!b.has(val)) return false;
    }
    return true;
  }

  if (a instanceof Map && b instanceof Map) {
    if (a.size !== b.size) return false;
    for (const [k, v] of a.entries()) {
      if (!b.has(k) || !isDeepStrictEqual(v, b.get(k), visited)) return false;
    }
    return true;
  }

  const keysA = Object.keys(a as Record<string, unknown>);
  const keysB = Object.keys(b as Record<string, unknown>);
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i += 1) {
    const key = keysA[i];
    if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
    if (
      !isDeepStrictEqual(
        (a as Record<string, unknown>)[key],
        (b as Record<string, unknown>)[key],
        visited
      )
    ) {
      return false;
    }
  }
  return true;
}

function recordAndMaybeThrow(
  op: string,
  passed: boolean,
  msg: string,
  actual?: unknown,
  expected?: unknown,
  customError?: Error
): void {
  const actualPreview = actual !== undefined ? formatPreview(actual) : undefined;
  const expectedPreview = expected !== undefined ? formatPreview(expected) : undefined;
  const err = passed
    ? null
    : customError ??
      new AssertionError({
        message: msg,
        actual,
        expected,
        operator: op,
      });

  notifySimLabAssertion({
    index: nextSimLabAssertionIndex(),
    op,
    message: msg,
    passed,
    actualPreview,
    expectedPreview,
    errorText: err ? err.message : undefined,
  });

  if (err) {
    throw err;
  }
}

export function ok(value: unknown, message?: string | Error): asserts value {
  const passed = Boolean(value);
  const msg = messageText(message, `Expected truthy value (${formatPreview(value)})`);
  recordAndMaybeThrow(
    'ok',
    passed,
    msg,
    value,
    true,
    message instanceof Error ? message : undefined
  );
}

export function strictEqual<T>(
  actual: unknown,
  expected: T,
  message?: string | Error
): asserts actual is T {
  const passed = Object.is(actual, expected);
  const msg = messageText(
    message,
    `Expected ${formatPreview(actual)} === ${formatPreview(expected)}`
  );
  recordAndMaybeThrow(
    'strictEqual',
    passed,
    msg,
    actual,
    expected,
    message instanceof Error ? message : undefined
  );
}

export const equal = strictEqual;

export function notStrictEqual(
  actual: unknown,
  expected: unknown,
  message?: string | Error
): void {
  const passed = !Object.is(actual, expected);
  const msg = messageText(
    message,
    `Expected ${formatPreview(actual)} !== ${formatPreview(expected)}`
  );
  recordAndMaybeThrow(
    'notStrictEqual',
    passed,
    msg,
    actual,
    expected,
    message instanceof Error ? message : undefined
  );
}

export const notEqual = notStrictEqual;

export function deepStrictEqual<T>(
  actual: unknown,
  expected: T,
  message?: string | Error
): asserts actual is T {
  const passed = isDeepStrictEqual(actual, expected);
  const msg = messageText(
    message,
    `Expected deepStrictEqual(${formatPreview(actual)}, ${formatPreview(expected)})`
  );
  recordAndMaybeThrow(
    'deepStrictEqual',
    passed,
    msg,
    actual,
    expected,
    message instanceof Error ? message : undefined
  );
}

export const deepEqual = deepStrictEqual;

export function notDeepStrictEqual(
  actual: unknown,
  expected: unknown,
  message?: string | Error
): void {
  const passed = !isDeepStrictEqual(actual, expected);
  const msg = messageText(
    message,
    `Expected notDeepStrictEqual(${formatPreview(actual)}, ${formatPreview(expected)})`
  );
  recordAndMaybeThrow(
    'notDeepStrictEqual',
    passed,
    msg,
    actual,
    expected,
    message instanceof Error ? message : undefined
  );
}

export const notDeepEqual = notDeepStrictEqual;

export function match(value: string, regExp: RegExp, message?: string | Error): void {
  const passed = typeof value === 'string' && regExp.test(value);
  const msg = messageText(message, `Expected ${formatPreview(value)} to match ${regExp}`);
  recordAndMaybeThrow(
    'match',
    passed,
    msg,
    value,
    regExp,
    message instanceof Error ? message : undefined
  );
}

export function doesNotMatch(value: string, regExp: RegExp, message?: string | Error): void {
  const passed = typeof value === 'string' && !regExp.test(value);
  const msg = messageText(message, `Expected ${formatPreview(value)} not to match ${regExp}`);
  recordAndMaybeThrow(
    'doesNotMatch',
    passed,
    msg,
    value,
    regExp,
    message instanceof Error ? message : undefined
  );
}

function matchesExpectedError(err: unknown, expected?: unknown): boolean {
  if (expected === undefined) return true;
  if (expected instanceof RegExp) {
    const text = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
    return expected.test(text);
  }
  if (typeof expected === 'function') {
    try {
      if (
        (expected as { prototype?: unknown }).prototype &&
        err instanceof (expected as new (...args: unknown[]) => unknown)
      ) {
        return true;
      }
      return Boolean((expected as (e: unknown) => unknown)(err));
    } catch {
      return false;
    }
  }
  if (typeof expected === 'object' && expected !== null && err && typeof err === 'object') {
    for (const [k, v] of Object.entries(expected as Record<string, unknown>)) {
      const actualVal = (err as Record<string, unknown>)[k];
      if (v instanceof RegExp) {
        if (typeof actualVal !== 'string' || !v.test(actualVal)) return false;
      } else if (!Object.is(actualVal, v)) {
        return false;
      }
    }
    return true;
  }
  return true;
}

export function throws(
  fn: () => unknown,
  error?: unknown,
  message?: string | Error
): void {
  let caught: unknown;
  let threw = false;
  try {
    fn();
  } catch (err) {
    threw = true;
    caught = err;
  }
  const expected = typeof error === 'string' && message === undefined ? undefined : error;
  const msgArg = typeof error === 'string' && message === undefined ? error : message;
  const passed = threw && matchesExpectedError(caught, expected);
  const msg = messageText(
    msgArg,
    threw ? `Unexpected error thrown: ${formatPreview(caught)}` : 'Expected function to throw'
  );
  recordAndMaybeThrow('throws', passed, msg, caught, expected);
}

export function doesNotThrow(
  fn: () => unknown,
  _error?: unknown,
  message?: string | Error
): void {
  let caught: unknown;
  let threw = false;
  try {
    fn();
  } catch (err) {
    threw = true;
    caught = err;
  }
  const msg = messageText(
    message,
    threw ? `Expected not to throw, got: ${formatPreview(caught)}` : 'Did not throw'
  );
  recordAndMaybeThrow('doesNotThrow', !threw, msg, caught, undefined);
}

export async function rejects(
  asyncFn: Promise<unknown> | (() => Promise<unknown>),
  error?: unknown,
  message?: string | Error
): Promise<void> {
  let caught: unknown;
  let rejected = false;
  try {
    await (typeof asyncFn === 'function' ? asyncFn() : asyncFn);
  } catch (err) {
    rejected = true;
    caught = err;
  }
  const expected = typeof error === 'string' && message === undefined ? undefined : error;
  const msgArg = typeof error === 'string' && message === undefined ? error : message;
  const passed = rejected && matchesExpectedError(caught, expected);
  const msg = messageText(
    msgArg,
    rejected ? `Unexpected rejection: ${formatPreview(caught)}` : 'Expected promise to reject'
  );
  recordAndMaybeThrow('rejects', passed, msg, caught, expected);
}

export async function doesNotReject(
  asyncFn: Promise<unknown> | (() => Promise<unknown>),
  _error?: unknown,
  message?: string | Error
): Promise<void> {
  let caught: unknown;
  let rejected = false;
  try {
    await (typeof asyncFn === 'function' ? asyncFn() : asyncFn);
  } catch (err) {
    rejected = true;
    caught = err;
  }
  const msg = messageText(
    message,
    rejected ? `Expected not to reject, got: ${formatPreview(caught)}` : 'Resolved cleanly'
  );
  recordAndMaybeThrow('doesNotReject', !rejected, msg, caught, undefined);
}

export function fail(message?: string | Error): never {
  const msg = messageText(message, 'assert.fail() called');
  recordAndMaybeThrow(
    'fail',
    false,
    msg,
    undefined,
    undefined,
    message instanceof Error ? message : undefined
  );
  throw new AssertionError({ message: msg, operator: 'fail' });
}

export function ifError(value: unknown): void {
  const passed = value === null || value === undefined;
  recordAndMaybeThrow(
    'ifError',
    passed,
    passed ? 'No error' : `Unexpected error: ${formatPreview(value)}`,
    value,
    null
  );
}

type AssertCallable = ((value: unknown, message?: string | Error) => asserts value) & {
  AssertionError: typeof AssertionError;
  ok: typeof ok;
  equal: typeof equal;
  strictEqual: typeof strictEqual;
  notEqual: typeof notEqual;
  notStrictEqual: typeof notStrictEqual;
  deepEqual: typeof deepEqual;
  deepStrictEqual: typeof deepStrictEqual;
  notDeepEqual: typeof notDeepEqual;
  notDeepStrictEqual: typeof notDeepStrictEqual;
  match: typeof match;
  doesNotMatch: typeof doesNotMatch;
  throws: typeof throws;
  doesNotThrow: typeof doesNotThrow;
  rejects: typeof rejects;
  doesNotReject: typeof doesNotReject;
  fail: typeof fail;
  ifError: typeof ifError;
  strict?: AssertCallable;
};

const assertFn = ((value: unknown, message?: string | Error): asserts value => {
  ok(value, message);
}) as AssertCallable;

assertFn.AssertionError = AssertionError;
assertFn.ok = ok;
assertFn.equal = equal;
assertFn.strictEqual = strictEqual;
assertFn.notEqual = notEqual;
assertFn.notStrictEqual = notStrictEqual;
assertFn.deepEqual = deepEqual;
assertFn.deepStrictEqual = deepStrictEqual;
assertFn.notDeepEqual = notDeepEqual;
assertFn.notDeepStrictEqual = notDeepStrictEqual;
assertFn.match = match;
assertFn.doesNotMatch = doesNotMatch;
assertFn.throws = throws;
assertFn.doesNotThrow = doesNotThrow;
assertFn.rejects = rejects;
assertFn.doesNotReject = doesNotReject;
assertFn.fail = fail;
assertFn.ifError = ifError;
assertFn.strict = assertFn;

export const strict = assertFn;
export default assertFn;
