import { inflateSync, unzlibSync, unzipSync } from 'fflate';

export interface ParsedInventoryLineItem {
  id: string;
  name: string;
  sku?: string;
  category?: string;
  quantity: number;
  unit: string;
  unitPrice?: number;
  totalPrice?: number;
  vatRate?: number;
  amountBasis?: 'net' | 'gross';
}

export interface ParsedDocumentExtraction {
  items: ParsedInventoryLineItem[];
  currency?: string;
  documentDate?: string;
  partnerName?: string;
  rawTextPreview?: string;
}

interface PdfTextRun {
  x: number;
  y: number;
  text: string;
  pageIndex: number;
}

// WinAnsi (Windows-1252) mapping for bytes 0x80..0x9F
const WIN_ANSI_HIGH: Record<number, number> = {
  0x80: 0x20ac, // €
  0x82: 0x201a,
  0x83: 0x0192,
  0x84: 0x201e,
  0x85: 0x2026,
  0x86: 0x2020,
  0x87: 0x2021,
  0x88: 0x02c6,
  0x89: 0x2030,
  0x8a: 0x0160,
  0x8b: 0x2039,
  0x8c: 0x0152,
  0x8e: 0x017d,
  0x91: 0x2018,
  0x92: 0x2019,
  0x93: 0x201c,
  0x94: 0x201d,
  0x95: 0x2022,
  0x96: 0x2013,
  0x97: 0x2014,
  0x98: 0x02dc,
  0x99: 0x2122,
  0x9a: 0x0161,
  0x9b: 0x203a,
  0x9c: 0x0153,
  0x9e: 0x017e,
  0x9f: 0x0178,
};

function decodeWinAnsiByte(byte: number): string {
  const b = byte & 0xff;
  if (b >= 0x80 && b <= 0x9f && WIN_ANSI_HIGH[b] !== undefined) {
    return String.fromCharCode(WIN_ANSI_HIGH[b]);
  }
  return String.fromCharCode(b);
}

function bytesToLatin1(bytes: Uint8Array, start = 0, end = bytes.length): string {
  const chunks: string[] = [];
  const step = 16384;
  for (let i = start; i < end; i += step) {
    const sliceEnd = Math.min(i + step, end);
    let chunk = '';
    for (let j = i; j < sliceEnd; j++) {
      chunk += String.fromCharCode(bytes[j]);
    }
    chunks.push(chunk);
  }
  return chunks.join('');
}

function decodePdfLiteralString(raw: string): string {
  let out = '';
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i];
    if (ch === '\\' && i + 1 < raw.length) {
      const next = raw[i + 1];
      if (next === 'n') {
        out += '\n';
        i++;
      } else if (next === 'r') {
        out += '\r';
        i++;
      } else if (next === 't') {
        out += '\t';
        i++;
      } else if (next === 'b') {
        out += '\b';
        i++;
      } else if (next === 'f') {
        out += '\f';
        i++;
      } else if (next === '(' || next === ')' || next === '\\') {
        out += next;
        i++;
      } else if (next === '\r' || next === '\n') {
        // Line continuation
        i++;
        if (next === '\r' && raw[i + 1] === '\n') i++;
      } else if (next >= '0' && next <= '7') {
        let oct = next;
        i++;
        if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') {
          oct += raw[++i];
          if (i + 1 < raw.length && raw[i + 1] >= '0' && raw[i + 1] <= '7') {
            oct += raw[++i];
          }
        }
        out += decodeWinAnsiByte(parseInt(oct, 8));
      } else {
        out += decodeWinAnsiByte(next.charCodeAt(0));
        i++;
      }
    } else {
      out += decodeWinAnsiByte(ch.charCodeAt(0));
    }
  }
  return out;
}

function decodeHexToUnicodeString(hex: string): string {
  const clean = hex.replace(/\s+/g, '');
  if (clean.length === 0) return '';
  const padded = clean.length % 2 === 1 ? `${clean}0` : clean;
  if (padded.length >= 4 && padded.length % 4 === 0) {
    let out = '';
    for (let i = 0; i < padded.length; i += 4) {
      const code = parseInt(padded.slice(i, i + 4), 16);
      if (Number.isFinite(code) && code > 0) {
        out += String.fromCharCode(code);
      }
    }
    return out;
  }
  let out = '';
  for (let i = 0; i < padded.length; i += 2) {
    const code = parseInt(padded.slice(i, i + 2), 16);
    if (Number.isFinite(code) && code > 0) {
      out += decodeWinAnsiByte(code);
    }
  }
  return out;
}

