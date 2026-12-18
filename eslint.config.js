import js from '@eslint/js'
import globals from 'globals'
export default [
  {
    ignores: [
      'public/legacy-tank.js',
      'playwright-report/**',
      'coverage/**',
      'test-results/**',
      '.visual/**',
    ],
  },
  js.configs.recommended,
  { languageOptions: { globals: globals.node } },
  {
    files: ['public/**/*.js', 'tools/legacy/*.js'],
    languageOptions: {
      globals: {
        ...Object.fromEntries(Object.keys(globals.node).map((key) => [key, 'off'])),
        ...globals.browser,
      },
    },
  },
  { files: ['tests/**/*.js'], languageOptions: { globals: globals.browser } },
]
