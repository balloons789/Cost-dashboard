// Pulls positioned text out of a PDF in the browser with pdf.js (npm i pdfjs-dist).
// The parser in sherwin.ts only needs {str, x, y} per page, with y growing downward.

import * as pdfjs from 'pdfjs-dist';
import type { PageText } from './sherwin';

// Vite: bundle the worker from node_modules. Other bundlers: point this at pdf.worker.min.mjs.
pdfjs.GlobalWorkerOptions.workerSrc = new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url).toString();

export async function pdfToPages(file: File): Promise<PageText[]> {
  return extractPages(pdfjs, new Uint8Array(await file.arrayBuffer()));
}

// Kept separate from the browser setup so the tests can run it in Node with the same pdf.js.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function extractPages(lib: any, data: Uint8Array): Promise<PageText[]> {
  const task = lib.getDocument({ data });
  const doc = await task.promise;
  const pages: PageText[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const { height } = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const items: PageText = [];
    for (const it of content.items as { str?: string; transform: number[]; height: number }[]) {
      if (!it.str || !it.str.trim()) continue;
      const x = it.transform[4], baseline = it.transform[5];
      // top of the text, measured from the top of the page
      items.push({ str: it.str, x, y: height - baseline - (it.height || 0) });
    }
    pages.push(items);
  }
  await task.destroy();
  return pages;
}
