import { defineConfig } from 'vitest/config';

// The first test of a file imports Material and the page cold: on a busy machine that passes 5 s now and then.
export default defineConfig({ test: { testTimeout: 15_000 } });
