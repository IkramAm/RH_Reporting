import JSZip from 'jszip'

export type ChartSeriesSpec = {
  name: string
  values: (number | null)[]
  color: string
  colors?: string[]
  formatCode?: string
}

export type ChartSpec = {
  kind: 'bar' | 'line'
  title: string
  subtitle?: string
  categories: string[]
  categoryRef: string
  series: ChartSeriesSpec[]
  valueRefs: string[]
  showLegend?: boolean
  dataLabels?: boolean
  percentAxis?: boolean
  axisFormat?: string
}

const xmlEscape = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&apos;')

const hex = (color: string) => color.replace('#', '').toUpperCase()

const strRefXml = (ref: string, values: string[]) => {
  const points = values.map((value, index) => `<c:pt idx="${index}"><c:v>${xmlEscape(value)}</c:v></c:pt>`).join('')
  return `<c:strRef><c:f>${xmlEscape(ref)}</c:f><c:strCache><c:ptCount val="${values.length}"/>${points}</c:strCache></c:strRef>`
}

const numRefXml = (ref: string, values: (number | null)[], formatCode = 'General') => {
  const points = values
    .map((value, index) => ({ value, index }))
    .filter((entry): entry is { value: number; index: number } => typeof entry.value === 'number' && Number.isFinite(entry.value))
    .map(({ value, index }) => `<c:pt idx="${index}"><c:v>${value}</c:v></c:pt>`)
    .join('')
  return `<c:numRef><c:f>${xmlEscape(ref)}</c:f><c:numCache><c:formatCode>${xmlEscape(formatCode)}</c:formatCode><c:ptCount val="${values.length}"/>${points}</c:numCache></c:numRef>`
}

const chartTitleXml = (title: string, subtitle?: string) => {
  const titleParagraph = `<a:p><a:pPr><a:defRPr sz="1400" b="1"><a:solidFill><a:srgbClr val="24394B"/></a:solidFill></a:defRPr></a:pPr><a:r><a:rPr lang="fr-FR" sz="1400" b="1"><a:solidFill><a:srgbClr val="24394B"/></a:solidFill></a:rPr><a:t>${xmlEscape(title)}</a:t></a:r></a:p>`
  const subtitleParagraph = subtitle
    ? `<a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="7D8B94"/></a:solidFill></a:defRPr></a:pPr><a:r><a:rPr lang="fr-FR" sz="900"><a:solidFill><a:srgbClr val="7D8B94"/></a:solidFill></a:rPr><a:t>${xmlEscape(subtitle)}</a:t></a:r></a:p>`
    : ''
  return `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/>${titleParagraph}${subtitleParagraph}</c:rich></c:tx><c:overlay val="0"/></c:title>`
}

const axisTextXml = `<c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="5E7079"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="fr-FR"/></a:p></c:txPr>`

const axisLineXml = `<c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="D9E2E8"/></a:solidFill></a:ln></c:spPr>`

