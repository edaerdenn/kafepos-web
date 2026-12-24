const ZONE = 'Europe/Istanbul';

const dateTime = new Intl.DateTimeFormat('tr-TR', {
  timeZone: ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

const date = new Intl.DateTimeFormat('tr-TR', {
  timeZone: ZONE,
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const time = new Intl.DateTimeFormat('tr-TR', { timeZone: ZONE, hour: '2-digit', minute: '2-digit' });

/** 07.11.2026 23:15:04 */
export function formatDateTime(value: string | Date | null | undefined): string {
  return value ? dateTime.format(new Date(value)) : '—';
}

/** 7 Kasım 2026 */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  // "2026-11-07" gibi yalnız tarih değerleri yerel gün olarak yorumlanmalı
  const d = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? new Date(`${value}T12:00:00Z`) : new Date(value);
  return date.format(d);
}

/** 23:15 */
export function formatTime(value: Date | string): string {
  return time.format(new Date(value));
}

const money = new Intl.NumberFormat('tr-TR', { style: 'currency', currency: 'TRY' });

/** 110,50 TL tutarını "₺110,50" olarak yazar. */
export function formatMoney(lira: number | string | null | undefined): string {
  if (lira === null || lira === undefined || lira === '') return '—';
  return money.format(Number(lira));
}

const quantityFormat = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 });

/** Stok miktarı: 12.5 → "12,5" */
export function formatQuantity(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : quantityFormat.format(value);
}

/** Stok değişimi: 0.2 → "+0,2", -0.2 → "−0,2" */
export function formatSignedQuantity(value: number): string {
  if (value === 0) return '0';
  return `${value > 0 ? '+' : '−'}${quantityFormat.format(Math.abs(value))}`;
}

/** Yerel saate göre YYYY-AA-GG (tarih kutuları ve API için). */
export function isoDate(date: Date): string {
  return date.toLocaleDateString('sv-SE');
}

/**
 * YYYY-AA-GG gününün Türkiye saatiyle başladığı an (API'ye ISO olarak gider), ekranda gösterilen saatlerle aynı gün.
 * Türkiye 2016'dan beri yaz saati uygulamıyor: sabit UTC+3.
 */
export function istanbulDayStart(iso: string): string {
  return new Date(`${iso}T00:00:00+03:00`).toISOString();
}

/** Verilen günün haftasının pazartesisi (YYYY-AA-GG). */
export function mondayOf(date: Date): string {
  const d = new Date(date);
  const diff = (d.getDay() + 6) % 7; // pazartesi = 0
  d.setDate(d.getDate() - diff);
  return isoDate(d);
}

/** YYYY-AA-GG tarihine gün ekler. */
export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + days);
  return isoDate(d);
}

/** Kuruş cinsinden tutarı (11050) "₺110,50" olarak yazar. */
export function formatKurus(kurus: number): string {
  return money.format(kurus / 100);
}
