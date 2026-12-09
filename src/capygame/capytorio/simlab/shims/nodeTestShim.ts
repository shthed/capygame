/**
 * Browser shim for `node:test` used when dynamically importing real Capytorio
 * `*.test.ts` suites inside the in-game Sim Lab runner.
 *
 * Instead of executing tests immediately on module evaluation, `test()` / `describe()` /
 * `it()` register structured test definitions into the active suite collector so Sim Lab
 * can list, filter, verify, and visually replay any test on demand.
 */

export interface SimLabTestContext {
  readonly name: string;
  skip: (reason?: string) => void;
  todo: (reason?: string) => void;
  diagnostic: (message: string) => void;
  test: (
    name: string,
    optionsOrFn?: SimLabTestOptions | SimLabTestFn,
    maybeFn?: SimLabTestFn
  ) => Promise<void>;
}

export interface SimLabTestOptions {
  skip?: boolean | string;
  todo?: boolean | string;
  only?: boolean;
  timeout?: number;
  concurrency?: boolean | number;
}

export type SimLabTestFn = (t: SimLabTestContext) => void | Promise<void>;

export interface RegisteredSimLabTest {
  id: string;
  slug: string;
  suiteId: string;
  name: string;
  fn: SimLabTestFn;
  skipReason?: string;
  beforeEachFns: Array<() => void | Promise<void>>;
  afterEachFns: Array<() => void | Promise<void>>;
}

export class SimLabExplicitSkipError extends Error {
  public readonly isSimLabExplicitSkip = true;

  constructor(reason?: string) {
    super(reason || 'Skipped');
    this.name = 'SimLabExplicitSkipError';
  }
}

export function isSimLabExplicitSkipError(err: unknown): err is SimLabExplicitSkipError {
  return (
    err instanceof SimLabExplicitSkipError ||
    (typeof err === 'object' &&
      err !== null &&
      (err as { isSimLabExplicitSkip?: unknown }).isSimLabExplicitSkip === true)
  );
}

interface DescribeFrame {
  name: string;
  skipReason?: string;
  beforeEachFns: Array<() => void | Promise<void>>;
  afterEachFns: Array<() => void | Promise<void>>;
}

const suiteRegistry = new Map<string, RegisteredSimLabTest[]>();
let activeSuiteId = '__default__';
const describeStack: DescribeFrame[] = [];

export function slugifySimLabTestName(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return slug || 'test';
}

export function beginSimLabSuiteCollection(suiteId: string): void {
  activeSuiteId = suiteId;
  describeStack.length = 0;
  suiteRegistry.set(suiteId, []);
}

export function endSimLabSuiteCollection(): void {
  describeStack.length = 0;
  activeSuiteId = '__default__';
}

export function getRegisteredSimLabTests(suiteId: string): RegisteredSimLabTest[] {
  return suiteRegistry.get(suiteId) ?? [];
}

export function clearRegisteredSimLabTests(suiteId?: string): void {
  if (suiteId) {
    suiteRegistry.delete(suiteId);
  } else {
    suiteRegistry.clear();
  }
}

function parseTestArgs(
  optionsOrFn?: SimLabTestOptions | SimLabTestFn,
  maybeFn?: SimLabTestFn
): { options: SimLabTestOptions; fn: SimLabTestFn } {
  if (typeof optionsOrFn === 'function') {
    return { options: {}, fn: optionsOrFn };
  }
  return {
    options: optionsOrFn ?? {},
    fn: maybeFn ?? (() => {}),
  };
}

function registerCase(
  rawName: string,
  optionsOrFn?: SimLabTestOptions | SimLabTestFn,
  maybeFn?: SimLabTestFn,
  forceSkipReason?: string
): void {
  const { options, fn } = parseTestArgs(optionsOrFn, maybeFn);
  const suiteId = activeSuiteId;
  let list = suiteRegistry.get(suiteId);
  if (!list) {
    list = [];
    suiteRegistry.set(suiteId, list);
  }

  const prefix = describeStack.map((f) => f.name).filter(Boolean);
  const fullName = prefix.length > 0 ? `${prefix.join(' > ')} > ${rawName}` : rawName;
  const inheritedSkip = describeStack.find((f) => f.skipReason)?.skipReason;
  const optSkip =
    typeof options.skip === 'string'
      ? options.skip
      : options.skip === true
        ? 'Skipped'
        : typeof options.todo === 'string'
          ? options.todo
          : options.todo === true
            ? 'Todo'
            : undefined;
  const skipReason = forceSkipReason ?? optSkip ?? inheritedSkip;

  const baseSlug = slugifySimLabTestName(fullName);
  const existingCount = list.filter((t) => t.slug === baseSlug || t.slug.startsWith(`${baseSlug}-`)).length;
  const slug = existingCount === 0 ? baseSlug : `${baseSlug}-${existingCount + 1}`;

  const beforeEachFns: Array<() => void | Promise<void>> = [];
  const afterEachFns: Array<() => void | Promise<void>> = [];
  for (const frame of describeStack) {
    beforeEachFns.push(...frame.beforeEachFns);
    afterEachFns.push(...frame.afterEachFns);
  }

  list.push({
    id: `${suiteId}::${slug}`,
    slug,
    suiteId,
    name: fullName,
    fn,
    skipReason,
    beforeEachFns,
    afterEachFns,
  });
}

