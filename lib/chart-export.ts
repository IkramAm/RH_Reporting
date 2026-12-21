export type ChartExportFormat = 'png' | 'svg'

export type ChartExportOptions = {
  title: string
  subtitle?: string
  format: ChartExportFormat
}

type LegendItem = {
  label: string
  color: string
}

const EXPORT_FONT = "Geist, 'Segoe UI', Arial, sans-serif"

const SVG_STYLE_PROPERTIES = [
  'fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray',
  'stroke-dashoffset', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'opacity',
  'font-family', 'font-size', 'font-weight', 'font-style', 'letter-spacing', 'text-anchor',
  'dominant-baseline', 'alignment-baseline', 'paint-order', 'shape-rendering', 'visibility',
  'stop-color', 'stop-opacity',
]

const xmlEscape = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;')

const measureText = (() => {
  let context: CanvasRenderingContext2D | null | undefined
  return (text: string, font: string) => {
    if (context === undefined) context = document.createElement('canvas').getContext('2d')
    if (!context) return text.length * 6.2
    context.font = font
    return context.measureText(text).width
  }
})()

const wrapText = (text: string, maxWidth: number, font: string) => {
  const words = text.trim().split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (current && measureText(candidate, font) > maxWidth) {
      lines.push(current)
      current = word
    } else {
      current = candidate
    }
  }
  if (current) lines.push(current)
  return lines
}

const usableColor = (value: string | null | undefined) => {
  if (!value) return ''
  const trimmed = value.trim()
  if (!trimmed || trimmed === 'none' || trimmed === 'transparent' || trimmed.startsWith('url(') || trimmed.includes('var(')) return ''
  return trimmed
}

const resolveCssValue = (node: Element, value: string) => {
  const match = value.match(/^var\(\s*(--[^),\s]+)\s*(?:,\s*([^)]+))?\)$/)
  if (!match) return value
  const scope = node.closest('[data-chart]') || document.documentElement
  const resolved = window.getComputedStyle(scope).getPropertyValue(match[1]).trim()
  return resolved || match[2]?.trim() || ''
}

const collectLegend = (container: HTMLElement): LegendItem[] => {
  const items: LegendItem[] = []
  container.querySelectorAll('.recharts-legend-item').forEach(item => {
    const labelNode = item.querySelector('.recharts-legend-item-text')
    const label = (labelNode?.textContent || item.textContent || '').trim()
    if (!label) return
    let color = ''
    for (const candidate of Array.from(item.querySelectorAll('*'))) {
      if (labelNode && (candidate === labelNode || candidate.contains(labelNode))) continue
      if (candidate instanceof SVGElement) {
        color = usableColor(candidate.getAttribute('fill')) || usableColor(window.getComputedStyle(candidate).fill)
      } else if (candidate instanceof HTMLElement) {
        color = usableColor(window.getComputedStyle(candidate).backgroundColor)
      }
      if (color) break
    }
    if (!color && labelNode instanceof HTMLElement) color = usableColor(window.getComputedStyle(labelNode).color)
    items.push({ label, color: color || '#829987' })
  })
  container.querySelectorAll('.recharts-legend-wrapper').forEach(wrapper => {
    if (wrapper.querySelector('.recharts-legend-item')) return
    wrapper.querySelectorAll<HTMLElement>('div').forEach(swatch => {
      if (swatch.children.length > 0 || (swatch.textContent || '').trim()) return
      const color = usableColor(window.getComputedStyle(swatch).backgroundColor)
      const item = swatch.parentElement
      const label = (item?.textContent || '').trim()
      if (!color || !item || !label) return
      items.push({ label, color })
    })
  })
  container.querySelectorAll('.chart-legend-grid span').forEach(span => {
    const label = (span.querySelector('em')?.textContent || span.textContent || '').trim()
    if (!label) return
    const swatch = span.querySelector('i')
    const color = swatch instanceof HTMLElement ? usableColor(window.getComputedStyle(swatch).backgroundColor) : ''
    items.push({ label, color: color || '#829987' })
  })
  return items
}

