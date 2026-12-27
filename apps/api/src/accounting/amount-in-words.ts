const SMALL = ['null', 'ein', 'zwei', 'drei', 'vier', 'fünf', 'sechs', 'sieben', 'acht', 'neun', 'zehn', 'elf', 'zwölf', 'dreizehn', 'vierzehn', 'fünfzehn', 'sechzehn', 'siebzehn', 'achtzehn', 'neunzehn'];
const TENS = ['', '', 'zwanzig', 'dreißig', 'vierzig', 'fünfzig', 'sechzig', 'siebzig', 'achtzig', 'neunzig'];
const LARGE = [
  { value: 1_000_000_000, one: 'eine Milliarde', many: 'Milliarden' },
  { value: 1_000_000, one: 'eine Million', many: 'Millionen' },
];

function belowHundred(value: number): string {
  if (value < SMALL.length) return SMALL[value];
  const [tens, ones] = [Math.floor(value / 10), value % 10];
  return ones ? `${SMALL[ones]}und${TENS[tens]}` : TENS[tens];
}

function belowThousand(value: number): string {
  const [hundreds, rest] = [Math.floor(value / 100), value % 100];
  if (!hundreds) return belowHundred(rest);
  return `${SMALL[hundreds]}hundert${rest ? belowHundred(rest) : ''}`;
}

function belowMillion(value: number): string {
  const [thousands, rest] = [Math.floor(value / 1000), value % 1000];
  if (!thousands) return belowThousand(rest);
  return `${belowThousand(thousands)}tausend${rest ? belowThousand(rest) : ''}`;
}

function numberInWords(value: number): string {
  const words: string[] = [];
  let rest = value;
  for (const unit of LARGE) {
    const count = Math.floor(rest / unit.value);
    rest %= unit.value;
    if (count) words.push(count === 1 ? unit.one : `${belowMillion(count)} ${unit.many}`);
  }
  if (rest || !words.length) words.push(belowMillion(rest));
  return words.join(' ');
}

export function amountInWords(amountCents: number): string {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) throw new RangeError('Only whole, non-negative cents have words');
  const [euros, cents] = [Math.floor(amountCents / 100), amountCents % 100];
  const whole = `${numberInWords(euros)} Euro`;
  return cents ? `${whole} und ${numberInWords(cents)} Cent` : whole;
}
