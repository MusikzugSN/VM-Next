import { formatEuro, type DonationParty, type DonationSettings, type ValidationError } from '@vm-web/shared';
import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import { germanDate, wrapText } from '../members-core/documents/text-layout';
import { ACCOUNTING_TEXTS } from './accounting-texts';
import { amountInWords } from './amount-in-words';

const T = ACCOUNTING_TEXTS.certificate;
const PAGE = { width: 595.28, height: 841.89, margin: 50 };
const WIDTH = PAGE.width - 2 * PAGE.margin;
const INK = rgb(0.09, 0.09, 0.11);
const LABEL = rgb(0.32, 0.32, 0.36);
const LINE_HEIGHT = 1.3;
const PADDING = 6;
const BOX = 9;
const SCALES = [1, 0.9, 0.8, 0.7];
const SIZES = { small: 7.5, body: 9, value: 10, title: 13 };

export interface DonationCertificateInput {
  settings: DonationSettings;
  issuer: DonationParty;
  donor: DonationParty;
  amountCents: number;
  donatedOn: string;
  issuedOn: string;
  number: string;
}

let printable: Promise<ReadonlySet<number>> | undefined;

async function loadPrintable(): Promise<ReadonlySet<number>> {
  const font = await (await PDFDocument.create()).embedFont(StandardFonts.Helvetica);
  return new Set(font.getCharacterSet());
}

export async function unprintableErrors(path: string, values: Record<string, string | null>): Promise<ValidationError[]> {
  const known = await (printable ??= loadPrintable());
  return Object.entries(values).flatMap(([name, value]) => ([...(value ?? '')].every((char) => known.has(char.codePointAt(0) ?? 0)) ? [] : [{ path: `${path}/${name}`, code: 'unprintable' }]));
}

interface TextStyle {
  size?: number;
  font?: PDFFont;
  color?: ReturnType<typeof rgb>;
}

class CertificatePage {
  private y = PAGE.height - PAGE.margin;

  constructor(
    private readonly page: PDFPage,
    private readonly regular: PDFFont,
    private readonly bold: PDFFont,
    private readonly scale: number,
  ) {}

  gap(height: number): void {
    this.y -= height * this.scale;
  }

  paragraph(text: string, style: TextStyle = {}, x = PAGE.margin): void {
    this.y -= this.draw(text, x, this.y, PAGE.margin + WIDTH - x, style);
  }

  heading(text: string): void {
    this.paragraph(text, { size: SIZES.title, font: this.bold });
  }

  right(text: string): void {
    const width = this.regular.widthOfTextAtSize(text, SIZES.small * this.scale);
    this.draw(text, PAGE.margin + WIDTH - width, this.y, width + 1, { size: SIZES.small, color: LABEL });
  }

  frame(cells: readonly { label: string; value: string; share: number }[]): void {
    const top = this.y;
    let x = PAGE.margin;
    const drawn = cells.map(({ label, value, share }) => {
      const width = WIDTH * share;
      const labelHeight = this.draw(label, x + PADDING, top - PADDING, width - 2 * PADDING, { size: SIZES.small, color: LABEL });
      const height = labelHeight + 3 + this.draw(value, x + PADDING, top - PADDING - labelHeight - 3, width - 2 * PADDING, { size: SIZES.value, font: this.bold });
      const cell = { x, width, height: height + 2 * PADDING };
      x += width;
      return cell;
    });
    const height = Math.max(...drawn.map((cell) => cell.height));
    for (const cell of drawn) this.page.drawRectangle({ x: cell.x, y: top - height, width: cell.width, height, borderColor: INK, borderWidth: 0.6 });
    this.y = top - height;
  }

  checked(text: string): void {
    this.box(PAGE.margin, true);
    this.paragraph(text, {}, PAGE.margin + BOX + 8);
  }

  answer(text: string, yes: string, no: string): void {
    const [yesX, noX] = [PAGE.margin + WIDTH - 110, PAGE.margin + WIDTH - 45];
    this.draw(yes, yesX, this.y, 30, {});
    this.box(yesX + 18, true);
    this.draw(no, noX, this.y, 30, {});
    this.box(noX + 26, false);
    this.paragraph(text);
  }

