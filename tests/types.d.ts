/**
 * Test file type declarations
 * Provides typings for test-only dependencies
 */

declare module 'ts-node/esm' {
  import { RegisterOptions } from 'ts-node';
  export function register(options?: RegisterOptions): void;
}

declare module 'mocha' {
  interface MochaOptions {
    ui?: string;
    timeout?: number;
    bail?: boolean;
    reporter?: string;
  }
  class Mocha {
    constructor(options?: MochaOptions);
    addFile(file: string): void;
    run(callback: (failures: number) => void): void;
  }
  export = Mocha;
}

declare module 'glob' {
  export function glob(pattern: string, options?: any): Promise<string[]>;
}
