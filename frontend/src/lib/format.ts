const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 0,
});

export interface FormattedInrParts {
  sign: string;
  rupees: string;
  paise: string;
  hasPaise: boolean;
}

export function splitInrPaise(paise: number): FormattedInrParts {
  const sign = paise < 0 ? '-' : '';
  const abs = Math.abs(Math.round(paise));
  const wholeRupees = Math.floor(abs / 100);
  const remPaise = abs % 100;
  return {
    sign,
    rupees: inrWholeFormatter.format(wholeRupees),
    paise: remPaise.toString().padStart(2, '0'),
    hasPaise: remPaise !== 0,
  };
}

export function formatInr(paise: number, alwaysShowDecimals = false): string {
  const parts = splitInrPaise(paise);
  if (alwaysShowDecimals || parts.hasPaise) {
    return `${parts.sign}₹${parts.rupees}.${parts.paise}`;
  }
  return `${parts.sign}₹${parts.rupees}`;
}

export function parseRupeesInputToPaise(raw: string): number | null {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return null;
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0) return null;
  return Math.round(num * 100);
}

export function getTodayIstIso(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = dt.getUTCFullYear();
  const month = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const day = String(dt.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatShortDate(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatBpsPercent(bps: number): string {
  return `${(bps / 100).toFixed(1)}%`;
}
