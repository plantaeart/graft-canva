import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteTesting } from '@testing-library/svelte/vite';
import { defineConfig } from 'vitest/config';

// Component tests: the real `$afe` building blocks (the shim of .afe/afe.ts, written by `afe graft create`) under jsdom.
export default defineConfig({
	plugins: [svelte({ compilerOptions: { runes: true } }), svelteTesting()],
	resolve: {
		alias: { $afe: fileURLToPath(new URL('./.afe/afe.ts', import.meta.url)) },
		// AFE's components and the Graft's must share one Svelte.
		dedupe: ['svelte']
	},
	test: {
		environment: 'jsdom',
		include: ['tests/cmp/*.test.ts'],
		setupFiles: ['tests/cmp/setup.ts'],
		expect: { requireAssertions: true },
		server: { deps: { inline: [/agent-for-everyone/] } }
	}
});
