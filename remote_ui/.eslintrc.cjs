// Lint setup for the remote UI. `npm run lint` existed in package.json but there was no config, so it could
// never run. The rule set is deliberately small: it is there to catch real mistakes (undefined names, broken
// hooks, duplicate keys), not to restyle 5000 lines of existing code.
module.exports = {
  root: true,
  env: { browser: true, es2022: true },
  parserOptions: { ecmaVersion: 'latest', sourceType: 'module', ecmaFeatures: { jsx: true } },
  settings: { react: { version: 'detect' } },
  extends: ['eslint:recommended', 'plugin:react/recommended', 'plugin:react/jsx-runtime', 'plugin:react-hooks/recommended'],
  plugins: ['react-refresh'],
  ignorePatterns: ['dist', 'node_modules', '.eslintrc.cjs'],
  rules: {
    // The UI does not use PropTypes or TypeScript.
    'react/prop-types': 'off',
    // Text such as "don't" and quotes in JSX is fine.
    'react/no-unescaped-entities': 'off',
    // These two find real bugs and stay on as errors.
    'react-hooks/rules-of-hooks': 'error',
    'react-hooks/exhaustive-deps': 'warn',
    'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    'no-unused-vars': ['warn', { args: 'none', ignoreRestSiblings: true, varsIgnorePattern: '^_' }],
  },
  overrides: [
    {
      // Every word that a person reads stands in src/texts, in both languages. A file from before the new admin still has its
      // words in the code and says so in its first line. The line goes when its page is built.
      files: ['src/pages/**/*.jsx', 'src/modules/**/*.jsx', 'src/app/**/*.jsx', 'src/ui/**/*.jsx'],
      rules: {
        'react/jsx-no-literals': ['error', { noStrings: false, ignoreProps: true, allowedStrings: ['Mirrorial', ',', '?'] }],
        'no-restricted-syntax': ['error', {
          selector: 'JSXAttribute[name.name=/^(aria-label|title|label|alt|placeholder|help|sub|summary|text)$/] > Literal[value=/[a-zA-Z]/]',
          message: 'Words belong into src/texts.',
        }],
      },
    },
  ],
};
