import * as pdfjs from "pdfjs-dist";
import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

// pdf.js parses in its own worker, bundled by Vite from the package
pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

/** pdf.js's own resources, copied into the app at `pdfjs/` (see `pdfjsResources` in vite.config.ts). */
const resources = (folder: string) => new URL(`pdfjs/${folder}/`, document.baseURI).href;

/**
 * Opens a PDF with everything pdf.js may need: the image decoders of scanned pages (JBIG2,
 * JPEG 2000), the standard fonts a PDF may name without embedding them, the character maps
 * of CJK fonts and the CMYK colour profile. Without them such pages come out blank or fail to open.
 */
export function openPdf(source: { url: string } | { data: Uint8Array }) {
  return pdfjs.getDocument({
    ...source,
    cMapUrl: resources("cmaps"),
    cMapPacked: true,
    standardFontDataUrl: resources("standard_fonts"),
    wasmUrl: resources("wasm"),
    // CMYK colours (print-ready PDFs) through a real colour profile instead of a rough guess
    iccUrl: resources("iccs"),
  });
}

export type { PDFDocumentLoadingTask, PDFDocumentProxy } from "pdfjs-dist";
