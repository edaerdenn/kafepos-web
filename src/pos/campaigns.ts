import { summarize, unitPrice, type CartLine } from './store';

/**
 * Kampanya hesabı: Kasa Servisi'ndeki CampaignEngine'in birebir aynısı (kuruş, tam sayı). Satışta yetkili hesap
 * kasanındır; ekran aynı sonucu göstermezse ödeme tutarı tutmaz. Birini değiştirirseniz ikisini de değiştirin.
 * Kurallar ve ortak örnekler: docs/KAMPANYALAR.md.
 */

export interface CampaignSlot {
  name: string;
  productIds: string[];
  categoryIds: string[];
}

/** Kasadan gelen kampanya tanımı (common SyncSnapshot.Campaign). Tutarlar TL. */
export interface Campaign {
  id: string;
  name: string;
  type: 'TIME_DISCOUNT' | 'COMBO' | 'COUPON';
  discountKind: 'PERCENT' | 'AMOUNT' | null;
  discountValue: number | null;
  comboPrice: number | null;
  days: number[] | null;
  startMinute: number | null;
  endMinute: number | null;
  startDate: string | null;
  endDate: string | null;
  slots: CampaignSlot[] | null;
  couponMode: 'GENERAL' | 'SINGLE_USE' | null;
  couponCode: string | null;
  exhausted: boolean;
  codes: string[] | null;
}

/** Sepet satırının bir kısmı; bir kısma en fazla bir kampanya uygulanır. */
export interface CampaignPart {
  lineIndex: number;
  quantity: number;
  gross: number;
  discount: number;
  campaign: Campaign | null;
}

export interface CampaignPricing {
  parts: CampaignPart[];
  discount: number;
  /** Satır başına toplam kampanya indirimi (sepet satırı sırasıyla) */
  lineDiscounts: number[];
  anyCampaign: boolean;
  /** Kupon uygulanamıyorsa açıklama */
  problem: string | null;
}

const toKurus = (lira: number | null) => Math.round((lira ?? 0) * 100);

const WEEKDAYS: Record<string, number> = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
const istanbul = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Istanbul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  weekday: 'short',
  hourCycle: 'h23',
});

/** Türkiye saatiyle gün (YYYY-AA-GG), haftanın günü (1 pazartesi … 7 pazar) ve günün dakikası. */
export function localTime(at: Date): { date: string; weekday: number; minute: number } {
  const p = Object.fromEntries(istanbul.formatToParts(at).map((x) => [x.type, x.value]));
  return {
    date: `${p.year}-${p.month}-${p.day}`,
    weekday: WEEKDAYS[p.weekday],
    minute: Number(p.hour) * 60 + Number(p.minute),
  };
}

/** Tarih aralığı (iki uç dahil), haftanın günü, günün dakika aralığı (başlangıç dahil, bitiş hariç). */
export function isValidAt(c: Campaign, at: Date): boolean {
  const t = localTime(at);
  if (c.startDate && t.date < c.startDate) return false;
  if (c.endDate && t.date > c.endDate) return false;
  if (c.days && c.days.length > 0 && !c.days.includes(t.weekday)) return false;
  if (c.startMinute !== null && t.minute < c.startMinute) return false;
  return c.endMinute === null || t.minute < c.endMinute;
}

interface Line {
  productId: string;
  categoryId: string;
  base: number;
  unit: number;
  quantity: number;
}

function matches(slot: CampaignSlot, line: Line): boolean {
  return slot.productIds.includes(line.productId) || slot.categoryIds.includes(line.categoryId);
}

/** Yarım yukarı yuvarlanmış yüzde. */
function percentOf(amount: number, percent: number): number {
  return Math.floor((amount * percent + 50) / 100);
}

function unitDiscount(c: Campaign, line: Line): number {
  if (!c.slots || c.slots.length === 0 || !matches(c.slots[0], line)) return 0;
  if (c.discountKind === 'PERCENT') return percentOf(line.unit, Math.trunc(c.discountValue ?? 0));
  return Math.min(toKurus(c.discountValue), line.unit);
}

/** Tutarı satırlara dağıtır: sepet indirimiyle aynı kural (store.summarize), kasada SaleService.distribute. */
export function distribute(amounts: number[], total: number): number[] {
  if (total <= 0) return amounts.map(() => 0);
  const lines: CartLine[] = amounts.map((a, i) => ({
    key: String(i),
    product: { id: '', categoryId: '', name: '', priceKurus: a, vatRate: 0, featured: false, optionGroupIds: [] },
    options: [],
    quantity: 1,
    complimentary: false,
  }));
  return summarize(lines, { amountKurus: total }).lineDiscounts;
}

/**
 * @param campaigns otomatik kampanyalar (saat indirimi, kombo); boş liste = kampanyalar kaldırıldı
 * @param coupon    doğrulanmış kupon
 */
