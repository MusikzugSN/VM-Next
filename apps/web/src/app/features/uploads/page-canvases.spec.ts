import type { PDFPageProxy } from 'pdfjs-dist';

import { PageCanvases } from './page-canvases';

describe('PageCanvases', () => {
  const settled = () => new Promise((resolve) => setTimeout(resolve));
  const cancel = vi.fn();
  const cleanup = vi.fn();
  const render = vi.fn(() => ({ promise: Promise.resolve(), cancel }));
  const page = { getViewport: ({ scale }: { scale: number }) => ({ width: 100 * scale, height: 200 * scale }), render, cleanup } as unknown as PDFPageProxy;
  const canvas = () => document.createElement('canvas');

  beforeEach(() => vi.clearAllMocks());

  it('draws a page once and reports its aspect ratio', async () => {
    const ratioKnown = vi.fn();
    const pages = new PageCanvases(500, async () => page, ratioKnown);
    const target = canvas();
    await Promise.all([pages.show(1, target), pages.show(1, target)]);
    expect(render).toHaveBeenCalledTimes(1);
    expect(ratioKnown).toHaveBeenCalledWith(1, 0.5);
    expect([target.width, target.height]).toEqual([500, 1000]);
  });

  it('frees a page that leaves the view and draws it again later', async () => {
    const pages = new PageCanvases(500, async () => page, vi.fn());
    const target = canvas();
    await pages.show(1, target);
    pages.hide(1);
    expect([target.width, target.height]).toEqual([0, 0]);
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(cleanup).toHaveBeenCalledTimes(1);
    await pages.show(1, target);
    expect(target.width).toBe(500);
  });

  it('does not draw a page that left the view while it was loading', async () => {
    const loading: ((page: PDFPageProxy) => void)[] = [];
    const pages = new PageCanvases(500, () => new Promise((resolve) => loading.push(resolve)), vi.fn());
    const target = canvas();
    void pages.show(1, target);
    pages.hide(1);
    void pages.show(1, target);
    loading.forEach((finish) => finish(page));
    await settled();
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('tries a page again after an error', async () => {
    const loadPage = vi.fn<() => Promise<PDFPageProxy>>().mockRejectedValueOnce(new Error('broken')).mockResolvedValue(page);
    const pages = new PageCanvases(500, loadPage, vi.fn());
    await pages.show(1, canvas());
    await pages.show(1, canvas());
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('frees all pages', async () => {
    const pages = new PageCanvases(500, async () => page, vi.fn());
    const targets = [canvas(), canvas()];
    await Promise.all(targets.map((target, i) => pages.show(i + 1, target)));
    pages.clear();
    expect(targets.map((target) => target.width)).toEqual([0, 0]);
  });
});