function parseToUnicodeCMap(cmapText: string, map: Map<string, string>): void {
  // Parse beginbfchar ... endbfchar
  const bfcharRegex = /beginbfchar([\s\S]*?)endbfchar/g;
  let match: RegExpExecArray | null;
  while ((match = bfcharRegex.exec(cmapText)) !== null) {
    const pairRegex = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g;
    let p: RegExpExecArray | null;
    while ((p = pairRegex.exec(match[1])) !== null) {
      const src = p[1].toUpperCase();
      const dst = decodeHexToUnicodeString(p[2]);
      if (dst) map.set(src, dst);
    }
  }

  // Parse beginbfrange ... endbfrange
  const bfrangeRegex = /beginbfrange([\s\S]*?)endbfrange/g;
  while ((match = bfrangeRegex.exec(cmapText)) !== null) {
    const rangeRegex = /<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(?:<([0-9a-fA-F]+)>|\[([^\]]+)\])/g;
    let r: RegExpExecArray | null;
    while ((r = rangeRegex.exec(match[1])) !== null) {
      const startCode = parseInt(r[1], 16);
      const endCode = parseInt(r[2], 16);
      const hexWidth = r[1].length;
      if (!Number.isFinite(startCode) || !Number.isFinite(endCode) || endCode - startCode > 2048) {
        continue;
      }
      if (r[3]) {
        let dstCode = parseInt(r[3], 16);
        for (let c = startCode; c <= endCode; c++) {
          const srcKey = c.toString(16).toUpperCase().padStart(hexWidth, '0');
          map.set(srcKey, String.fromCharCode(dstCode));
          dstCode++;
        }
      } else if (r[4]) {
        const dstHexes = Array.from(r[4].matchAll(/<([0-9a-fA-F]+)>/g)).map((m) => m[1]);
        for (let i = 0; i < dstHexes.length && startCode + i <= endCode; i++) {
          const srcKey = (startCode + i).toString(16).toUpperCase().padStart(hexWidth, '0');
          const dst = decodeHexToUnicodeString(dstHexes[i]);
          if (dst) map.set(srcKey, dst);
        }
      }
    }
  }
}

function decodePdfHexString(hex: string, toUnicodeMap: Map<string, string>): string {
  const clean = hex.replace(/\s+/g, '').toUpperCase();
  if (!clean) return '';

  if (toUnicodeMap.size > 0) {
    // Try 4-hex-digit (2-byte CID) lookup first if even multiple of 4
    if (clean.length % 4 === 0) {
      let matched = 0;
      let out = '';
      for (let i = 0; i < clean.length; i += 4) {
        const key = clean.slice(i, i + 4);
        const mapped = toUnicodeMap.get(key);
        if (mapped !== undefined) {
          out += mapped;
          matched++;
        } else {
          const code = parseInt(key, 16);
          if (code >= 32 && code < 0xffff) out += String.fromCharCode(code);
        }
      }
      if (matched > 0) return out;
    }

    // Try 2-hex-digit (1-byte) lookup
    if (clean.length % 2 === 0) {
      let matched = 0;
      let out = '';
      for (let i = 0; i < clean.length; i += 2) {
        const key = clean.slice(i, i + 2);
        const mapped = toUnicodeMap.get(key);
        if (mapped !== undefined) {
          out += mapped;
          matched++;
        } else {
          out += decodeWinAnsiByte(parseInt(key, 16));
        }
      }
      if (matched > 0) return out;
    }
  }

  // Fallback: UTF-16BE if BOM FEFF, otherwise WinAnsi bytes
  if (clean.startsWith('FEFF') && clean.length % 4 === 0) {
    return decodeHexToUnicodeString(clean.slice(4));
  }
  let out = '';
  for (let i = 0; i + 1 < clean.length; i += 2) {
    out += decodeWinAnsiByte(parseInt(clean.slice(i, i + 2), 16));
  }
  return out;
}

