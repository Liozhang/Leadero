// Global type definitions for tests
import 'mocha';
import 'chai';

declare global {
  const describe: Mocha.DescribeFunction;
  const it: Mocha.TestFunction;
  const before: Mocha.HookFunction;
  const after: Mocha.HookFunction;
  const beforeEach: Mocha.HookFunction;
  const afterEach: Mocha.HookFunction;
}
