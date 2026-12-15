import { downloadFileName } from '@vm-web/shared';

export function printPdf(pdf: Blob, doc: Document = document): Promise<void> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(pdf);
    const frame = doc.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.tabIndex = -1;
    frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
    let cleaned = false;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      frame.remove();
      URL.revokeObjectURL(url);
    };
    frame.onload = () => {
      const view = frame.contentWindow;
      if (!view) {
        cleanup();
        reject(new Error('print frame without window'));
        return;
      }
      view.addEventListener('afterprint', () => setTimeout(cleanup, 1000), { once: true });
      setTimeout(cleanup, 60_000);
      try {
        view.focus();
        view.print();
        resolve();
      } catch (error) {
        cleanup();
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    };
    frame.src = url;
    doc.body.appendChild(frame);
  });
}

export function openPdfTab(): { load(pdf: Blob): void; close(): void } {
  const tab = window.open('', '_blank');
  return {
    load(pdf: Blob) {
      const url = URL.createObjectURL(pdf);
      if (tab) tab.location.href = url;
      else window.location.assign(url);
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
    },
    close() {
      tab?.close();
    },
  };
}

export async function sharePdfs(pdfs: readonly { pdf: Blob; fileName: string }[], title: string): Promise<boolean> {
  const files = pdfs.map(({ pdf, fileName }) => new File([pdf], fileName, { type: 'application/pdf' }));
  if (!navigator.canShare?.({ files })) return false;
  try {
    await navigator.share({ files, title });
    return true;
  } catch {
    return true;
  }
}

export function pieceFileName(piece: { number: string | null; title: string; voice: { name: string } }): string {
  return downloadFileName([piece.number, piece.title, piece.voice.name].filter(Boolean).join(' – '), 'pdf');
}