const inlineComputedStyles = (source: SVGSVGElement, clone: SVGSVGElement) => {
  const sourceNodes = [source, ...Array.from(source.querySelectorAll('*'))]
  const cloneNodes = [clone, ...Array.from(clone.querySelectorAll('*'))]
  sourceNodes.forEach((sourceNode, index) => {
    const cloneNode = cloneNodes[index]
    if (!(cloneNode instanceof SVGElement) || !(sourceNode instanceof SVGElement)) return
    const computed = window.getComputedStyle(sourceNode)
    for (const property of SVG_STYLE_PROPERTIES) {
      let value = computed.getPropertyValue(property)
      if (!value) continue
      if (value.includes('var(')) value = resolveCssValue(sourceNode, value.trim())
      if (!value || value.includes('var(')) continue
      cloneNode.style.setProperty(property, value)
    }
    for (const attribute of ['fill', 'stroke', 'stop-color', 'color', 'flood-color', 'lighting-color']) {
      const attributeValue = cloneNode.getAttribute(attribute)
      if (!attributeValue || !attributeValue.includes('var(')) continue
      const resolved = usableColor(computed.getPropertyValue(attribute))
      if (resolved) cloneNode.setAttribute(attribute, resolved)
      else cloneNode.removeAttribute(attribute)
    }
    cloneNode.removeAttribute('class')
  })
}

const downloadBlob = (blob: Blob, filename: string) => {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}

const filenameFor = (title: string, format: ChartExportFormat) => {
  const now = new Date()
  const stamp = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 70) || 'graphique'
  return `${slug}-${stamp}.${format}`
}

