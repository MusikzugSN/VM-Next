import { createServer, type Server, type Socket } from 'node:net';
import { buildMessage, sendSmtp, SmtpError } from './smtp-client';

interface Session {
  commands: string[];
  data: string;
}

function fakeServer(options: { rejectRcpt?: boolean } = {}): Promise<{ server: Server; port: number; sessions: Session[] }> {
  const sessions: Session[] = [];
  const server = createServer((socket: Socket) => {
    const session: Session = { commands: [], data: '' };
    sessions.push(session);
    let inData = false;
    let buffer = '';
    socket.write('220 fake ESMTP\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString('utf8');
      let index: number;
      while ((index = buffer.indexOf('\r\n')) >= 0) {
        const line = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            socket.write('250 queued\r\n');
          } else session.data += `${line}\r\n`;
          continue;
        }
        session.commands.push(line);
        if (line.startsWith('EHLO')) socket.write('250-fake\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n');
        else if (line.startsWith('AUTH PLAIN')) socket.write('235 ok\r\n');
        else if (line.startsWith('MAIL FROM')) socket.write('250 ok\r\n');
        else if (line.startsWith('RCPT TO')) socket.write(options.rejectRcpt ? '550 no such user\r\n' : '250 ok\r\n');
        else if (line === 'DATA') {
          inData = true;
          socket.write('354 go\r\n');
        } else if (line === 'QUIT') {
          socket.write('221 bye\r\n');
          socket.end();
        }
      }
    });
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve({ server, port: (server.address() as { port: number }).port, sessions })));
}

describe('SMTP client (V-32)', () => {
  it('sends a UTF-8 mail with authentication', async () => {
    const { server, port, sessions } = await fakeServer();
    await sendSmtp({ host: '127.0.0.1', port, security: 'none', user: 'vm', password: 'geheim' }, { from: 'Musikverein <vm@example.org>', to: 'mia@example.org', subject: 'Bitte bestätige deinen Antrag', text: 'Hallo Mia,\n.\nGrüße' });
    server.close();
    const [session] = sessions;
    expect(session.commands).toEqual(['EHLO vm-web', `AUTH PLAIN ${Buffer.from('\0vm\0geheim').toString('base64')}`, 'MAIL FROM:<vm@example.org>', 'RCPT TO:<mia@example.org>', 'DATA', 'QUIT']);
    expect(session.data).toContain('Subject: =?UTF-8?B?');
    const body = session.data.split('\r\n\r\n')[1].replace(/\r\n/g, '');
    expect(Buffer.from(body, 'base64').toString('utf8')).toBe('Hallo Mia,\r\n.\r\nGrüße');
  });

  it('reports a refused recipient', async () => {
    const { server, port } = await fakeServer({ rejectRcpt: true });
    const error = await sendSmtp({ host: '127.0.0.1', port, security: 'none' }, { from: 'vm@example.org', to: 'x@example.org', subject: 'x', text: 'x' }).catch((e: unknown) => e);
    server.close();
    expect(error).toBeInstanceOf(SmtpError);
    expect((error as SmtpError).code).toBe(550);
  });

  it('encodes display names and wraps the body', () => {
    const raw = buildMessage({ from: 'Musikverein Größingen <vm@example.org>', to: 'a@example.org', subject: 'Hi', text: 'x'.repeat(200) }, new Date('2026-12-02T10:00:00Z'));
    expect(raw).toContain('From: =?UTF-8?B?');
    expect(raw).toContain('Subject: Hi');
    expect(raw).toContain('Date: Wed, 02 Dec 2026 10:00:00 +0000');
    expect(raw.split('\r\n\r\n')[1].split('\r\n').every((line) => line.length <= 76)).toBe(true);
  });

  it('refuses addresses with line breaks before connecting', async () => {
    await expect(sendSmtp({ host: '127.0.0.1', port: 1, security: 'none', user: undefined, password: undefined }, { from: 'vm@example.org', to: 'a@example.org\r\nRCPT TO:<b@example.org>', subject: 'x', text: 'y' })).rejects.toThrow('Line break');
  });
});
