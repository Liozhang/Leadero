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

declare module 'pako' {
  export function inflate(data: Uint8Array, options?: { raw?: boolean }): Uint8Array;
  export function deflate(data: Uint8Array, options?: { level?: number }): Uint8Array;
}
