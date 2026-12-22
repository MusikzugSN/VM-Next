import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { e2eConfigured } from './env';
import { allAppPaths, concretePath, fallbackPath, hasParams } from './routes';

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const BLOCKING_IMPACT = ['serious', 'critical'];
const LINKS_FILE = join(__dirname, '../../../dist/web-e2e/links.json');

const paths = allAppPaths();
const staticPaths = paths.filter((path) => !hasParams(path));
const paramPaths = paths.filter(hasParams);

interface AxeViolation {
  id: string;
  impact: string | null;
  help: string;
  nodes: { target: string[]; html: string }[];
}

function seenLinks(): string[] {
  return existsSync(LINKS_FILE) ? (JSON.parse(readFileSync(LINKS_FILE, 'utf8')) as string[]) : [];
}

function rememberLinks(links: string[]): void {
  writeFileSync(LINKS_FILE, JSON.stringify([...new Set([...seenLinks(), ...links])]));
}

async function settle(page: Page): Promise<void> {
  await page.waitForLoadState('networkidle');
  await page.locator('h1').first().waitFor({ timeout: 15_000 });
  await page.waitForTimeout(300);
}

async function blockingViolations(page: Page): Promise<AxeViolation[]> {
  await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
  const violations = await page.evaluate(
    async (tags) => (await (window as unknown as { axe: { run: (ctx: Document, opts: object) => Promise<{ violations: AxeViolation[] }> } }).axe.run(document, { runOnly: { type: 'tag', values: tags } })).violations,
    AXE_TAGS,
  );
  return violations.filter((v) => BLOCKING_IMPACT.includes(v.impact ?? ''));
}

const describeViolations = (violations: AxeViolation[]): string =>
  violations.map((v) => `${v.id} (${v.impact}): ${v.help}\n    ${v.nodes.map((n) => `${n.target.join(' ')}  ${n.html}`).slice(0, 5).join('\n    ')}`).join('\n');

async function checkPage(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await settle(page);
  rememberLinks(await page.locator('a[href^="/"]').evaluateAll((anchors) => anchors.map((a) => a.getAttribute('href') ?? '')));
  const violations = await blockingViolations(page);
  expect(violations.map((v) => v.id), describeViolations(violations)).toEqual([]);
}

test.describe('Barrierefreiheit je Route (axe-core, WCAG 2.2 AA)', () => {
  test.skip(!e2eConfigured(), 'E2E_BASE_URL und E2E_PASSWORD fehlen');

  for (const path of staticPaths) {
    test(path, async ({ page }) => checkPage(page, path));
  }

  for (const template of paramPaths) {
    test(template, async ({ page }) => {
      const concrete = concretePath(template, seenLinks(), staticPaths);
      if (!concrete) test.info().annotations.push({ type: 'ohne Daten', description: 'Seite ohne Element geprüft' });
      await checkPage(page, concrete ?? fallbackPath(template));
    });
  }
});
