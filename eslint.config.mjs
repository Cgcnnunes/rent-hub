import { existsSync, statSync } from 'node:fs';
import path from 'node:path';

import js from '@eslint/js';
import next from 'eslint-config-next/core-web-vitals';
import sonarjs from 'eslint-plugin-sonarjs';
import tseslint from 'typescript-eslint';

const INDEX_FILE = /^index\.tsx?$/;

const MODULE_EXTENSIONS = ['', '.ts', '.tsx'];

function resolveModule(importer, specifier) {
  const base = path.resolve(path.dirname(importer), specifier);

  if (existsSync(base) && statSync(base).isDirectory()) {
    return path.join(base, 'index.ts');
  }

  return (
    MODULE_EXTENSIONS.map((extension) => base + extension).find(
      (candidate) => existsSync(candidate) && statSync(candidate).isFile(),
    ) ?? null
  );
}

// Another folder is reached only through its index.ts; a folder's own files import each other directly.
const folderImports = {
  meta: {
    messages: {
      ownIndex:
        'Import "{{specifier}}" directly: a folder must not import its own index.',
      throughIndex:
        'Import from the folder of "{{specifier}}" through its index.ts, adding one if the folder has none.',
    },
    type: 'problem',
  },
  create(context) {
    function check(node) {
      const specifier = node.source?.value;

      if (typeof specifier !== 'string' || !specifier.startsWith('.')) return;

      const target = resolveModule(context.filename, specifier);

      if (target === null) return;

      const sameFolder =
        path.dirname(target) === path.dirname(context.filename);
      const isIndex = INDEX_FILE.test(path.basename(target));

      if (sameFolder && isIndex) {
        context.report({
          data: { specifier },
          messageId: 'ownIndex',
          node: node.source,
        });
      } else if (!sameFolder && !isIndex) {
        context.report({
          data: { specifier },
          messageId: 'throughIndex',
          node: node.source,
        });
      }
    }

    return {
      ExportAllDeclaration: check,
      ExportNamedDeclaration: check,
      ImportDeclaration: check,
    };
  },
};

export default [
  {
    ignores: [
      '**/node_modules/**',
      '**/.next/**',
      'apps/web/out/**',
      '**/.nx/**',
      '**/dist/**',
      '**/test-results/**',
      '**/playwright-report/**',
      '**/next-env.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...next,
  sonarjs.configs.recommended,
  {
    settings: { next: { rootDir: 'apps/web/' } },
    rules: {
      'import/no-anonymous-default-export': 'off',
      'sort-imports': ['error', { ignoreDeclarationSort: true }],
    },
  },
  {
    files: [
      'apps/api/src/**/*.ts',
      'apps/web/app/**/*.{ts,tsx}',
      'apps/web/e2e/**/*.ts',
    ],
    plugins: { 'rent-hub': { rules: { 'folder-imports': folderImports } } },
    rules: { 'rent-hub/folder-imports': 'error' },
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    ignores: ['**/*.test.ts', '**/e2e/**'],
    rules: {
      // Test data may repeat literals; the code conventions exempt it from magic words.
      'sonarjs/no-duplicate-string': 'error',
      '@typescript-eslint/no-magic-numbers': [
        'error',
        {
          detectObjects: true,
          enforceConst: true,
          ignore: [0, 1],
          ignoreArrayIndexes: true,
          ignoreEnums: true,
          ignoreNumericLiteralTypes: true,
          ignoreReadonlyClassProperties: true,
          ignoreTypeIndexes: true,
        },
      ],
    },
  },
  {
    files: ['**/*.cjs', '**/*.mjs', 'scripts/*.ts'],
    languageOptions: {
      globals: {
        __dirname: 'readonly',
        console: 'readonly',
        module: 'readonly',
        process: 'readonly',
        require: 'readonly',
      },
    },
    rules: { '@typescript-eslint/no-require-imports': 'off' },
  },
  {
    files: ['scripts/**/*.ts', 'commitlint.config.ts'],
    rules: {
      // Repository tooling runs git, npm and npx from the developer's or the runner's PATH on purpose.
      'sonarjs/no-os-command-from-path': 'off',
    },
  },
];