export function buildChartXml(spec: ChartSpec, chartId: number): string {
  const categoryAxisId = 100000 + chartId * 10
  const valueAxisId = categoryAxisId + 1

  const seriesXml = spec.series.map((series, seriesIndex) => {
    const baseColor = hex(series.color)
    if (spec.kind === 'line') {
      return `<c:ser><c:idx val="${seriesIndex}"/><c:order val="${seriesIndex}"/><c:tx><c:v>${xmlEscape(series.name)}</c:v></c:tx><c:spPr><a:ln w="28575" cap="rnd"><a:solidFill><a:srgbClr val="${baseColor}"/></a:solidFill><a:round/></a:ln></c:spPr><c:marker><c:symbol val="circle"/><c:size val="6"/><c:spPr><a:solidFill><a:srgbClr val="${baseColor}"/></a:solidFill><a:ln w="19050"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:ln></c:spPr></c:marker><c:cat>${strRefXml(spec.categoryRef, spec.categories)}</c:cat><c:val>${numRefXml(spec.valueRefs[seriesIndex], series.values, series.formatCode || 'General')}</c:val><c:smooth val="0"/></c:ser>`
    }
    const pointsXml = series.colors
      ? series.colors.map((color, pointIndex) => `<c:dPt><c:idx val="${pointIndex}"/><c:spPr><a:solidFill><a:srgbClr val="${hex(color)}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr></c:dPt>`).join('')
      : ''
    return `<c:ser><c:idx val="${seriesIndex}"/><c:order val="${seriesIndex}"/><c:tx><c:v>${xmlEscape(series.name)}</c:v></c:tx><c:spPr><a:solidFill><a:srgbClr val="${baseColor}"/></a:solidFill><a:ln><a:noFill/></a:ln></c:spPr><c:invertIfNegative val="0"/>${pointsXml}<c:cat>${strRefXml(spec.categoryRef, spec.categories)}</c:cat><c:val>${numRefXml(spec.valueRefs[seriesIndex], series.values, series.formatCode || 'General')}</c:val></c:ser>`
  }).join('')

  let plotXml = ''
  if (spec.kind === 'line') {
    plotXml = `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${seriesXml}<c:marker val="1"/><c:axId val="${categoryAxisId}"/><c:axId val="${valueAxisId}"/></c:lineChart>`
  } else {
    const labelFormat = spec.series[0]?.formatCode || 'General'
    const labelsXml = spec.dataLabels
      ? `<c:dLbls><c:numFmt formatCode="${xmlEscape(labelFormat)}" sourceLinked="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900" b="1"><a:solidFill><a:srgbClr val="334A58"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="fr-FR"/></a:p></c:txPr><c:dLblPos val="outEnd"/><c:showLegendKey val="0"/><c:showVal val="1"/><c:showCatName val="0"/><c:showSerName val="0"/><c:showPercent val="0"/><c:showBubbleSize val="0"/></c:dLbls>`
      : ''
    const overlapXml = spec.series.length > 1 ? '<c:overlap val="-12"/>' : ''
    plotXml = `<c:barChart><c:barDir val="col"/><c:grouping val="clustered"/><c:varyColors val="0"/>${seriesXml}${labelsXml}<c:gapWidth val="70"/>${overlapXml}<c:axId val="${categoryAxisId}"/><c:axId val="${valueAxisId}"/></c:barChart>`
  }

  const categoryAxisXml = `<c:catAx><c:axId val="${categoryAxisId}"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="b"/><c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>${axisLineXml}${axisTextXml}<c:crossAx val="${valueAxisId}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>`

  const valueScalingXml = spec.percentAxis
    ? '<c:scaling><c:orientation val="minMax"/><c:max val="1"/><c:min val="0"/></c:scaling>'
    : '<c:scaling><c:orientation val="minMax"/></c:scaling>'
  const axisFormat = spec.percentAxis ? '0%' : (spec.axisFormat || '#,##0')
  const valueAxisXml = `<c:valAx><c:axId val="${valueAxisId}"/>${valueScalingXml}<c:delete val="0"/><c:axPos val="l"/><c:majorGridlines><c:spPr><a:ln w="9525"><a:solidFill><a:srgbClr val="E8EEEA"/></a:solidFill></a:ln></c:spPr></c:majorGridlines><c:numFmt formatCode="${xmlEscape(axisFormat)}" sourceLinked="0"/><c:majorTickMark val="none"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/><c:spPr><a:ln><a:noFill/></a:ln></c:spPr>${axisTextXml}<c:crossAx val="${categoryAxisId}"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`

  const legendXml = spec.showLegend && spec.series.length > 1
    ? `<c:legend><c:legendPos val="b"/><c:overlay val="0"/><c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr><c:txPr><a:bodyPr/><a:lstStyle/><a:p><a:pPr><a:defRPr sz="900"><a:solidFill><a:srgbClr val="5E7079"/></a:solidFill></a:defRPr></a:pPr><a:endParaRPr lang="fr-FR"/></a:p></c:txPr></c:legend>`
    : ''

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><c:chartSpace xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><c:date1904 val="0"/><c:lang val="fr-FR"/><c:roundedCorners val="0"/><c:chart>${chartTitleXml(spec.title, spec.subtitle)}<c:autoTitleDeleted val="0"/><c:plotArea><c:layout/>${plotXml}${categoryAxisXml}${valueAxisXml}<c:spPr><a:noFill/><a:ln><a:noFill/></a:ln></c:spPr></c:plotArea>${legendXml}<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart><c:spPr><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill><a:ln w="9525"><a:solidFill><a:srgbClr val="DDE5E0"/></a:solidFill></a:ln></c:spPr></c:chartSpace>`
}

const decodeXml = (value: string) => value
  .replace(/&apos;/g, "'")
  .replace(/&quot;/g, '"')
  .replace(/&gt;/g, '>')
  .replace(/&lt;/g, '<')
  .replace(/&amp;/g, '&')

const attributeOf = (tag: string, name: string) => {
  const match = tag.match(new RegExp(`\\b${name}="([^"]*)"`))
  return match ? decodeXml(match[1]) : ''
}

