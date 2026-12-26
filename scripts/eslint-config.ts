import type { Linter } from 'eslint';

import { defineEslintConfigs } from '@mnaoumov/obsidian-dev-toolkit/linters/eslint-config';
import { defineConfig } from 'eslint/config';

export const configs: Linter.Config[] = defineEslintConfigs({
  customConfigs() {
    return defineConfig(
      {
        rules: {
          'obsidianmd/ui/sentence-case': [
            'error',
            {
              brands: [
                'React',
                'Svelte'
              ]
            }
          ]
        }
      },
      {
        files: ['src/**/*.ts'],
        rules: {
          // The metadata of an exported book comes from the properties other tools already use for it (`src/document-export/book-metadata.ts`).
          'obsidian-dev-toolkit/note-settings-under-plugin-key': ['error', { allowedKeys: ['author', 'authors', 'lang', 'language'] }]
        }
      }
    );
  }
});