function indexOfBytes(haystack: Uint8Array, needle: Uint8Array, fromIndex: number): number {
  outer: for (let i = fromIndex; i <= haystack.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) continue outer;
    }
    return i;
  }
  return -1;
}

function asciiBytes(str: string): Uint8Array {
  const arr = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) arr[i] = str.charCodeAt(i);
  return arr;
}

const STREAM_KW = asciiBytes('stream');
const ENDSTREAM_KW = asciiBytes('endstream');

function extractDecodedPdfStreams(pdfBytes: Uint8Array): string[] {
  const decodedStreams: string[] = [];
  let pos = 0;

  while (pos < pdfBytes.length) {
    const streamIdx = indexOfBytes(pdfBytes, STREAM_KW, pos);
    if (streamIdx === -1) break;

    // Make sure it's not "endstream"
    if (
      streamIdx >= 3 &&
      pdfBytes[streamIdx - 3] === 101 && // e
      pdfBytes[streamIdx - 2] === 110 && // n
      pdfBytes[streamIdx - 1] === 100    // d
    ) {
      pos = streamIdx + STREAM_KW.length;
      continue;
    }

    let dataStart = streamIdx + STREAM_KW.length;
    if (pdfBytes[dataStart] === 0x0d && pdfBytes[dataStart + 1] === 0x0a) {
      dataStart += 2;
    } else if (pdfBytes[dataStart] === 0x0a || pdfBytes[dataStart] === 0x0d) {
      dataStart += 1;
    } else {
      pos = streamIdx + STREAM_KW.length;
      continue;
    }

    const endIdx = indexOfBytes(pdfBytes, ENDSTREAM_KW, dataStart);
    if (endIdx === -1) break;

    let dataEnd = endIdx;
    while (dataEnd > dataStart && (pdfBytes[dataEnd - 1] === 0x0a || pdfBytes[dataEnd - 1] === 0x0d)) {
      dataEnd--;
    }

    // Inspect preceding dictionary (up to 400 bytes before "stream")
    const dictStart = Math.max(0, streamIdx - 400);
    const dictText = bytesToLatin1(pdfBytes, dictStart, streamIdx);
    const isFlate = /\/FlateDecode\b/.test(dictText);
    const isImage = /\/Subtype\s*\/Image\b/.test(dictText);

    pos = endIdx + ENDSTREAM_KW.length;
    if (isImage) continue;

    const rawSlice = pdfBytes.subarray(dataStart, dataEnd);
    let contentBytes: Uint8Array | null = null;

    if (isFlate || (rawSlice.length > 2 && rawSlice[0] === 0x78)) {
      try {
        contentBytes = unzlibSync(rawSlice);
      } catch {
        try {
          contentBytes = inflateSync(rawSlice);
        } catch {
          contentBytes = null;
        }
      }
    } else {
      contentBytes = rawSlice;
    }

    if (!contentBytes || contentBytes.length === 0) continue;

    // Skip embedded TrueType/OpenType font programs
    if (
      contentBytes.length >= 4 &&
      ((contentBytes[0] === 0x00 && contentBytes[1] === 0x01 && contentBytes[2] === 0x00 && contentBytes[3] === 0x00) ||
        (contentBytes[0] === 0x4f && contentBytes[1] === 0x54 && contentBytes[2] === 0x54 && contentBytes[3] === 0x4f))
    ) {
      continue;
    }

    const text = bytesToLatin1(contentBytes);
    if (
      text.includes('BT') ||
      text.includes('beginbfchar') ||
      text.includes('beginbfrange')
    ) {
      decodedStreams.push(text);
    }
  }

  return decodedStreams;
}

type PdfToken =
  | { type: 'num'; value: number }
  | { type: 'str'; value: string }
  | { type: 'hex'; value: string }
  | { type: 'arr'; items: PdfToken[] }
  | { type: 'op'; value: string };