export function priceCampaigns(cart: CartLine[], campaigns: Campaign[], coupon: Campaign | null, at: Date): CampaignPricing {
  const lines: Line[] = cart.map((l) => ({
    productId: l.product.id,
    categoryId: l.product.categoryId,
    base: l.product.priceKurus,
    unit: unitPrice(l),
    quantity: l.quantity,
  }));
  const active = campaigns.filter((c) => isValidAt(c, at)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const n = lines.length;

  // 1) Saat/gün indirimi: satır başına en avantajlı (eşitse kimliği küçük olan)
  const unit = new Array<number>(n).fill(0);
  const timed = new Array<Campaign | null>(n).fill(null);
  for (const c of active) {
    if (c.type !== 'TIME_DISCOUNT') continue;
    lines.forEach((line, i) => {
      const d = unitDiscount(c, line);
      if (d > unit[i]) {
        unit[i] = d;
        timed[i] = c;
      }
    });
  }

  // 2) Kombolar: kazancı en büyük paket, tekrar tekrar
  const available = lines.map((l) => l.quantity);
  const combos = active.filter((c) => c.type === 'COMBO' && c.slots && c.slots.length > 0 && c.comboPrice !== null);
  const packs: { combo: Campaign; picks: number[] }[] = [];
  for (;;) {
    let best: { combo: Campaign; picks: number[]; benefit: number } | null = null;
    for (const combo of combos) {
      const used = new Array<number>(n).fill(0);
      let picks: number[] | null = [];
      let value = 0;
      for (const slot of combo.slots!) {
        let pick = -1;
        let pickValue = 0;
        for (let i = 0; i < n; i++) {
          if (available[i] - used[i] <= 0 || !matches(slot, lines[i])) continue;
          const v = lines[i].base - unit[i];
          if (pick < 0 || v > pickValue) {
            pick = i;
            pickValue = v;
          }
        }
        if (pick < 0) {
          picks = null;
          break;
        }
        picks.push(pick);
        used[pick]++;
        value += pickValue;
      }
      if (!picks) continue;
      const benefit = value - toKurus(combo.comboPrice);
      if (benefit > 0 && (best === null || benefit > best.benefit)) best = { combo, picks, benefit };
    }
    if (!best) break;
    best.picks.forEach((i) => available[i]--);
    packs.push(best);
  }

  // 3) Sonuç: önce kombo kısımları (kombonun ilk uygulandığı sırayla), sonra kalan adet
  const comboParts = new Map<number, Map<string, { qty: number; discount: number }>>();
  const comboOrder: Campaign[] = [];
  for (const pack of packs) {
    if (!comboOrder.some((c) => c.id === pack.combo.id)) comboOrder.push(pack.combo);
    const bases = pack.picks.map((i) => lines[i].base);
    const shares = distribute(bases, bases.reduce((s, x) => s + x, 0) - toKurus(pack.combo.comboPrice));
    pack.picks.forEach((i, k) => {
      const byCombo = comboParts.get(i) ?? new Map();
      comboParts.set(i, byCombo);
      const acc = byCombo.get(pack.combo.id) ?? { qty: 0, discount: 0 };
      acc.qty++;
      acc.discount += shares[k];
      byCombo.set(pack.combo.id, acc);
    });
  }
  let parts: CampaignPart[] = [];
  lines.forEach((line, i) => {
    for (const combo of comboOrder) {
      const acc = comboParts.get(i)?.get(combo.id);
      if (acc) parts.push({ lineIndex: i, quantity: acc.qty, gross: line.unit * acc.qty, discount: acc.discount, campaign: combo });
    }
    if (available[i] > 0) {
      const c = timed[i];
      parts.push({ lineIndex: i, quantity: available[i], gross: line.unit * available[i], discount: c ? unit[i] * available[i] : 0, campaign: c });
    }
  });

  // 4) Kupon: kampanyasız satırlara
  let problem: string | null = null;
  if (coupon) {
    const eligible = parts.map((p, k) => (p.campaign === null ? k : -1)).filter((k) => k >= 0);
    const sum = eligible.reduce((s, k) => s + parts[k].gross, 0);
    if (sum === 0) {
      problem = 'Kupon, kampanyası olmayan ürünlere uygulanır; sepette böyle ürün yok.';
    } else {
      const amount = coupon.discountKind === 'PERCENT'
        ? percentOf(sum, Math.trunc(coupon.discountValue ?? 0))
        : Math.min(toKurus(coupon.discountValue), sum);
      const shares = distribute(eligible.map((k) => parts[k].gross), amount);
      eligible.forEach((k, j) => {
        if (shares[j] > 0) parts[k] = { ...parts[k], discount: shares[j], campaign: coupon };
      });
    }
  }

  parts = parts.map((p) => (p.campaign && p.discount === 0 ? { ...p, campaign: null } : p));
  const lineDiscounts = lines.map(() => 0);
  parts.forEach((p) => (lineDiscounts[p.lineIndex] += p.discount));
  const discount = parts.reduce((s, p) => s + p.discount, 0);
  return { parts, discount, lineDiscounts, anyCampaign: parts.some((p) => p.campaign && p.discount > 0), problem };
}
