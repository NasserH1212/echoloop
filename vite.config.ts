import { readFile } from 'node:fs/promises';
import { defineConfig } from 'vite';

export default defineConfig({
  base: '/echoloop/',
  plugins: [
    {
      name: 'publish-license-notices',
      apply: 'build',
      async generateBundle() {
        for (const fileName of ['LICENSE', 'THIRD_PARTY_LICENSES.md']) {
          const source = await readFile(
            new URL(fileName, import.meta.url),
            'utf8',
          );
          this.emitFile({ type: 'asset', fileName, source });
        }
      },
    },
  ],
});
