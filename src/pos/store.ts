import { create } from 'zustand';
import type { DiscountRequest, DrawerClosed, OptionGroup, Product, Session } from './agent';

/** Sepet satırı. Aynı ürün aynı seçeneklerle tekrar eklenirse adet artar; ikram satırı ayrı tutulur. */
export interface CartLine {
  key: string;
  product: Product;
  options: { groupName: string; id: string; name: string; priceDeltaKurus: number }[];
  quantity: number;
  /** Satırın tamamı ikram (ücretsiz) */
  complimentary: boolean;
}

/** İndirim/ikram ayarı: sebep zorunlu; barista için yönetici onayı gerekir. */
export interface Adjustment {
  discount: DiscountRequest | null;
  reason: string;
  approval: { id: string; managerName: string } | null;
}

/** Bir adet ürünün seçeneklerle birlikte fiyatı (kuruş). */
export function unitPrice(line: Pick<CartLine, 'product' | 'options'>): number {
  return line.product.priceKurus + line.options.reduce((sum, o) => sum + o.priceDeltaKurus, 0);
}

/** Satırın indirimsiz tutarı. */
export function lineTotal(line: CartLine): number {
  return unitPrice(line) * line.quantity;
}

export interface CartSummary {
  gross: number;
  /** İkram + sepet indirimi */
  discount: number;
  total: number;
  /** Satır başına indirim (ekranda satır tutarı için) */
  lineDiscounts: number[];
  /** Sepet değiştiği için indirim artık geçersizse açıklama */
  problem: string | null;
}

/**
 * Kasa Servisi'nin hesabının aynısı (SaleService.discounts): önce ikram satırları, sonra sepet indirimi
 * satırlara oranla dağıtılır, artan kuruşlar en büyük satırlardan başlayarak verilir. Ödeme tutarı bu
 * toplamla birebir aynı olmalı.
 */
export function summarize(cart: CartLine[], discount: DiscountRequest | null): CartSummary {
  const gross = cart.map(lineTotal);
  const result = cart.map((l, i) => (l.complimentary ? gross[i] : 0));
  const rest = (i: number) => gross[i] - result[i];
  const remaining = cart.reduce((s, _, i) => s + rest(i), 0);
  let problem: string | null = null;

  if (discount && remaining > 0) {
    let amount = 0;
    if (discount.percent) amount = Math.round((remaining * discount.percent) / 100);
    else if (discount.amountKurus) amount = discount.amountKurus;
    if (amount > remaining) {
      problem = 'İndirim tutarı sepet tutarını aşıyor. İndirimi düzeltin.';
      amount = 0;
    }
    if (amount > 0) {
      const shares = cart.map((_, i) => Math.floor((amount * rest(i)) / remaining));
      let leftover = amount - shares.reduce((s, x) => s + x, 0);
      const order = cart.map((_, i) => i).sort((a, b) => rest(b) - rest(a));
      for (let k = 0; leftover > 0; k = (k + 1) % order.length) {
        const i = order[k];
        if (rest(i) - shares[i] > 0) {
          shares[i]++;
          leftover--;
        }
      }
      shares.forEach((s, i) => (result[i] += s));
    }
  }
  const grossTotal = gross.reduce((s, x) => s + x, 0);
  const discountTotal = result.reduce((s, x) => s + x, 0);
  return { gross: grossTotal, discount: discountTotal, total: grossTotal - discountTotal, lineDiscounts: result, problem };
}

function lineKey(productId: string, optionIds: string[], complimentary = false) {
  return `${productId}|${[...optionIds].sort().join(',')}${complimentary ? '|ikram' : ''}`;
}

/** Aynı anahtara düşen satırları birleştirir (ör. ikram işareti kaldırılınca). */
function merge(lines: CartLine[]): CartLine[] {
  const out: CartLine[] = [];
  for (const line of lines) {
    const same = out.find((l) => l.key === line.key);
    if (same) same.quantity = Math.min(99, same.quantity + line.quantity);
    else out.push({ ...line });
  }
  return out;
}

/** Sepete uygulanan kupon: kasada doğrulanmış tanım ve girilen kod. */
export interface AppliedCoupon {
  code: string;
  campaign: import('./campaigns').Campaign;
}

