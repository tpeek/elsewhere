export const rows = 420
export const pathShape = (data) => new Path2D(data)
export function fillShape(ctx, shape, outline = false) {
  ctx.fill(shape)
  if (outline) ctx.stroke(shape)
}
export const ellipse = (ctx, x, y, rx, ry, angle = 0) =>
  ctx.ellipse(x, y, rx, ry, angle, 0, Math.PI * 2)
