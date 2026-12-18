export const rows = 420
export const pathShape = (data) => new Path2D(data)
export const fillShape = (ctx, shape) => ctx.fill(shape)
export const ellipse = (ctx, x, y, rx, ry) => ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2)
