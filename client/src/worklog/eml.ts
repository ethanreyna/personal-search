// Reads .eml files in the browser. Only standard RFC 5322 headers are used, so
// this doesn't depend on the layout of Proton's export metadata. Bodies are
// read only for the few messages that need them, and nothing is uploaded.
import PostalMime from 'postal-mime';
import type { MailMessage } from './types';

export interface Address {
  name: string;
  address: string;
}

/** Decodes RFC 2047 encoded words: "=?UTF-8?B?...?=" and "=?utf-8?Q?...?=". */
export function decodeWords(s: string): string {
  return s
    .replace(/(=\?[^?]+\?[bq]\?[^?]*\?=)\s+(?==\?)/gi, '$1')
    .replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=/gi, (whole, charset: string, enc: string, text: string) => {
      try {
        let bytes: Uint8Array;
        if (enc.toLowerCase() === 'b') {
          const bin = atob(text);
          bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
        } else {
          const raw = text.replace(/_/g, ' ').replace(/=([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
          bytes = Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
        }
        return new TextDecoder(charset.replace(/\*.*$/, '')).decode(bytes);
      } catch {
        return whole;
      }
    });
}

/** Splits a header block into lower-cased names → first value, with folded lines joined. */
export function parseHeaderBlock(block: string): Map<string, string> {
  const out = new Map<string, string>();
  const unfolded = block.replace(/\r?\n[ \t]+/g, ' ');
  for (const line of unfolded.split(/\r?\n/)) {
    const i = line.indexOf(':');
    if (i <= 0) continue;
    const name = line.slice(0, i).trim().toLowerCase();
    if (!out.has(name)) out.set(name, line.slice(i + 1).trim());
  }
  return out;
}

/** "Name <a@b.c>, other@d.e" → addresses. Commas inside quotes don't split. */
export function parseAddresses(value: string | undefined): Address[] {
  if (!value) return [];
  const parts: string[] = [];
  let cur = '';
  let quoted = false;
  let angle = false;
  for (const ch of decodeWords(value)) {
    if (ch === '"') quoted = !quoted;
    if (!quoted && ch === '<') angle = true;
    if (!quoted && ch === '>') angle = false;
    if (ch === ',' && !quoted && !angle) {
      parts.push(cur);
      cur = '';
    } else cur += ch;
  }
  parts.push(cur);
  return parts
    .map((p) => {
      const m = p.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
      if (m) return { name: m[1].trim(), address: m[2].trim().toLowerCase() };
      const bare = p.trim().replace(/^<|>$/g, '');
      return { name: '', address: bare.toLowerCase() };
    })
    .filter((a) => a.address.includes('@'));
}

async function fallbackId(parts: string[]): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(parts.join('\n')));
  return `<sha256-${Array.from(new Uint8Array(digest).slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('')}@local>`;
}

export interface HeaderInfo extends MailMessage {
  /** Addresses this message was delivered to, for spotting your own address. */
  deliveredTo: string[];
}

/** Reads just the headers of an .eml file (the first 64 KB is plenty). */
export async function readHeaders(file: Blob): Promise<HeaderInfo | null> {
  const head = await file.slice(0, 65536).text();
  const end = head.search(/\r?\n\r?\n/);
  const h = parseHeaderBlock(end >= 0 ? head.slice(0, end) : head);
  const from = parseAddresses(h.get('from'))[0];
  const dateRaw = h.get('date');
  const date = dateRaw ? new Date(dateRaw.replace(/\s*\([^)]*\)\s*$/, '')) : null;
  if (!from || !date || Number.isNaN(date.getTime())) return null;
  const subject = decodeWords(h.get('subject') ?? '').replace(/\s+/g, ' ').trim();
  const to = [...parseAddresses(h.get('to')), ...parseAddresses(h.get('cc'))];
  const messageId = h.get('message-id')?.trim() || (await fallbackId([date.toISOString(), from.address, subject]));
  return {
    messageId,
    date: date.toISOString(),
    fromName: from.name,
    fromAddress: from.address,
    to,
    subject,
    sent: false,
    deliveredTo: [...parseAddresses(h.get('delivered-to')), ...parseAddresses(h.get('x-original-to'))].map((a) => a.address),
  };
}

/** Plain text of the message body. */
export async function readBody(file: Blob): Promise<string> {
  const email = await PostalMime.parse(await file.arrayBuffer());
  if (email.text?.trim()) return email.text;
  return (email.html ?? '')
    .replace(/<(?:style|script)[\s\S]*?<\/(?:style|script)>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(?:p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, ' ');
}

/** Every .eml file in a dropped folder (drag and drop gives entries, not a file list). */
export async function filesFromDrop(items: DataTransferItemList): Promise<File[]> {
  const out: File[] = [];
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      if (entry.name.toLowerCase().endsWith('.eml')) {
        out.push(await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej)));
      }
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (!batch.length) break;
      for (const e of batch) await walk(e);
    }
  };
  const entries = Array.from(items)
    .map((i) => i.webkitGetAsEntry?.())
    .filter((e): e is FileSystemEntry => !!e);
  for (const e of entries) await walk(e);
  return out;
}
