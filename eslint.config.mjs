import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import tseslint from 'typescript-eslint';

const DEV_ONLY = {
  group: ['**/dev/*', '@ui/dev/*'],
  message:
    'Development-only code may only be loaded through import.meta.env.DEV in src/renderer/main.tsx.',
};
const FIXTURES = {
  group: ['**/__fixtures__/*'],
  message: 'Test fixtures may only be used by tests.',
};
/**
 * SPEC 9: anything that may take more than 0.5 s must use the shared waiting system
 * (useRunTask / TaskProgress / TaskCenter). Home-made loading states are not allowed.
 */
export const WAITING_RULE = [
  'error',
  {
    selector:
      'VariableDeclarator > ArrayPattern > Identifier[name=/^(set)?(is)?(Loading|loading|Busy|busy|Spinning|spinning|Pending|pending)$/]',
    message:
      'Use the waiting system (useRunTask + TaskProgress/TaskCenter) instead of your own loading state.',
  },
  {
    // <img loading="lazy"> is the browser's own lazy loading, not a waiting state.
    selector:
      'JSXOpeningElement[name.name!=/^(img|iframe)$/] > JSXAttribute[name.name=/^(loading|isLoading|busy|spinner)$/]',
    message:
      'Use the waiting system (useRunTask + TaskProgress/TaskCenter) instead of a loading prop.',
  },
];
const NODE_ONLY = {
  group: ['electron', 'node:*', 'fs', 'path', 'child_process'],
  message:
    'The interface cannot use Node or Electron directly. Add a method to the preload bridge.',
};

export default tseslint.config(
  {
    ignores: [
      'node_modules',
      'out',
      'dist',
      'release',
      'coverage',
      'test-results',
      'playwright-report',
      'playwright-report-packaged',
      'build/render-runtime',
      'starter-library',
      'demo-projects',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
  {
    files: ['src/ui/**/*.{ts,tsx}', 'src/renderer/**/*.{ts,tsx}'],
    plugins: { 'react-hooks': reactHooks },
    languageOptions: { globals: { ...globals.browser } },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    // Release code must never import development-only modules statically.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/ui/dev/**'],
    rules: { 'no-restricted-imports': ['error', { patterns: [DEV_ONLY, FIXTURES] }] },
  },
  {
    // The interface runs sandboxed: no Node or Electron access, only window.voxmotion.
    files: ['src/ui/**/*.{ts,tsx}', 'src/renderer/**/*.{ts,tsx}'],
    ignores: ['src/ui/dev/**'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [DEV_ONLY, FIXTURES, NODE_ONLY] }],
      'no-restricted-syntax': WAITING_RULE,
    },
  },
  {
    files: ['src/ui/dev/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { patterns: [FIXTURES, NODE_ONLY] }],
      'no-restricted-syntax': WAITING_RULE,
    },
  },
  {
    files: ['src/main/**/*.ts', 'src/logging/**/*.ts', 'scripts/**/*.{ts,mjs}', 'tests/**/*.ts'],
    rules: { 'no-console': 'off' },
  },
  {
    files: ['**/*.test.{ts,tsx}', 'tests/**/*.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
);
