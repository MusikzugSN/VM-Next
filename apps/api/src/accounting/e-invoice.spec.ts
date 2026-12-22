import { PDFDocument } from 'pdf-lib';
import { parseInvoiceXml, readInvoice, receiptMime } from './e-invoice';

const CII = `<?xml version="1.0"?><!-- <SellerTradeParty><Name>Falsch</Name></SellerTradeParty> -->
<rsm:CrossIndustryInvoice xmlns:rsm="urn:un"><rsm:ExchangedDocument><ram:ID>1</ram:ID><ram:TypeCode>380</ram:TypeCode>
<ram:IssueDateTime><udt:DateTimeString format="102">20261203</udt:DateTimeString></ram:IssueDateTime></rsm:ExchangedDocument>
<ram:SellerTradeParty><ram:ID>7</ram:ID><ram:Name>Musikhaus M&#252;ller &amp; Sohn</ram:Name></ram:SellerTradeParty>
<ram:SpecifiedTradeSettlementHeaderMonetarySummation><ram:GrandTotalAmount>1234.56</ram:GrandTotalAmount></ram:SpecifiedTradeSettlementHeaderMonetarySummation>
</rsm:CrossIndustryInvoice>`;

const UBL = (root: string) => `<${root} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${root}-2"><cbc:IssueDate>2026-11-30</cbc:IssueDate>
<cac:AccountingSupplierParty><cac:Party><cac:PartyName><cbc:Name>Notenversand</cbc:Name></cac:PartyName></cac:Party></cac:AccountingSupplierParty>
<cac:LegalMonetaryTotal><cbc:TaxInclusiveAmount currencyID="EUR">89.9</cbc:TaxInclusiveAmount></cac:LegalMonetaryTotal></${root}>`;

describe('E-Rechnung', () => {
  it('reads issuer, date and total from CII and UBL', () => {
    expect(parseInvoiceXml(CII)).toEqual({ issuer: 'Musikhaus Müller & Sohn', issuedOn: '2026-12-03', amountCents: 123456 });
    expect(parseInvoiceXml(UBL('Invoice'))).toEqual({ issuer: 'Notenversand', issuedOn: '2026-11-30', amountCents: 8990 });
  });

  it('counts a credit note negative', () => {
    expect(parseInvoiceXml(UBL('CreditNote'))?.amountCents).toBe(-8990);
    expect(parseInvoiceXml(CII.replace('>380<', '>381<'))?.amountCents).toBe(-123456);
  });

  it('leaves out what it cannot read and rejects other XML', () => {
    expect(parseInvoiceXml(CII.replace('20261203', '20261399').replace('1234.56', 'viel'))).toEqual({ issuer: 'Musikhaus Müller & Sohn', issuedOn: null, amountCents: null });
    expect(parseInvoiceXml('<svg><script>1</script></svg>')).toBeNull();
    expect(receiptMime(Buffer.from('<html><Invoice></Invoice></html>'))).toBeNull();
  });

  it('finds the invoice attached to a PDF', async () => {
    const pdf = await PDFDocument.create();
    pdf.addPage();
    const plain = await pdf.save();
    await pdf.attach(Buffer.from(CII), 'factur-x.xml', { mimeType: 'text/xml' });
    const bytes = await pdf.save();
    expect(receiptMime(bytes)?.mime).toBe('application/pdf');
    expect(await readInvoice(bytes, 'application/pdf')).toMatchObject({ format: 'zugferd', data: { amountCents: 123456 } });
    expect(await readInvoice(plain, 'application/pdf')).toBeNull();
    expect(await readInvoice(Buffer.from(UBL('Invoice')), 'application/xml')).toMatchObject({ format: 'xrechnung' });
  });
});
