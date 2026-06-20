import { useCallback, useRef, useState } from 'react'
import { PDFDocument } from 'pdf-lib'
import { buildPageResolver, parsePageSelection, sanitizeFileName } from './pageSelection.js'
import { detectPageNumbering } from './pageNumberDetection.js'

// ---- Edit these two before deploying ----
const AUTHOR_NAME = 'Prachi '
const AUTHOR_EMAIL = 'prachi29250@gmail.com'
// ------------------------------------------

export default function App() {
  const [file, setFile] = useState(null)
  const [pdfBytes, setPdfBytes] = useState(null)
  const [pageCount, setPageCount] = useState(null)
  const [numbering, setNumbering] = useState(null) 
  const [rangeInput, setRangeInput] = useState('')
  const [titleInput, setTitleInput] = useState('')
  const [status, setStatus] = useState(null) 
  const [isLoadingFile, setIsLoadingFile] = useState(false)
  const [isAnalyzing, setIsAnalyzing] = useState(false)
  const [isExtracting, setIsExtracting] = useState(false)
  const [isDragOver, setIsDragOver] = useState(false)
  const fileInputRef = useRef(null)

  const resetFile = useCallback(() => {
    setFile(null)
    setPdfBytes(null)
    setPageCount(null)
    setNumbering(null)
    setRangeInput('')
    setTitleInput('')
    setStatus(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }, [])

  const loadFile = useCallback(async (selectedFile) => {
    if (!selectedFile) return
    if (selectedFile.type !== 'application/pdf' && !selectedFile.name.toLowerCase().endsWith('.pdf')) {
      setStatus({ type: 'error', message: 'Please choose a .pdf file.' })
      return
    }

    setIsLoadingFile(true)
    setStatus(null)
    try {
      const buffer = await selectedFile.arrayBuffer()
      const bytes = new Uint8Array(buffer)
      const doc = await PDFDocument.load(bytes, { ignoreEncryption: true })
      const count = doc.getPageCount()

      setFile(selectedFile)
      setPdfBytes(bytes)
      setPageCount(count)
      setTitleInput(selectedFile.name.replace(/\.pdf$/i, ''))
      setIsLoadingFile(false)

      setIsAnalyzing(true)
      const result = await detectPageNumbering(bytes, count)
      setNumbering(result)
      setIsAnalyzing(false)
    } catch (err) {
      console.error(err)
      setStatus({ type: 'error', message: 'Could not read that PDF. It may be corrupted or password-protected.' })
      setIsLoadingFile(false)
      setIsAnalyzing(false)
    }
  }, [])

  const handleFileInputChange = (e) => {
    loadFile(e.target.files?.[0])
  }

  const handleDrop = (e) => {
    e.preventDefault()
    setIsDragOver(false)
    loadFile(e.dataTransfer.files?.[0])
  }

  const handleExtract = async () => {
    if (!pdfBytes || !pageCount || !numbering) return

    const resolve = buildPageResolver(numbering, pageCount)
    const { pages, error } = parsePageSelection(rangeInput, resolve)
    if (error) {
      setStatus({ type: 'error', message: error })
      return
    }
    if (!titleInput.trim()) {
      setStatus({ type: 'error', message: 'Enter a title for the new PDF.' })
      return
    }

    setIsExtracting(true)
    setStatus(null)
    try {
      const srcDoc = await PDFDocument.load(pdfBytes, { ignoreEncryption: true })
      const newDoc = await PDFDocument.create()
      const copiedPages = await newDoc.copyPages(srcDoc, pages)
      copiedPages.forEach((p) => newDoc.addPage(p))
      newDoc.setTitle(titleInput.trim())

      const outBytes = await newDoc.save()
      const blob = new Blob([outBytes], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `${sanitizeFileName(titleInput)}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)

      setStatus({
        type: 'success',
        message: `Done — extracted ${pages.length} page${pages.length === 1 ? '' : 's'} into "${sanitizeFileName(titleInput)}.pdf" and started the download.`,
      })
    } catch (err) {
      console.error(err)
      setStatus({ type: 'error', message: 'Something went wrong while building the PDF. Please try again.' })
    } finally {
      setIsExtracting(false)
    }
  }

  const numberingBanner = () => {
    if (isAnalyzing) return { type: 'info', message: 'Checking whether this PDF has printed page numbers…' }
    if (!numbering) return null
    if (numbering.mode === 'printed') {
      const unnumbered = numbering.unnumberedCount
      return {
        type: 'info',
        message: `Page numbering: using the printed page numbers found in this PDF (${numbering.minPrinted}-${numbering.maxPrinted})${unnumbered ? `. ${unnumbered} page${unnumbered === 1 ? '' : 's'} had no printed number and can't be selected directly.` : '.'}`,
      }
    }
    return {
      type: 'info',
      message: 'Page numbering: no printed page numbers detected — using position in the file (page 1 = first page).',
    }
  }

  const banner = numberingBanner()
  const readyToExtract = pdfBytes && pageCount && numbering && !isAnalyzing

  return (
    <>
      <header className="topbar">
        <div className="brand">
          <span className="brand-mark">⌗</span>
          <span className="brand-name">Page Extractor</span>
        </div>
        <a className="hero-credit" href="https://digitalheroesco.com" target="_blank" rel="noopener noreferrer">
          Built for Digital Heroes
        </a>
      </header>

      <main>
        <section className="intro">
          <p className="eyebrow">No upload to any server · 100% in your browser</p>
          <h1>Pull exact pages out of any PDF.</h1>
          <p className="sub">
            Upload a PDF, type the pages or ranges you want — like <code>9, 12, 15-20, 25-28</code> — name the
            result, and download a brand-new PDF with just those pages, in that order. If the PDF has printed page
            numbers, the tool uses those; otherwise it counts pages by position automatically.
          </p>
        </section>

        {!file && (
          <section
            className={`dropzone${isDragOver ? ' drag-over' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => { e.preventDefault(); setIsDragOver(true) }}
            onDragLeave={() => setIsDragOver(false)}
            onDrop={handleDrop}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click() }}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="application/pdf,.pdf"
              hidden
              onChange={handleFileInputChange}
            />
            <div className="dropzone-inner">
              <span className="dropzone-icon">＋</span>
              <p><strong>{isLoadingFile ? 'Reading PDF…' : 'Click to choose a PDF'}</strong> {!isLoadingFile && 'or drag one here'}</p>
              <p className="hint">Only .pdf files. Nothing is uploaded anywhere.</p>
            </div>
          </section>
        )}

        {file && pageCount && (
          <section className="workspace">
            <div className="workspace-bar">
              <p className="file-meta">{file.name} · {pageCount} page{pageCount === 1 ? '' : 's'}</p>
              <button className="btn ghost" onClick={resetFile}>Choose a different PDF</button>
            </div>

            {banner && <div className={`status ${banner.type}`} style={{ marginBottom: 22 }}>{banner.message}</div>}

            <div className="form-grid">
              <label className="field">
                <span className="field-label">Pages to extract</span>
                <input
                  type="text"
                  className="field-input"
                  placeholder="e.g. 9, 12, 15-20, 25-28"
                  value={rangeInput}
                  onChange={(e) => setRangeInput(e.target.value)}
                  disabled={!readyToExtract}
                />
                <span className="field-hint">Single pages and ranges, separated by commas.</span>
              </label>

              <label className="field">
                <span className="field-label">Title for the new PDF</span>
                <input
                  type="text"
                  className="field-input"
                  placeholder="e.g. Chapter 3 Notes"
                  value={titleInput}
                  onChange={(e) => setTitleInput(e.target.value)}
                  disabled={!readyToExtract}
                />
                <span className="field-hint">Used as the PDF's title and the downloaded file name.</span>
              </label>
            </div>

            <button className="btn primary extract-btn" onClick={handleExtract} disabled={!readyToExtract || isExtracting}>
              {isExtracting ? 'Building PDF…' : 'Extract pages & download'}
            </button>
          </section>
        )}

        {status && (
          <section className={`status ${status.type}`}>{status.message}</section>
        )}
      </main>

      <footer className="footer">
        <div className="footer-row">
          <span className="footer-name">Built by — <strong>{AUTHOR_NAME}</strong></span>
          <a className="footer-email" href={`mailto:${AUTHOR_EMAIL}`}>{AUTHOR_EMAIL}</a>
        </div>
        <a className="hero-credit footer-credit" href="https://digitalheroesco.com" target="_blank" rel="noopener noreferrer">
          Built for Digital Heroes
        </a>
      </footer>
    </>
  )
}
