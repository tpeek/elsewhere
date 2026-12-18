import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { rollup } from 'rollup'
import ts from 'typescript'
import { parse } from 'acorn'

// Keep the modern catalog, dynamic imports and local admin panel out of the player.
const bundle = await rollup({
  input: 'tools/legacy/player.js',
  plugins: [
    {
      name: 'legacy-tank',
      load(id) {
        if (id === resolve('public/collection.js')) return 'export const local = false'
        if (id === resolve('public/scenes/tank-drawing.js'))
          return "export * from '../../tools/legacy/drawing.js'"
      },
    },
  ],
})
const { output } = await bundle.generate({ format: 'iife' })
await bundle.close()
const { outputText } = ts.transpileModule(output[0].code, {
  compilerOptions: {
    target: ts.ScriptTarget.ES5,
    module: ts.ModuleKind.None,
    removeComments: true,
  },
})
parse(await readFile('public/legacy.js', 'utf8'), { ecmaVersion: 5 })
parse(outputText, { ecmaVersion: 5 })
await writeFile('public/legacy-tank.js', outputText)
