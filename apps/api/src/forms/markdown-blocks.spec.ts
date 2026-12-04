import { markdownBlocks } from './markdown-blocks';

describe('markdownBlocks (V-47)', () => {
  it('turns the rendered privacy policy into headings, paragraphs and bullets without markdown syntax', () => {
    const blocks = markdownBlocks('# Datenschutzerklärung\n\nVerein e\\.V\\. ist **verantwortlich**.\nZeile 2\n\n## Rechte\n\n- Auskunft\n- [Website](https://x.example)\n');
    expect(blocks).toEqual([
      { kind: 'title', text: 'Datenschutzerklärung' },
      { kind: 'paragraph', text: 'Verein e.V. ist verantwortlich.\nZeile 2' },
      { kind: 'heading', text: 'Rechte' },
      { kind: 'bullet', text: 'Auskunft' },
      { kind: 'bullet', text: 'Website (https://x.example)' },
    ]);
  });
});