interface PosState {
  /** Kupon (elle indirimle birlikte olmaz) */
  coupon: AppliedCoupon | null;
  /** Kasiyer otomatik kampanyaları sepetten kaldırdı */
  campaignsOff: boolean;
  setCoupon: (coupon: AppliedCoupon | null) => void;
  setCampaignsOff: (off: boolean) => void;
  session: Session | null;
  cart: CartLine[];
  adjustment: Adjustment | null;
  /** Az önce kapatılan çekmecenin özeti (kasa açma ekranında gösterilir) */
  lastClosed: DrawerClosed | null;
  setSession: (session: Session) => void;
  setLastClosed: (closed: DrawerClosed | null) => void;
  /** Ekranı kilitler: oturum kapanır, sepet temizlenir. */
  lock: () => void;
  add: (product: Product, options: CartLine['options'], quantity: number) => void;
  changeQuantity: (key: string, delta: number) => void;
  remove: (key: string) => void;
  clearCart: () => void;
  /** İndirim ve ikram satırlarını birlikte uygular (null: hepsini kaldırır). */
  applyAdjustment: (adjustment: Adjustment | null, complimentaryKeys: string[]) => void;
  /** Onay kullanıldı ya da süresi doldu: indirim kalır, yeniden onay istenir. */
  dropApproval: () => void;
  /** Menü yenilenince (ör. ileri tarihli fiyat değişikliği) sepetteki ürünlerin fiyatını günceller. */
  refreshProducts: (products: Product[]) => void;
}

/** Sepet boşalınca indirim de kalkar. */
const withCart = (cart: CartLine[]) => (cart.length === 0 ? { cart, adjustment: null } : { cart });

export const usePos = create<PosState>((set) => ({
  coupon: null,
  campaignsOff: false,
  setCoupon: (coupon) => set({ coupon }),
  setCampaignsOff: (campaignsOff) => set({ campaignsOff }),
  session: null,
  cart: [],
  adjustment: null,
  lastClosed: null,
  setSession: (session) => set({ session }),
  setLastClosed: (lastClosed) => set({ lastClosed }),
  lock: () => set({ session: null, cart: [], adjustment: null, lastClosed: null }),
  add: (product, options, quantity) =>
    set((state) => {
      const key = lineKey(product.id, options.map((o) => o.id));
      return { cart: merge([...state.cart, { key, product, options, quantity, complimentary: false }]) };
    }),
  changeQuantity: (key, delta) =>
    set((state) =>
      withCart(
        state.cart
          .map((l) => (l.key === key ? { ...l, quantity: Math.min(99, l.quantity + delta) } : l))
          .filter((l) => l.quantity > 0),
      ),
    ),
  remove: (key) => set((state) => withCart(state.cart.filter((l) => l.key !== key))),
  clearCart: () => set({ cart: [], adjustment: null }),
  applyAdjustment: (adjustment, complimentaryKeys) =>
    set((state) => ({
      adjustment,
      cart: merge(
        state.cart.map((l) => {
          const complimentary = adjustment !== null && complimentaryKeys.includes(l.key);
          return { ...l, complimentary, key: lineKey(l.product.id, l.options.map((o) => o.id), complimentary) };
        }),
      ),
    })),
  dropApproval: () => set((state) => (state.adjustment ? { adjustment: { ...state.adjustment, approval: null } } : {})),
  refreshProducts: (products) =>
    set((state) => {
      const byId = new Map(products.map((p) => [p.id, p]));
      if (!state.cart.some((l) => byId.has(l.product.id) && byId.get(l.product.id)!.priceKurus !== l.product.priceKurus)) {
        return {};
      }
      return { cart: state.cart.map((l) => (byId.has(l.product.id) ? { ...l, product: byId.get(l.product.id)! } : l)) };
    }),
}));

/** Seçenek grubunun ekranda gösterilecek açıklaması. */
export function groupHint(g: OptionGroup): string {
  if (g.maxSelect > 1) return g.minSelect > 0 ? `En az ${g.minSelect}, en fazla ${g.maxSelect}` : `En fazla ${g.maxSelect} seçim`;
  return g.minSelect > 0 ? 'Zorunlu' : 'İsteğe bağlı';
}
