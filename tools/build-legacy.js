import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { rollup } from 'rollup'
import { transform } from '@swc/core'
import { parse } from 'acorn'

function validateLegacy(source) {
  // Acorn accepts block functions in ES5 mode, but older strict-mode engines may reject them.
  const tree = parse(source, { ecmaVersion: 5 })
  function visit(node, parent) {
    if (node.type === 'BlockStatement' && !parent.type.startsWith('Function')) {
      const declaration = node.body.find((item) => item.type === 'FunctionDeclaration')
      if (declaration) throw Error('Legacy block function: ' + declaration.id.name)
    }
    for (const child of Object.values(node).flat()) {
      if (child?.type) visit(child, node)
    }
  }
  visit(tree)
}

validateLegacy(await readFile('public/legacy.js', 'utf8'))
// Keep the modern catalog, dynamic imports and local admin panel out of the player.
for (const [name, scene] of Object.entries({
  'night-shift': 'night-shift',
  tank: 'jellyfish',
  meanwhile: 'meanwhile',
  afterlight: 'afterlight',
  orbit: 'codex/space-station-window',
  fractal: 'antigravity/infinite-fractal-zoom',
  storm: 'antigravity/thunderstorm',
  snow: 'antigravity/snowy-streetlamp',
})) {
  const bundle = await rollup({
    input: 'legacy-entry',
    plugins: [
      {
        name: 'legacy-player',
        resolveId(id) {
          if (id === 'legacy-entry') return resolve('tools/legacy/entry.js')
        },
        load(id) {
          if (id === resolve('tools/legacy/entry.js'))
            return `import '../../public/scenes/${scene}.js'; import './player.js'`
          if (id === resolve('public/scenes/afterlight.js'))
            return "import '../../tools/legacy/afterlight.js'"
          if (id === resolve('public/scenes/codex/orbit-shader.js'))
            return "export * from '../../../tools/legacy/orbit-shader.js'"
          if (id === resolve('public/collection.js')) return 'export const local = false'
          if (id === resolve('public/scenes/tank-drawing.js'))
            return "export * from '../../tools/legacy/drawing.js'"
        },
      },
    ],
  })
  const { output } = await bundle.generate({ format: 'iife' })
  await bundle.close()
  const { code } = await transform(output[0].code, {
    isModule: false,
    // Keep array loops working on browsers without Symbol.iterator.
    jsc: { target: 'es5', assumptions: { iterableIsArray: true } },
  })
  validateLegacy(code)
  await writeFile(`public/legacy-${name}.js`, code)
}