  signature(placeAndDate: string, signer: string): void {
    this.paragraph(placeAndDate, { size: SIZES.value });
    this.page.drawLine({ start: { x: PAGE.margin, y: this.y }, end: { x: PAGE.margin + WIDTH, y: this.y }, thickness: 0.6, color: INK });
    this.gap(3);
    const signerHeight = this.draw(signer, PAGE.margin + WIDTH / 2, this.y, WIDTH / 2, { size: SIZES.small });
    this.y -= Math.max(signerHeight, this.draw(T.signature, PAGE.margin, this.y, WIDTH / 2 - PADDING, { size: SIZES.small, color: LABEL }));
  }

  get overflow(): boolean {
    return this.y < PAGE.margin;
  }

  private box(x: number, checked: boolean): void {
    const y = this.y - BOX - 0.5;
    this.page.drawRectangle({ x, y, width: BOX, height: BOX, borderColor: INK, borderWidth: 0.8 });
    if (!checked) return;
    this.page.drawLine({ start: { x: x + 2, y: y + 2 }, end: { x: x + BOX - 2, y: y + BOX - 2 }, thickness: 1.2, color: INK });
    this.page.drawLine({ start: { x: x + 2, y: y + BOX - 2 }, end: { x: x + BOX - 2, y: y + 2 }, thickness: 1.2, color: INK });
  }

  private draw(text: string, x: number, top: number, width: number, { size: fullSize = SIZES.body, font = this.regular, color = INK }: TextStyle): number {
    const size = fullSize * this.scale;
    const lines = wrapText(text, width, (part) => font.widthOfTextAtSize(part, size));
    lines.forEach((line, index) => this.page.drawText(line, { x, y: top - size - index * size * LINE_HEIGHT, size, font, color }));
    return lines.length * size * LINE_HEIGHT;
  }
}

const address = (party: DonationParty): string => `${party.name}\n${party.street}\n${party.postalCode} ${party.city}`;

function noticeText({ notice, noticeOn, purposes, taxOffice, taxNumber, assessmentPeriod }: DonationSettings): string {
  const values = { purposes: purposes ?? '', taxOffice: taxOffice ?? '', taxNumber: taxNumber ?? '', noticeOn: germanDate(noticeOn ?? '') };
  return notice === 'exemption' ? T.exemption({ ...values, assessmentPeriod: assessmentPeriod ?? '' }) : T.statutes(values);
}

export async function donationCertificatePdf(input: DonationCertificateInput): Promise<Uint8Array> {
  for (const scale of SCALES) {
    const bytes = await onOnePage(input, scale);
    if (bytes) return bytes;
  }
  throw new Error('The donation certificate does not fit on one page');
}

async function onOnePage({ settings, issuer, donor, amountCents, donatedOn, issuedOn, number }: DonationCertificateInput, scale: number): Promise<Uint8Array | null> {
  const doc = await PDFDocument.create();
  doc.setTitle(T.title);
  doc.setCreator('VM-Web');
  const page = new CertificatePage(doc.addPage([PAGE.width, PAGE.height]), await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold), scale);

  page.right(T.number(number));
  page.gap(12);
  page.frame([{ label: T.issuer, value: address(issuer), share: 1 }]);
  page.gap(14);
  page.heading(T.title);
  page.paragraph(T.subtitle);
  page.gap(10);
  page.frame([{ label: T.donor, value: address(donor), share: 1 }]);
  page.frame([
    { label: T.amount, value: formatEuro(amountCents), share: 0.28 },
    { label: T.amountInWords, value: `X ${amountInWords(amountCents)} X`, share: 0.5 },
    { label: T.donatedOn, value: germanDate(donatedOn), share: 0.22 },
  ]);
  page.gap(14);
  page.answer(T.waiver, T.yes, T.no);
  page.gap(10);
  page.checked(noticeText(settings));
  page.gap(10);
  page.paragraph(T.use(settings.purposes ?? ''));
  if (settings.feesExcluded) {
    page.gap(8);
    page.paragraph(T.feesOnly);
    page.checked(T.noFee);
  }
  page.gap(40);
  page.signature(`${issuer.city}, ${germanDate(issuedOn)}`, [settings.signer, settings.signerRole].filter(Boolean).join(', '));
  page.gap(14);
  page.paragraph(T.hint, { size: 8 });
  page.paragraph(T.liability, { size: 8 });
  page.gap(5);
  page.paragraph(T.validity, { size: 8 });
  return page.overflow ? null : doc.save();
}