function tokenizePdfContent(content: string): PdfToken[] {
  const tokens: PdfToken[] = [];
  let i = 0;
  const len = content.length;

  const readToken = (): PdfToken | null => {
    while (i < len) {
      const ch = content[i];
      if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f' || ch === '\0') {
        i++;
      } else if (ch === '%') {
        while (i < len && content[i] !== '\n' && content[i] !== '\r') i++;
      } else {
        break;
      }
    }
    if (i >= len) return null;

    const ch = content[i];

    // Literal string (...)
    if (ch === '(') {
      i++;
      let depth = 1;
      const start = i;
      while (i < len && depth > 0) {
        if (content[i] === '\\') {
          i += 2;
          continue;
        }
        if (content[i] === '(') depth++;
        else if (content[i] === ')') depth--;
        if (depth > 0) i++;
      }
      const raw = content.slice(start, i);
      if (i < len && content[i] === ')') i++;
      return { type: 'str', value: raw };
    }

    // Dictionary << ... >> or Hex string < ... >
    if (ch === '<') {
      if (content[i + 1] === '<') {
        i += 2;
        let depth = 1;
        while (i < len && depth > 0) {
          if (content[i] === '<' && content[i + 1] === '<') {
            depth++;
            i += 2;
          } else if (content[i] === '>' && content[i + 1] === '>') {
            depth--;
            i += 2;
          } else {
            i++;
          }
        }
        return { type: 'op', value: '<<dict>>' };
      }
      i++;
      const start = i;
      while (i < len && content[i] !== '>') i++;
      const hex = content.slice(start, i);
      if (i < len && content[i] === '>') i++;
      return { type: 'hex', value: hex };
    }

    // Array [...]
    if (ch === '[') {
      i++;
      const items: PdfToken[] = [];
      while (i < len) {
        while (i < len && (content[i] === ' ' || content[i] === '\t' || content[i] === '\r' || content[i] === '\n')) {
          i++;
        }
        if (i >= len || content[i] === ']') {
          if (content[i] === ']') i++;
          break;
        }
        const sub = readToken();
        if (sub) items.push(sub);
        else break;
      }
      return { type: 'arr', items };
    }

    // Name /Foo
    if (ch === '/') {
      const start = i++;
      while (
        i < len &&
        !/[\s()<>[\]{}/%]/.test(content[i])
      ) {
        i++;
      }
      return { type: 'op', value: content.slice(start, i) };
    }

    // Number or operator
    const start = i;
    while (i < len && !/[\s()<>[\]{}/%]/.test(content[i])) {
      i++;
    }
    const word = content.slice(start, i);
    if (!word) {
      i++;
      return null;
    }
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(word)) {
      return { type: 'num', value: Number(word) };
    }
    return { type: 'op', value: word };
  };

  while (i < len) {
    const tok = readToken();
    if (tok) tokens.push(tok);
  }
  return tokens;
}

function extractTextRunsFromContentStream(
  content: string,
  pageIndex: number,
  toUnicodeMap: Map<string, string>,
): PdfTextRun[] {
  const runs: PdfTextRun[] = [];
  const tokens = tokenizePdfContent(content);
  const operands: PdfToken[] = [];

  let inText = false;
  let tx = 0;
  let ty = 0;
  let leading = 0;

  const emitText = (text: string) => {
    if (text && text.replace(/\s+/g, '').length > 0) {
      runs.push({ x: tx, y: ty, text, pageIndex });
    }
  };

  for (const tok of tokens) {
    if (tok.type !== 'op') {
      operands.push(tok);
      continue;
    }

    const op = tok.value;

    if (op === 'BT') {
      inText = true;
      tx = 0;
      ty = 0;
    } else if (op === 'ET') {
      inText = false;
    } else if (inText && op === 'Tm' && operands.length >= 6) {
      const e = operands[operands.length - 2];
      const f = operands[operands.length - 1];
      if (e.type === 'num' && f.type === 'num') {
        tx = e.value;
        ty = f.value;
      }
    } else if (inText && (op === 'Td' || op === 'TD') && operands.length >= 2) {
      const dx = operands[operands.length - 2];
      const dy = operands[operands.length - 1];
      if (dx.type === 'num' && dy.type === 'num') {
        tx += dx.value;
        ty += dy.value;
        if (op === 'TD') leading = -dy.value;
      }
    } else if (inText && op === 'TL' && operands.length >= 1) {
      const l = operands[operands.length - 1];
      if (l.type === 'num') leading = l.value;
    } else if (inText && op === 'T*') {
      ty -= leading || 10;
    } else if (inText && op === 'Tj' && operands.length >= 1) {
      const arg = operands[operands.length - 1];
      if (arg.type === 'str') {
        emitText(decodePdfLiteralString(arg.value));
      } else if (arg.type === 'hex') {
        emitText(decodePdfHexString(arg.value, toUnicodeMap));
      }
    } else if (inText && op === 'TJ' && operands.length >= 1) {
      const arg = operands[operands.length - 1];
      if (arg.type === 'arr') {
        let joined = '';
        for (const item of arg.items) {
          if (item.type === 'str') {
            joined += decodePdfLiteralString(item.value);
          } else if (item.type === 'hex') {
            joined += decodePdfHexString(item.value, toUnicodeMap);
          } else if (item.type === 'num' && item.value < -180) {
            if (joined.length > 0 && !joined.endsWith(' ')) {
              joined += ' ';
            }
          }
        }
        emitText(joined);
      }
    } else if (inText && (op === "'" || op === '"') && operands.length >= 1) {
      ty -= leading || 10;
      const arg = operands[operands.length - 1];
      if (arg.type === 'str') {
        emitText(decodePdfLiteralString(arg.value));
      } else if (arg.type === 'hex') {
        emitText(decodePdfHexString(arg.value, toUnicodeMap));
      }
    }

    if (!op.startsWith('/')) {
      operands.length = 0;
    }
  }

  return runs;
}