function registerDescribe(
  name: string,
  optionsOrFn?: SimLabTestOptions | (() => void),
  maybeFn?: () => void,
  forceSkipReason?: string
): void {
  const options = typeof optionsOrFn === 'function' ? {} : (optionsOrFn ?? {});
  const body = typeof optionsOrFn === 'function' ? optionsOrFn : maybeFn;
  const optSkip =
    typeof options.skip === 'string'
      ? options.skip
      : options.skip === true
        ? 'Skipped'
        : undefined;
  const frame: DescribeFrame = {
    name,
    skipReason: forceSkipReason ?? optSkip,
    beforeEachFns: [],
    afterEachFns: [],
  };
  describeStack.push(frame);
  try {
    if (typeof body === 'function') {
      body();
    }
  } finally {
    describeStack.pop();
  }
}

export function createSimLabTestContext(
  name: string,
  onDiagnostic?: (msg: string) => void
): SimLabTestContext {
  const ctx: SimLabTestContext = {
    name,
    skip(reason?: string) {
      throw new SimLabExplicitSkipError(reason);
    },
    todo(reason?: string) {
      throw new SimLabExplicitSkipError(reason || 'Todo');
    },
    diagnostic(message: string) {
      onDiagnostic?.(message);
    },
    async test(
      subName: string,
      optionsOrFn?: SimLabTestOptions | SimLabTestFn,
      maybeFn?: SimLabTestFn
    ): Promise<void> {
      const { options, fn } = parseTestArgs(optionsOrFn, maybeFn);
      if (options.skip || options.todo) return;
      const subCtx = createSimLabTestContext(`${name} > ${subName}`, onDiagnostic);
      try {
        await fn(subCtx);
      } catch (err) {
        if (isSimLabExplicitSkipError(err)) return;
        throw err;
      }
    },
  };
  return ctx;
}

export function beforeEach(fn: () => void | Promise<void>): void {
  const top = describeStack[describeStack.length - 1];
  if (top) {
    top.beforeEachFns.push(fn);
  }
}

export function afterEach(fn: () => void | Promise<void>): void {
  const top = describeStack[describeStack.length - 1];
  if (top) {
    top.afterEachFns.push(fn);
  }
}

export function before(_fn: () => void | Promise<void>): void {
  // No-op hook placeholder for compatibility
}

export function after(_fn: () => void | Promise<void>): void {
  // No-op hook placeholder for compatibility
}

interface TestCallable {
  (name: string, optionsOrFn?: SimLabTestOptions | SimLabTestFn, maybeFn?: SimLabTestFn): void;
  skip: (name: string, optionsOrFn?: SimLabTestOptions | SimLabTestFn, maybeFn?: SimLabTestFn) => void;
  todo: (name: string, optionsOrFn?: SimLabTestOptions | SimLabTestFn, maybeFn?: SimLabTestFn) => void;
  only: (name: string, optionsOrFn?: SimLabTestOptions | SimLabTestFn, maybeFn?: SimLabTestFn) => void;
}

const testCallable = ((
  name: string,
  optionsOrFn?: SimLabTestOptions | SimLabTestFn,
  maybeFn?: SimLabTestFn
) => {
  registerCase(name, optionsOrFn, maybeFn);
}) as TestCallable;

testCallable.skip = (name, optionsOrFn, maybeFn) => {
  registerCase(name, optionsOrFn, maybeFn, 'Skipped');
};
testCallable.todo = (name, optionsOrFn, maybeFn) => {
  registerCase(name, optionsOrFn, maybeFn, 'Todo');
};
testCallable.only = (name, optionsOrFn, maybeFn) => {
  registerCase(name, optionsOrFn, maybeFn);
};

interface DescribeCallable {
  (name: string, optionsOrFn?: SimLabTestOptions | (() => void), maybeFn?: () => void): void;
  skip: (name: string, optionsOrFn?: SimLabTestOptions | (() => void), maybeFn?: () => void) => void;
  only: (name: string, optionsOrFn?: SimLabTestOptions | (() => void), maybeFn?: () => void) => void;
}

const describeCallable = ((
  name: string,
  optionsOrFn?: SimLabTestOptions | (() => void),
  maybeFn?: () => void
) => {
  registerDescribe(name, optionsOrFn, maybeFn);
}) as DescribeCallable;

describeCallable.skip = (name, optionsOrFn, maybeFn) => {
  registerDescribe(name, optionsOrFn, maybeFn, 'Skipped');
};
describeCallable.only = (name, optionsOrFn, maybeFn) => {
  registerDescribe(name, optionsOrFn, maybeFn);
};

export const test = testCallable;
export const it = testCallable;
export const describe = describeCallable;
export const suite = describeCallable;
export default testCallable;