const toArrayBuffer = (buffer: unknown): ArrayBuffer => {
  if (buffer instanceof ArrayBuffer) return buffer
  if (ArrayBuffer.isView(buffer)) return buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer
  const bytes = buffer as { buffer: ArrayBuffer; byteOffset: number; byteLength: number }
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
}

const CHART_POSITIONS = [
  { fromCol: 1, fromRow: 2, toCol: 9, toRow: 20 },
  { fromCol: 10, fromRow: 2, toCol: 18, toRow: 20 },
  { fromCol: 1, fromRow: 21, toCol: 9, toRow: 39 },
  { fromCol: 10, fromRow: 21, toCol: 18, toRow: 39 },
  { fromCol: 1, fromRow: 40, toCol: 9, toRow: 58 },
  { fromCol: 10, fromRow: 40, toCol: 18, toRow: 58 },
  { fromCol: 1, fromRow: 59, toCol: 9, toRow: 77 },
  { fromCol: 10, fromRow: 59, toCol: 18, toRow: 77 },
  { fromCol: 1, fromRow: 78, toCol: 9, toRow: 96 },
  { fromCol: 10, fromRow: 78, toCol: 18, toRow: 96 },
  { fromCol: 1, fromRow: 97, toCol: 9, toRow: 115 },
  { fromCol: 10, fromRow: 97, toCol: 18, toRow: 115 },
]

