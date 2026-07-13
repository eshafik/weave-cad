import js from '@eslint/js';
import tseslint from 'typescript-eslint';

/**
 * The layering rule from docs/ARCHITECTURE.md §1 is enforced here, not by
 * discipline:
 *
 *   engine     <- imports nothing of ours, and touches no browser API
 *   animation  <- may import engine
 *   render     <- may import engine
 *   studio     <- may import all of them
 *
 * This is done with no-restricted-imports on the package SPECIFIERS rather than
 * a path-based boundary plugin, because the packages are referred to by their
 * workspace names ('@textile/engine'), and a resolver that fails to resolve one
 * silently enforces nothing. A rule that cannot fail is not a rule -- there is a
 * probe for this in the test suite.
 */
export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', '**/*.config.js', '**/*.config.ts'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,

  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
    },
  },

  {
    // The Fabric Engine is the product's brain and must stay pure: no rendering,
    // no animation, no DOM. It has to run identically in a Worker, in Node, and
    // in a test.
    files: ['packages/engine/**/*.ts'],
    ignores: ['packages/engine/tests/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@textile/render', '@textile/animation', '@textile/studio', 'react*'],
              message:
                'The engine may not depend on rendering, animation or UI. See ARCHITECTURE.md §1.',
            },
          ],
        },
      ],
      'no-restricted-globals': [
        'error',
        { name: 'window', message: 'The engine must not touch the DOM: it runs in Workers.' },
        { name: 'document', message: 'The engine must not touch the DOM: it runs in Workers.' },
        { name: 'navigator', message: 'The engine must not touch the DOM: it runs in Workers.' },
      ],
    },
  },

  {
    // The renderer may read the engine, but must never drive the animation or
    // reach into the UI.
    files: ['packages/render/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@textile/animation', '@textile/studio', 'react*'],
              message: 'Rendering only visualises engine output. See ARCHITECTURE.md §1.',
            },
          ],
        },
      ],
    },
  },

  {
    // The project format is pure codecs over the engine's types. It must not
    // know about rendering, animation or UI -- a file is data, not a picture.
    files: ['packages/format/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@textile/render', '@textile/animation', '@textile/export', '@textile/studio', 'react*'],
              message: 'The file format is data, not a picture. See ARCHITECTURE.md §1.',
            },
          ],
        },
      ],
    },
  },

  {
    // Export reads the engine and drives the renderer. It must not reach into
    // the UI or the animation: an export is finished cloth, not a loom in motion.
    files: ['packages/export/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@textile/animation', '@textile/studio', 'react*'],
              message: 'Export renders finished cloth. See ARCHITECTURE.md §1.',
            },
          ],
        },
      ],
    },
  },

  {
    // The animation engine emits loom state. It does not draw it.
    files: ['packages/animation/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['@textile/render', '@textile/studio', 'react*'],
              message: 'The animation engine emits state; it does not render. See ARCHITECTURE.md §1.',
            },
          ],
        },
      ],
    },
  },
);
