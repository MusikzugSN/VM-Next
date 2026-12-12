export type NoticeBlock = { kind: 'title' | 'heading' | 'paragraph' | 'bullet'; text: string };

function inline(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label: string, url: string) => (label === url ? url : `${label} (${url})`))
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/(^|[^\\])\*([^*]+)\*/g, '$1$2')
    .replace(/\\(.)/g, '$1')
    .trim();
}

export function markdownBlocks(markdown: string): NoticeBlock[] {
  const blocks: NoticeBlock[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length) blocks.push({ kind: 'paragraph', text: inline(paragraph.join('\n')) });
    paragraph = [];
  };
  for (const raw of markdown.split('\n')) {
    const line = raw.trimEnd();
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    const bullet = /^\s*[-*]\s+(.*)$/.exec(line);
    if (!line.trim()) flush();
    else if (heading) {
      flush();
      blocks.push({ kind: heading[1].length === 1 ? 'title' : 'heading', text: inline(heading[2]) });
    } else if (bullet) {
      flush();
      blocks.push({ kind: 'bullet', text: inline(bullet[1]) });
    } else paragraph.push(line);
  }
  flush();
  return blocks.filter((b) => b.text);
}
