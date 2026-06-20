// Builds a function that turns a user-typed page number into a 0-based
// positional index into the source PDF, depending on which numbering mode
// was detected.
export function buildPageResolver(numbering, totalPages) {
  if (numbering.mode === 'printed') {
    return (n) => {
      if (numbering.mapping.has(n)) {
        return { index: numbering.mapping.get(n), error: null }
      }
      return {
        index: null,
        error: `Page ${n} isn't a printed page number in this PDF (printed numbers run ${numbering.minPrinted}-${numbering.maxPrinted}).`,
      }
    }
  }
  // positional fallback
  return (n) => {
    if (n >= 1 && n <= totalPages) {
      return { index: n - 1, error: null }
    }
    return {
      index: null,
      error: `Page ${n} is out of range — this PDF has ${totalPages} page${totalPages === 1 ? '' : 's'}.`,
    }
  }
}

// Parses input like "9, 12, 15-20, 25-28" into a list of 0-based page indices,
// in the exact order the user typed them, using the given resolver.
export function parsePageSelection(input, resolve) {
  const trimmed = (input || '').trim()

  if (!trimmed) {
    return { pages: null, error: 'Enter at least one page number or range, e.g. 9, 12, 15-20.' }
  }

  const parts = trimmed.split(',').map((s) => s.trim()).filter(Boolean)
  if (parts.length === 0) {
    return { pages: null, error: 'Enter at least one page number or range, e.g. 9, 12, 15-20.' }
  }

  const pages = []

  for (const part of parts) {
    const rangeMatch = part.match(/^(\d+)\s*-\s*(\d+)$/)
    const singleMatch = part.match(/^(\d+)$/)

    if (rangeMatch) {
      let start = parseInt(rangeMatch[1], 10)
      let end = parseInt(rangeMatch[2], 10)
      if (start > end) [start, end] = [end, start]
      for (let n = start; n <= end; n++) {
        const { index, error } = resolve(n)
        if (error) return { pages: null, error }
        pages.push(index)
      }
    } else if (singleMatch) {
      const n = parseInt(singleMatch[1], 10)
      const { index, error } = resolve(n)
      if (error) return { pages: null, error }
      pages.push(index)
    } else {
      return {
        pages: null,
        error: `Couldn't understand "${part}". Use a single page (9) or a range (15-20).`,
      }
    }
  }

  return { pages, error: null }
}

export function sanitizeFileName(name) {
  const cleaned = (name || '').trim().replace(/[\\/:*?"<>|]+/g, '-').slice(0, 120)
  return cleaned || 'extracted'
}