function parseLocaleNumber(raw?: string): number | undefined {
  if (!raw) return undefined;
  let cleaned = raw
    .replace(/CHF|EUR|USD|Fr\.?|€|\$/gi, '')
    .replace(/['\u2019\s]/g, '')
    .trim();
  if (!cleaned) return undefined;

  if (cleaned.includes(',') && cleaned.includes('.')) {
    if (cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')) {
      cleaned = cleaned.replace(/\./g, '').replace(',', '.');
    } else {
      cleaned = cleaned.replace(/,/g, '');
    }
  } else if (cleaned.includes(',')) {
    cleaned = cleaned.replace(',', '.');
  }

  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function normalizeDateToken(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  // DD.MM.YY or DD.MM.YYYY
  const dmy = trimmed.match(/^(\d{1,2})\.(\d{1,2})\.(\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    return `${year}-${month}-${day}`;
  }
  // YYYY-MM-DD
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return trimmed;
  return undefined;
}

function normalizeHeaderLabel(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9äöüß]+/g, ' ')
    .trim();
}

interface ColumnRoleMap {
  skuCol: number;
  nameCol: number;
  vintageCol: number;
  categoryCol: number;
  unitCol: number;
  priceCol: number;
  qtyCol: number;
  totalCol: number;
  dateCol: number;
}

function mapHeaderColumns(headers: string[]): ColumnRoleMap | null {
  const normalized = headers.map(normalizeHeaderLabel);

  const findCol = (patterns: string[], excludeIndices: number[] = []): number => {
    for (const p of patterns) {
      const exact = normalized.findIndex((h, idx) => !excludeIndices.includes(idx) && h === p);
      if (exact !== -1) return exact;
    }
    for (const p of patterns) {
      const partial = normalized.findIndex(
        (h, idx) => !excludeIndices.includes(idx) && h.includes(p),
      );
      if (partial !== -1) return partial;
    }
    return -1;
  };

  const skuCol = findCol(['artikelnummer', 'artikelnr', 'art nr', 'artnr', 'sku', 'code']);
  const nameCol = findCol(
    [
      'bezeichnung',
      'artikelname',
      'produktname',
      'description',
      'beschreibung',
      'name',
      'produkt',
      'product',
      'artikel',
    ],
    skuCol !== -1 ? [skuCol] : [],
  );
  const vintageCol = findCol(['jahrgang', 'vintage']);
  const categoryCol = findCol([
    'artikelkategorie',
    'warengruppe',
    'obergruppe',
    'kategorie',
    'category',
    'group',
  ]);
  const unitCol = findCol([
    'abfuellung',
    'abfüllung',
    'mengeneinheit',
    'einheit',
    'unit',
    'gebinde',
    'pack size',
    'me',
  ]);
  const priceCol = findCol([
    'einzelpreis',
    'einkaufspreis',
    'unit price',
    'unitprice',
    'preis',
    'price',
    'cost',
    'ep',
    'ek',
  ]);
  const qtyCol = findCol([
    'zwischenbestand',
    'ist bestand',
    'istbestand',
    'bestand',
    'menge',
    'anzahl',
    'quantity',
    'counted',
    'count',
    'stock',
    'qty',
  ]);
  const totalCol = findCol(['total', 'gesamtpreis', 'gesamt', 'summe', 'wert']);
  const dateCol = findCol(['datum', 'date', 'stichtag']);

  const matchedRoles = [
    skuCol,
    nameCol,
    categoryCol,
    unitCol,
    priceCol,
    qtyCol,
    totalCol,
  ].filter((idx) => idx !== -1).length;

  if ((nameCol === -1 && skuCol === -1) || matchedRoles < 2) {
    return null;
  }

  return {
    skuCol,
    nameCol,
    vintageCol,
    categoryCol,
    unitCol,
    priceCol,
    qtyCol,
    totalCol,
    dateCol,
  };
}

function buildItemsFromGrid(
  headerRow: string[],
  dataRows: string[][],
  idPrefix: string,
  fullText: string,
): ParsedDocumentExtraction | null {
  const roles = mapHeaderColumns(headerRow);
  if (!roles) return null;

  const detectedCurrency = /\bCHF\b/i.test(fullText)
    ? 'CHF'
    : /\bUSD\b|\$/i.test(fullText)
    ? 'USD'
    : /\bEUR\b|€/i.test(fullText)
    ? 'EUR'
    : undefined;

  const items: ParsedInventoryLineItem[] = [];
  let detectedDate: string | undefined;

  for (let i = 0; i < dataRows.length; i++) {
    const cols = dataRows[i];
    const baseName = roles.nameCol !== -1 ? (cols[roles.nameCol] || '').trim() : '';
    const sku = roles.skuCol !== -1 ? (cols[roles.skuCol] || '').trim() : '';
    if (!baseName && !sku) continue;

    // Skip repeated header rows on multi-page exports or summary rows
    const lowerName = baseName.toLowerCase();
    const lowerSku = sku.toLowerCase();
    if (
      lowerName === 'bezeichnung' ||
      lowerSku === 'artikelnummer' ||
      lowerName === 'total' ||
      lowerName === 'summe' ||
      lowerName === 'gesamt' ||
      lowerName === 'zwischentotal' ||
      lowerSku === 'total' ||
      lowerSku === 'summe'
    ) {
      continue;
    }

    const vintage = roles.vintageCol !== -1 ? (cols[roles.vintageCol] || '').trim() : '';
    const displayName =
      baseName && vintage && !baseName.includes(vintage)
        ? `${baseName} (${vintage})`
        : baseName || sku;

    const category =
      roles.categoryCol !== -1 ? (cols[roles.categoryCol] || '').trim() || undefined : undefined;
    const unit = (roles.unitCol !== -1 ? (cols[roles.unitCol] || '').trim() : '') || 'pcs';
    const qty = roles.qtyCol !== -1 ? parseLocaleNumber(cols[roles.qtyCol]) ?? 0 : 0;
    const unitPrice = roles.priceCol !== -1 ? parseLocaleNumber(cols[roles.priceCol]) : undefined;
    const rawTotal = roles.totalCol !== -1 ? parseLocaleNumber(cols[roles.totalCol]) : undefined;
    const totalPrice =
      rawTotal !== undefined
        ? rawTotal
        : unitPrice !== undefined
        ? Math.round(unitPrice * qty * 100) / 100
        : undefined;

    if (!detectedDate && roles.dateCol !== -1) {
      detectedDate = normalizeDateToken(cols[roles.dateCol]);
    }

    items.push({
      id: `${idPrefix}-${i + 1}`,
      name: displayName,
      sku: sku || undefined,
      category,
      quantity: qty,
      unit,
      unitPrice,
      totalPrice,
      vatRate: 0,
      amountBasis: 'net',
    });
  }

  if (items.length === 0) return null;

  return {
    items,
    currency: detectedCurrency,
    documentDate: detectedDate,
    rawTextPreview: fullText.slice(0, 600),
  };
}

/**
 * Extracts tabular inventory items directly from text-based PDF bytes (e.g. Excel/ERP/Numbers PDF exports)
 * using coordinate-aware PDF text stream parsing. Returns null for image-only / scanned PDFs.
 */
export function parsePdfInventoryDocument(pdfBytes: Uint8Array): ParsedDocumentExtraction | null {
  try {
    if (!pdfBytes || pdfBytes.length < 16) return null;

    const streams = extractDecodedPdfStreams(pdfBytes);
    if (streams.length === 0) return null;

    // 1. Collect all ToUnicode CMap tables first
    const toUnicodeMap = new Map<string, string>();
    for (const s of streams) {
      if (s.includes('beginbfchar') || s.includes('beginbfrange')) {
        parseToUnicodeCMap(s, toUnicodeMap);
      }
    }

    // 2. Extract positioned text runs from each content stream
    const allRuns: PdfTextRun[] = [];
    let pageIdx = 0;
    for (const s of streams) {
      if (!s.includes('BT')) continue;
      const pageRuns = extractTextRunsFromContentStream(s, pageIdx, toUnicodeMap);
      if (pageRuns.length > 0) {
        allRuns.push(...pageRuns);
        pageIdx++;
      }
    }

    if (allRuns.length === 0) return null;

    // 3. Group runs into visual rows per page (descending y, tolerance 2.5pt)
    const runsByPage = new Map<number, PdfTextRun[]>();
    for (const run of allRuns) {
      const list = runsByPage.get(run.pageIndex) || [];
      list.push(run);
      runsByPage.set(run.pageIndex, list);
    }

    interface VisualRow {
      pageIndex: number;
      y: number;
      runs: PdfTextRun[];
    }

    const visualRows: VisualRow[] = [];
    const sortedPages = Array.from(runsByPage.keys()).sort((a, b) => a - b);

    for (const pIdx of sortedPages) {
      const pageRuns = runsByPage.get(pIdx) || [];
      pageRuns.sort((a, b) => b.y - a.y || a.x - b.x);

      const pageRows: VisualRow[] = [];
      for (const run of pageRuns) {
        const lastRow = pageRows[pageRows.length - 1];
        if (lastRow && Math.abs(lastRow.y - run.y) <= 2.5) {
          lastRow.runs.push(run);
        } else {
          pageRows.push({ pageIndex: pIdx, y: run.y, runs: [run] });
        }
      }

      for (const row of pageRows) {
        row.runs.sort((a, b) => a.x - b.x);
        visualRows.push(row);
      }
    }

    if (visualRows.length < 2) return null;

    // 4. Find the header row (first row whose tokens match >= 2 inventory column roles)
    let headerRowIndex = -1;
    let headerCols: { x: number; label: string }[] = [];

    for (let r = 0; r < Math.min(visualRows.length, 25); r++) {
      const row = visualRows[r];
      // Merge runs that are extremely close horizontally (< 3pt) within header
      const mergedHeaderCells: { x: number; label: string }[] = [];
      for (const run of row.runs) {
        const trimmed = run.text.trim();
        if (!trimmed) continue;
        mergedHeaderCells.push({ x: run.x, label: trimmed });
      }
      if (mergedHeaderCells.length < 2) continue;

      const labels = mergedHeaderCells.map((c) => c.label);
      if (mapHeaderColumns(labels)) {
        headerRowIndex = r;
        headerCols = mergedHeaderCells;
        break;
      }
    }

    if (headerRowIndex === -1 || headerCols.length < 2) {
      return null;
    }

    // 5. Assign every subsequent row's runs into header columns using x-coordinate intervals
    const colCount = headerCols.length;
    const dataGrid: string[][] = [];

    for (let r = headerRowIndex + 1; r < visualRows.length; r++) {
      const row = visualRows[r];
      const cells: string[] = Array(colCount).fill('');

      for (const run of row.runs) {
        const txt = run.text.trim();
        if (!txt) continue;

        // Assign to the rightmost column whose header start x <= run.x + 2
        let colIdx = 0;
        for (let c = 0; c < colCount; c++) {
          if (run.x >= headerCols[c].x - 2) {
            colIdx = c;
          } else {
            break;
          }
        }

        cells[colIdx] = cells[colIdx] ? `${cells[colIdx]} ${txt}` : txt;
      }

      if (cells.some((c) => c.length > 0)) {
        dataGrid.push(cells);
      }
    }

    const fullText = visualRows
      .map((row) => row.runs.map((r) => r.text.trim()).filter(Boolean).join(' '))
      .join('\n');

    return buildItemsFromGrid(
      headerCols.map((c) => c.label),
      dataGrid,
      'pdf',
      fullText,
    );
  } catch {
    return null;
  }
}

function decodeXmlEntities(str: string): string {
  return str
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(parseInt(dec, 10)));
}

function colRefToIndex(ref: string): number {
  const letters = ref.replace(/[^A-Z]/gi, '').toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

/**
 * Extracts tabular inventory items directly from an Excel (.xlsx) workbook ZIP without native deps.
 */
export function parseXlsxInventoryDocument(xlsxBytes: Uint8Array): ParsedDocumentExtraction | null {
  try {
    if (!xlsxBytes || xlsxBytes.length < 32) return null;
    const files = unzipSync(xlsxBytes);
    const decoder = new TextDecoder('utf-8');

    // Parse shared strings if present
    const sharedStrings: string[] = [];
    const sharedStringsEntry = files['xl/sharedStrings.xml'];
    if (sharedStringsEntry) {
      const xml = decoder.decode(sharedStringsEntry);
      const siRegex = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
      let siMatch: RegExpExecArray | null;
      while ((siMatch = siRegex.exec(xml)) !== null) {
        const textParts = Array.from(siMatch[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)).map((m) =>
          decodeXmlEntities(m[1]),
        );
        sharedStrings.push(textParts.join(''));
      }
    }

    // Find first worksheet XML
    const sheetKey =
      (files['xl/worksheets/sheet1.xml'] ? 'xl/worksheets/sheet1.xml' : undefined) ||
      Object.keys(files)
        .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
        .sort()[0];
    if (!sheetKey) return null;

    const sheetXml = decoder.decode(files[sheetKey]);
    const rows: string[][] = [];

    const rowRegex = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
    let rowMatch: RegExpExecArray | null;
    while ((rowMatch = rowRegex.exec(sheetXml)) !== null) {
      const rowCells: string[] = [];
      const cellRegex = /<c\b([^>]*)>([\s\S]*?)<\/c>/g;
      let cellMatch: RegExpExecArray | null;
      let autoCol = 0;

      while ((cellMatch = cellRegex.exec(rowMatch[1])) !== null) {
        const attrs = cellMatch[1];
        const body = cellMatch[2];
        const refMatch = attrs.match(/\br="([A-Z]+\d+)"/i);
        const typeMatch = attrs.match(/\bt="([^"]+)"/i);
        const colIdx = refMatch ? colRefToIndex(refMatch[1]) : autoCol;
        autoCol = colIdx + 1;

        const cellType = typeMatch ? typeMatch[1] : '';
        let val = '';

        if (cellType === 'inlineStr') {
          val = Array.from(body.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g))
            .map((m) => decodeXmlEntities(m[1]))
            .join('');
        } else {
          const vMatch = body.match(/<v\b[^>]*>([\s\S]*?)<\/v>/);
          if (vMatch) {
            const rawV = decodeXmlEntities(vMatch[1]);
            if (cellType === 's') {
              const sIdx = parseInt(rawV, 10);
              val = Number.isFinite(sIdx) && sharedStrings[sIdx] !== undefined ? sharedStrings[sIdx] : '';
            } else {
              val = rawV;
            }
          }
        }

        while (rowCells.length <= colIdx) rowCells.push('');
        rowCells[colIdx] = val.trim();
      }

      if (rowCells.some((c) => c.length > 0)) {
        rows.push(rowCells);
      }
    }

    if (rows.length < 2) return null;

    let headerIdx = -1;
    for (let r = 0; r < Math.min(rows.length, 20); r++) {
      if (mapHeaderColumns(rows[r])) {
        headerIdx = r;
        break;
      }
    }
    if (headerIdx === -1) return null;

    const fullText = rows.map((r) => r.join('\t')).join('\n');
    return buildItemsFromGrid(rows[headerIdx], rows.slice(headerIdx + 1), 'xlsx', fullText);
  } catch {
    return null;
  }
}
