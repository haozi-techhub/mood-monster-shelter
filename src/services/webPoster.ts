import { posterImageRect, type SharePosterContent } from './sharePoster'

function linesFor(ctx: CanvasRenderingContext2D, text: string, width: number) {
  const lines: string[] = []
  let line = ''
  // Keep punctuation attached to the preceding character when wrapping Chinese.
  for (const part of text.match(/.[，。！？、：；」”）]*/gu) || []) {
    if (line && ctx.measureText(line + part).width > width) {
      lines.push(line)
      line = ''
    }
    line += part
  }
  if (line) lines.push(line)
  return lines
}

export async function makePosterBlob(content: SharePosterContent): Promise<Blob> {
  const image = new Image(); image.src = content.monsterImage
  await image.decode()
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas unavailable')
  context.font = '22px "PingFang SC", sans-serif'
  const blocks = content.lines.map(line => linesFor(context, `${line.label}：${line.value}`, 540))
  const height = Math.max(900, 490 + blocks.reduce((sum, lines) => sum + lines.length * 32 + 14, 0) + 90)
  canvas.width = 1300; canvas.height = height * 2
  context.scale(2, 2)
  context.fillStyle = content.background; context.fillRect(0, 0, 650, height)
  context.strokeStyle = '#d4c5e5'; context.lineWidth = 2; context.strokeRect(28, 28, 594, height - 56)
  context.textAlign = 'center'; context.fillStyle = '#2b1648'; context.font = '600 32px "PingFang SC", sans-serif'
  context.fillText(content.cardTitle, 325, 84)
  context.font = '14px sans-serif'; context.fillStyle = content.accent; context.fillText(content.stamp, 325, 116)
  const rect = posterImageRect(image.naturalWidth, image.naturalHeight, 135)
  context.drawImage(image, rect.x, rect.y, rect.width, rect.height)
  context.font = '600 34px "PingFang SC", sans-serif'; context.fillText(content.monsterName, 325, 438)
  context.textAlign = 'left'; context.font = '22px "PingFang SC", sans-serif'; context.fillStyle = '#2b1648'
  let y = 488
  blocks.forEach(lines => { lines.forEach(line => { context.fillText(line, 55, y); y += 32 }); y += 14 })
  context.textAlign = 'center'; context.fillStyle = '#665873'; context.font = '18px "PingFang SC", sans-serif'; context.fillText('心情怪兽收容所 · 每一小步，都算数', 325, height - 62)
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Export failed')), 'image/png'))
}

export async function downloadWebPoster(content: SharePosterContent) {
  const blob = await makePosterBlob(content)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  try {
    link.href = url
    link.download = `心情怪兽-${content.cardTitle}.png`
    document.body.appendChild(link)
    link.click()
  } finally {
    link.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
