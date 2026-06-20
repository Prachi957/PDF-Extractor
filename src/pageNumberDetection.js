import * as pdfjsLib from 'pdfjs-dist'

pdfjsLib.GlobalWorkerOptions.workerSrc =
  'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.5.136/build/pdf.worker.min.mjs'

const MAX_PAGES_TO_SCAN = 600 // safety cap so huge PDFs don't hang the browser
const FOOTER_ZONE = 0.12 // bottom 12% of the page
const HEADER_ZONE = 0.88 // top 12% of the page (y measured from bottom in PDF space)
const MIN_DETECTED_RATIO = 0.4 // need numbers on at least 40% of pages
const MIN_CONSISTENCY_RATIO = 0.85 // and those numbers must increase in step on 85%+ of comparisons

/**
 * Looks for a standalone printed page number (e.g. a footer "12") on each page.
 * Returns either a "printed" mapping (printed number -> 0-based positional index)
 * or falls back to "positional" mode if detection isn't confident.
 */
export async function detectPageNumbering(pdfBytes, totalPages) {
  if (totalPages > MAX_PAGES_TO_SCAN) {
    return { mode: 'positional', reason: 'PDF too large to scan for printed page numbers.' }
  }

  let doc
  try {
    doc = await pdfjsLib.getDocument({ data: pdfBytes.slice() }).promise
  } catch {
    return { mode: 'positional', reason: 'Could not analyze text layer.' }
  }

  const detected = new Array(totalPages).fill(null)

  for (let i = 0; i < totalPages; i++) {
    try {
      const page = await doc.getPage(i + 1)
      const viewport = page.getViewport({ scale: 1 })
      const content = await page.getTextContent()

      let candidate = null
      for (const item of content.items) {
        const text = (item.str || '').trim()
        if (!/^\d{1,4}$/.test(text)) continue
        const y = item.transform[5]
        const relY = y / viewport.height
        const inFooter = relY <= FOOTER_ZONE
        const inHeader = relY >= HEADER_ZONE
        if (!inFooter && !inHeader) continue

        // Prefer footer matches over header matches
        if (!candidate || (inFooter && !candidate.inFooter)) {
          candidate = { value: parseInt(text, 10), inFooter }
        }
      }
      if (candidate) detected[i] = candidate.value
    } catch {
      // skip unreadable page, leave as null
    }
  }

  const detectedCount = detected.filter((v) => v !== null).length
  if (detectedCount < Math.max(3, totalPages * MIN_DETECTED_RATIO)) {
    return { mode: 'positional', reason: 'No consistent printed page numbers found.' }
  }

  // Check that detected numbers increase in step with their position
  let comparisons = 0
  let consistent = 0
  let prevIdx = -1
  let prevVal = null
  for (let i = 0; i < totalPages; i++) {
    if (detected[i] === null) continue
    if (prevVal !== null) {
      comparisons++
      const posGap = i - prevIdx
      const valGap = detected[i] - prevVal
      if (valGap === posGap) consistent++
    }
    prevIdx = i
    prevVal = detected[i]
  }

  const consistencyRatio = comparisons === 0 ? 0 : consistent / comparisons
  if (consistencyRatio < MIN_CONSISTENCY_RATIO) {
    return { mode: 'positional', reason: 'Printed numbers found but inconsistent.' }
  }

  const mapping = new Map()
  let minPrinted = Infinity
  let maxPrinted = -Infinity
  detected.forEach((val, idx) => {
    if (val === null) return
    mapping.set(val, idx)
    if (val < minPrinted) minPrinted = val
    if (val > maxPrinted) maxPrinted = val
  })

  const unnumberedCount = totalPages - detectedCount

  return {
    mode: 'printed',
    mapping,
    minPrinted,
    maxPrinted,
    unnumberedCount,
  }
}