export async function downloadChart(container: HTMLElement, options: ChartExportOptions): Promise<void> {
  const candidates = Array.from(container.querySelectorAll<SVGSVGElement>('svg.recharts-surface'))
    .filter(svg => {
      const rect = svg.getBoundingClientRect()
      return rect.width > 80 && rect.height > 80
    })
  const sourceSvg = candidates.sort((a, b) => {
    const rectA = a.getBoundingClientRect()
    const rectB = b.getBoundingClientRect()
    return rectB.width * rectB.height - rectA.width * rectA.height
  })[0]
  if (!sourceSvg) throw new Error('Aucun graphique à exporter.')

  const rect = sourceSvg.getBoundingClientRect()
  const chartWidth = Math.max(1, Math.round(rect.width || Number(sourceSvg.getAttribute('width')) || 600))
  const chartHeight = Math.max(1, Math.round(rect.height || Number(sourceSvg.getAttribute('height')) || 240))

  const clone = sourceSvg.cloneNode(true) as SVGSVGElement
  inlineComputedStyles(sourceSvg, clone)

  const legendItems = collectLegend(container)
  const note = (container.querySelector('.chart-caption')?.textContent || '').trim()

  const margin = 24
  const width = Math.max(560, chartWidth + margin * 2)
  const innerWidth = width - margin * 2
  const titleFont = `700 17px ${EXPORT_FONT}`
  const subtitleFont = `400 11.5px ${EXPORT_FONT}`
  const legendFont = `500 10.5px ${EXPORT_FONT}`
  const noteFont = `400 10px ${EXPORT_FONT}`

  const titleLines = wrapText(options.title, innerWidth, titleFont)
  const subtitleLines = options.subtitle ? wrapText(options.subtitle, innerWidth, subtitleFont) : []
  const parts: string[] = []

  let cursorY = margin
  titleLines.forEach((line, index) => {
    parts.push(`<text x="${margin}" y="${cursorY + 17 + index * 22}" font-family="${EXPORT_FONT}" font-size="17" font-weight="700" fill="#24394b">${xmlEscape(line)}</text>`)
  })
  cursorY += titleLines.length * 22
  if (subtitleLines.length) {
    cursorY += 4
    subtitleLines.forEach((line, index) => {
      parts.push(`<text x="${margin}" y="${cursorY + 12 + index * 15}" font-family="${EXPORT_FONT}" font-size="11.5" font-weight="400" fill="#7d8b94">${xmlEscape(line)}</text>`)
    })
    cursorY += subtitleLines.length * 15
  }

  const chartY = cursorY + 14
  const chartX = margin + Math.max(0, (innerWidth - chartWidth) / 2)

  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('x', String(chartX))
  clone.setAttribute('y', String(chartY))
  clone.setAttribute('width', String(chartWidth))
  clone.setAttribute('height', String(chartHeight))
  if (!clone.getAttribute('viewBox')) clone.setAttribute('viewBox', `0 0 ${chartWidth} ${chartHeight}`)
  const serializedChart = new XMLSerializer().serializeToString(clone)

  let bottomY = chartY + chartHeight
  if (legendItems.length) {
    let cursorX = margin
    let baseline = bottomY + 22
    for (const item of legendItems) {
      const textWidth = measureText(item.label, legendFont)
      const itemWidth = 9 + 6 + textWidth
      if (cursorX > margin && cursorX + itemWidth > width - margin) {
        cursorX = margin
        baseline += 18
      }
      parts.push(`<rect x="${cursorX}" y="${baseline - 8.5}" width="9" height="9" rx="2" fill="${xmlEscape(item.color)}"/>`)
      parts.push(`<text x="${cursorX + 15}" y="${baseline}" font-family="${EXPORT_FONT}" font-size="10.5" font-weight="500" fill="#5e7079">${xmlEscape(item.label)}</text>`)
      cursorX += itemWidth + 18
    }
    bottomY = baseline + 8
  }

  if (note) {
    const noteLines = wrapText(note, innerWidth, noteFont)
    const noteTop = bottomY + 16
    noteLines.forEach((line, index) => {
      parts.push(`<text x="${margin}" y="${noteTop + index * 13}" font-family="${EXPORT_FONT}" font-size="10" font-weight="400" fill="#7d8b94">${xmlEscape(line)}</text>`)
    })
    bottomY = noteTop + Math.max(0, noteLines.length - 1) * 13 + 4
  }

  const footerBaseline = bottomY + 24
  const dateLabel = new Date().toLocaleDateString('fr-FR')
  parts.push(`<text x="${margin}" y="${footerBaseline}" font-family="${EXPORT_FONT}" font-size="9" font-weight="500" fill="#98a5a9">Cap Conformité · Pôle 1 · ISLAND ESCAPE</text>`)
  parts.push(`<text x="${width - margin}" y="${footerBaseline}" text-anchor="end" font-family="${EXPORT_FONT}" font-size="9" font-weight="400" fill="#98a5a9">${xmlEscape(dateLabel)}</text>`)
  const totalHeight = Math.round(footerBaseline + 14)

  const svgString = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${totalHeight}" viewBox="0 0 ${width} ${totalHeight}">
<rect x="0" y="0" width="${width}" height="${totalHeight}" fill="#ffffff"/>
${parts.join('\n')}
${serializedChart}
</svg>`

  const filename = filenameFor(options.title, options.format)
  if (options.format === 'svg') {
    downloadBlob(new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' }), filename)
    return
  }

  const svgUrl = URL.createObjectURL(new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const image = new Image()
    image.decoding = 'async'
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('Impossible de convertir le graphique en image.'))
      image.src = svgUrl
    })
    const scale = Math.min(3, Math.max(2, 1600 / width))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(totalHeight * scale)
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Export PNG indisponible dans ce navigateur.')
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.scale(scale, scale)
    context.drawImage(image, 0, 0, width, totalHeight)
    const pngBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Export PNG impossible.')), 'image/png')
    })
    downloadBlob(pngBlob, filename)
  } finally {
    URL.revokeObjectURL(svgUrl)
  }
}
