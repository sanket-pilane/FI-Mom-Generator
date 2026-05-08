import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs'
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.mjs?url'
import mammoth from 'mammoth'

(pdfjsLib as any).GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export interface LoadedMOMSourceFile {
  name: string
  text: string
}

export async function pickMOMSourceFile(): Promise<LoadedMOMSourceFile> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = '.txt,.md,.pdf,.docx,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    input.onchange = async () => {
      const file = input.files?.[0]
      if (!file) {
        reject('Open cancelled')
        return
      }

      try {
        resolve({ name: file.name, text: await extractFileText(file) })
      } catch (err) {
        reject(err)
      }
    }
    input.click()
  })
}

async function extractFileText(file: File) {
  const name = file.name.toLowerCase()
  if (name.endsWith('.pdf') || file.type === 'application/pdf') return extractPdfText(file)
  if (name.endsWith('.docx') || file.type.includes('wordprocessingml')) return extractDocxText(file)
  return file.text()
}

async function extractPdfText(file: File) {
  const data = new Uint8Array(await file.arrayBuffer())
  const pdf = await pdfjsLib.getDocument({ data }).promise
  const pages: string[] = []

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber)
    const content = await page.getTextContent()
    pages.push(content.items.map((item: any) => item.str).join(' '))
  }

  return pages.join('\n\n')
}

async function extractDocxText(file: File) {
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() })
  return result.value
}
