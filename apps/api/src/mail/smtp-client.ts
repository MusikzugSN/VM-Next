import { randomUUID } from 'node:crypto';
import { connect as netConnect, type Socket } from 'node:net';
import { connect as tlsConnect, type TLSSocket } from 'node:tls';

export type SmtpSecurity = 'tls' | 'starttls' | 'none';

export interface SmtpOptions {
  host: string;
  port: number;
  security: SmtpSecurity;
  user?: string;
  password?: string;
  helo?: string;
  timeoutMs?: number;
}

export interface MailMessage {
  from: string;
  to: string;
  subject: string;
  text: string;
  replyTo?: string;
}

export class SmtpError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

class Connection {
  private buffer = '';
  private waiting: ((line: string) => void) | null = null;
  private readonly lines: string[] = [];
  private failure: Error | null = null;

  constructor(public socket: Socket | TLSSocket) {
    this.attach(socket);
  }

  attach(socket: Socket | TLSSocket): void {
    this.socket = socket;
    socket.setEncoding('utf8');
    socket.on('data', (chunk: string) => {
      this.buffer += chunk;
      let index: number;
      while ((index = this.buffer.indexOf('\r\n')) >= 0) {
        const line = this.buffer.slice(0, index);
        this.buffer = this.buffer.slice(index + 2);
        if (this.waiting) {
          const resolve = this.waiting;
          this.waiting = null;
          resolve(line);
        } else this.lines.push(line);
      }
    });
    socket.on('error', (error) => (this.failure = error));
  }

  private nextLine(timeoutMs: number): Promise<string> {
    if (this.failure) return Promise.reject(this.failure);
    const queued = this.lines.shift();
    if (queued !== undefined) return Promise.resolve(queued);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiting = null;
        reject(new SmtpError(0, 'SMTP timeout'));
      }, timeoutMs);
      this.waiting = (line) => {
        clearTimeout(timer);
        resolve(line);
      };
      this.socket.once('close', () => {
        clearTimeout(timer);
        if (this.waiting) reject(this.failure ?? new SmtpError(0, 'SMTP connection closed'));
      });
    });
  }

  async reply(expected: number[], timeoutMs: number): Promise<string[]> {
    const lines: string[] = [];
    for (;;) {
      const line = await this.nextLine(timeoutMs);
      lines.push(line);
      if (line.length < 4 || line[3] !== '-') break;
    }
    const code = Number(lines[lines.length - 1].slice(0, 3));
    if (!expected.includes(code)) throw new SmtpError(code, `SMTP ${lines.join(' | ')}`);
    return lines;
  }

  write(data: string): void {
    this.socket.write(data);
  }
}

function encodeHeader(value: string): string {
  return /^[\x20-\x7e]*$/.test(value) ? value : `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

function address(value: string): string {
  const match = /<([^<>]+)>/.exec(value);
  return (match ? match[1] : value).trim();
}

function displayAddress(value: string): string {
  const match = /^([^<]*)<([^<>]+)>$/.exec(value.trim());
  if (!match || !match[1].trim()) return value.trim();
  return `${encodeHeader(match[1].trim().replace(/^"|"$/g, ''))} <${match[2].trim()}>`;
}

export function buildMessage(message: MailMessage, now = new Date()): string {
  const domain = address(message.from).split('@')[1] ?? 'localhost';
  const body = Buffer.from(message.text.replace(/\r?\n/g, '\r\n'), 'utf8').toString('base64').replace(/.{76}/g, '$&\r\n');
  const headers = [
    `From: ${displayAddress(message.from)}`,
    `To: ${displayAddress(message.to)}`,
    ...(message.replyTo ? [`Reply-To: ${displayAddress(message.replyTo)}`] : []),
    `Subject: ${encodeHeader(message.subject)}`,
    `Date: ${now.toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <${randomUUID()}@${domain}>`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    'Content-Transfer-Encoding: base64',
  ];
  return `${headers.join('\r\n')}\r\n\r\n${body}`;
}

function open(options: SmtpOptions): Promise<Socket | TLSSocket> {
  return new Promise((resolve, reject) => {
    const socket =
      options.security === 'tls'
        ? tlsConnect({ host: options.host, port: options.port, servername: options.host }, () => resolve(socket))
        : netConnect({ host: options.host, port: options.port }, () => resolve(socket));
    socket.once('error', reject);
  });
}

function upgrade(socket: Socket, host: string): Promise<TLSSocket> {
  return new Promise((resolve, reject) => {
    socket.removeAllListeners('data');
    const secure = tlsConnect({ socket, servername: host }, () => resolve(secure));
    secure.once('error', reject);
  });
}

export async function sendSmtp(options: SmtpOptions, message: MailMessage): Promise<void> {
  if ([message.to, message.from].some((address) => /[\r\n]/.test(address))) throw new Error('Line break in mail address');
  const timeout = options.timeoutMs ?? 15_000;
  const helo = options.helo ?? 'vm-web';
  const conn = new Connection(await open(options));
  try {
    await conn.reply([220], timeout);
    conn.write(`EHLO ${helo}\r\n`);
    let capabilities = await conn.reply([250], timeout);
    if (options.security === 'starttls') {
      conn.write('STARTTLS\r\n');
      await conn.reply([220], timeout);
      conn.attach(await upgrade(conn.socket as Socket, options.host));
      conn.write(`EHLO ${helo}\r\n`);
      capabilities = await conn.reply([250], timeout);
    }
    if (options.user) {
      const auth = capabilities.find((l) => /^250[- ]AUTH\b/i.test(l)) ?? '';
      if (/\bPLAIN\b/i.test(auth) || !/\bLOGIN\b/i.test(auth)) {
        conn.write(`AUTH PLAIN ${Buffer.from(`\0${options.user}\0${options.password ?? ''}`, 'utf8').toString('base64')}\r\n`);
        await conn.reply([235], timeout);
      } else {
        conn.write('AUTH LOGIN\r\n');
        await conn.reply([334], timeout);
        conn.write(`${Buffer.from(options.user, 'utf8').toString('base64')}\r\n`);
        await conn.reply([334], timeout);
        conn.write(`${Buffer.from(options.password ?? '', 'utf8').toString('base64')}\r\n`);
        await conn.reply([235], timeout);
      }
    }
    conn.write(`MAIL FROM:<${address(message.from)}>\r\n`);
    await conn.reply([250], timeout);
    conn.write(`RCPT TO:<${address(message.to)}>\r\n`);
    await conn.reply([250, 251], timeout);
    conn.write('DATA\r\n');
    await conn.reply([354], timeout);
    const data = buildMessage(message).replace(/^\./gm, '..');
    conn.write(`${data}\r\n.\r\n`);
    await conn.reply([250], timeout);
    conn.write('QUIT\r\n');
    await conn.reply([221], timeout).catch(() => undefined);
  } finally {
    conn.socket.destroy();
  }
}
