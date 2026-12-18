export const rows = 420

// Jellyfish uses only absolute, single-segment SVG commands. Decode each shape once.
const methods = {
  M: 'moveTo',
  L: 'lineTo',
  Q: 'quadraticCurveTo',
  C: 'bezierCurveTo',
  Z: 'closePath',
}
export function pathShape(data) {
  return data.match(/[A-Za-z][^A-Za-z]*/g).map((segment) => {
    const method = methods[segment[0]]
    if (!method) throw Error('Unsupported tank path: ' + segment)
    const args = segment.slice(1).trim()
    return { method, points: args ? args.split(/\s+/).map(Number) : [] }
  })
}
export function fillShape(ctx, shape) {
  ctx.beginPath()
  for (const { method, points } of shape) ctx[method].apply(ctx, points)
  ctx.fill()
}
export function ellipse(ctx, x, y, rx, ry) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(rx, ry)
  ctx.arc(0, 0, 1, 0, Math.PI * 2)
  ctx.restore()
}