export async function injectNativeCharts(buffer: unknown, sheetName: string, charts: ChartSpec[]): Promise<ArrayBuffer> {
  if (!charts.length) return toArrayBuffer(buffer)
  const zip = await JSZip.loadAsync(buffer as ArrayBuffer)
  const workbookFile = zip.file('xl/workbook.xml')
  const workbookRelsFile = zip.file('xl/_rels/workbook.xml.rels')
  if (!workbookFile || !workbookRelsFile) return toArrayBuffer(buffer)
  const workbookXml = await workbookFile.async('string')
  const workbookRelsXml = await workbookRelsFile.async('string')
  const sheetTag = [...workbookXml.matchAll(/<sheet\b[^>]*>/g)].map(match => match[0]).find(tag => attributeOf(tag, 'name') === sheetName)
  if (!sheetTag) return toArrayBuffer(buffer)
  const sheetRelationId = attributeOf(sheetTag, 'r:id')
  const workbookRelTag = [...workbookRelsXml.matchAll(/<Relationship\b[^>]*>/g)].map(match => match[0]).find(tag => attributeOf(tag, 'Id') === sheetRelationId)
  if (!workbookRelTag) return toArrayBuffer(buffer)
  const rawTarget = attributeOf(workbookRelTag, 'Target').replace(/^\/+/, '')
  const sheetPath = rawTarget.startsWith('xl/') ? rawTarget : `xl/${rawTarget.replace(/^\.\//, '')}`
  const sheetFile = zip.file(sheetPath)
  if (!sheetFile) return toArrayBuffer(buffer)

  const existingDrawingNumbers = Object.keys(zip.files)
    .map(name => name.match(/^xl\/drawings\/drawing(\d+)\.xml$/))
    .filter((match): match is RegExpMatchArray => Boolean(match))
    .map(match => Number(match[1]))
  const drawingNumber = Math.max(0, ...existingDrawingNumbers) + 1
  const existingChartNumbers = Object.keys(zip.files)
    .map(name => name.match(/^xl\/charts\/chart(\d+)\.xml$/))
    .filter((match): match is RegExpMatchArray => Boolean(match))
    .map(match => Number(match[1]))
  const firstChartNumber = Math.max(0, ...existingChartNumbers) + 1

  const drawingPath = `xl/drawings/drawing${drawingNumber}.xml`
  const drawingRelsPath = `xl/drawings/_rels/drawing${drawingNumber}.xml.rels`
  const sheetFileName = sheetPath.split('/').pop() || 'sheet1.xml'
  const sheetRelsPath = `xl/worksheets/_rels/${sheetFileName}.rels`
  const sheetRelsFile = zip.file(sheetRelsPath)
  let sheetRelsXml = sheetRelsFile
    ? await sheetRelsFile.async('string')
    : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"></Relationships>'
  const existingSheetRelIds = [...sheetRelsXml.matchAll(/Id="rId(\d+)"/g)].map(match => Number(match[1]))
  const drawingRelationId = `rId${Math.max(0, ...existingSheetRelIds) + 1}`
  sheetRelsXml = sheetRelsXml.replace('</Relationships>', `<Relationship Id="${drawingRelationId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/drawing" Target="../drawings/drawing${drawingNumber}.xml"/></Relationships>`)
  zip.file(sheetRelsPath, sheetRelsXml)

  let sheetXml = await sheetFile.async('string')
  const worksheetTag = sheetXml.match(/<worksheet\b[^>]*>/)?.[0] || ''
  if (!/xmlns:r\s*=/.test(worksheetTag)) {
    sheetXml = sheetXml.replace(/<worksheet\b/, '<worksheet xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"')
  }
  sheetXml = sheetXml.replace('</worksheet>', `<drawing r:id="${drawingRelationId}"/></worksheet>`)
  zip.file(sheetPath, sheetXml)

  const anchorsXml = charts.map((_, index) => {
    const position = CHART_POSITIONS[index] || { fromCol: 1, fromRow: 2 + index * 19, toCol: 9, toRow: 20 + index * 19 }
    return `<xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>${position.fromCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${position.fromRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${position.toCol}</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>${position.toRow}</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to><xdr:graphicFrame macro=""><xdr:nvGraphicFramePr><xdr:cNvPr id="${index + 2}" name="Graphique ${index + 1}"/><xdr:cNvGraphicFramePr/></xdr:nvGraphicFramePr><xdr:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/></xdr:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/chart"><c:chart xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:id="rId${index + 1}"/></a:graphicData></a:graphic></xdr:graphicFrame><xdr:clientData/></xdr:twoCellAnchor>`
  }).join('')
  const drawingXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:c="http://schemas.openxmlformats.org/drawingml/2006/chart" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">${anchorsXml}</xdr:wsDr>`
  zip.file(drawingPath, drawingXml)
  const drawingRelsXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${charts.map((_, index) => `<Relationship Id="rId${index + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/chart" Target="../charts/chart${firstChartNumber + index}.xml"/>`).join('')}</Relationships>`
  zip.file(drawingRelsPath, drawingRelsXml)

  charts.forEach((chart, index) => {
    zip.file(`xl/charts/chart${firstChartNumber + index}.xml`, buildChartXml(chart, firstChartNumber + index))
  })

  const contentTypesFile = zip.file('[Content_Types].xml')
  if (contentTypesFile) {
    let contentTypesXml = await contentTypesFile.async('string')
    const overrides = [
      { part: `/xl/drawings/drawing${drawingNumber}.xml`, type: 'application/vnd.openxmlformats-officedocument.drawing+xml' },
      ...charts.map((_, index) => ({ part: `/xl/charts/chart${firstChartNumber + index}.xml`, type: 'application/vnd.openxmlformats-officedocument.drawingml.chart+xml' })),
    ]
    const additions = overrides
      .filter(entry => !contentTypesXml.includes(`PartName="${entry.part}"`))
      .map(entry => `<Override PartName="${entry.part}" ContentType="${entry.type}"/>`)
      .join('')
    contentTypesXml = contentTypesXml.replace('</Types>', `${additions}</Types>`)
    zip.file('[Content_Types].xml', contentTypesXml)
  }

  return zip.generateAsync({ type: 'arraybuffer', compression: 'DEFLATE' })
}
