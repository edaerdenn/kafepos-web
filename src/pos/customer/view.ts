import { create } from 'zustand';
import { lineTotal, summarize, type Adjustment, type CartLine } from '../store';
import type { CustomerCart, CustomerPayment, CustomerScreen, CustomerThanks } from './protocol';

/**
 * Satış ekranının kampanya/kupon hesabının sonucu (SalesScreen yazar). Kampanya uygulanmışsa müşteri ekranı
 * indirimleri buradan alır; hesap satış ekranında bir kez yapılır, burada tekrarlanmaz.
 */
export interface CampaignPricingView {
  discountKurus: number;
  /** Sepet satırı sırasıyla satıra düşen kampanya indirimi */
  lineDiscounts: number[];
  /** Sepet satırı sırasıyla satıra uygulanan kampanya adları */
  lineCampaigns: string[][];
  couponCode: string | null;
}

/**
 * Sepetten müşteri ekranı görünümü üreten TEK yer. Tutarlar satış ekranının kullandığı hesaptan (`summarize`)
 * gelir; burada yeniden fiyat/indirim hesabı yapılmaz. Yeni bir indirim türü (ör. satır bazında kampanya)
 * eklendiğinde müşteri ekranına sadece buradan geçirilir.
 */
export function customerCartView(cart: CartLine[], adjustment: Adjustment | null,
                                 campaign: CampaignPricingView | null = null): CustomerCart {
  // Kampanya sonucu bu sepete ait değilse (satır sayısı tutmuyor) kullanılmaz
  const pricing = campaign && campaign.lineDiscounts.length === cart.length ? campaign : null;
  const manual = summarize(cart, adjustment?.discount ?? null);
  const gross = manual.gross;
  const summary = pricing
    ? { gross, discount: pricing.discountKurus, total: gross - pricing.discountKurus, lineDiscounts: pricing.lineDiscounts }
    : manual;
  return {
    lines: cart.map((line, i) => {
      const gross = lineTotal(line);
      const discount = summary.lineDiscounts[i] ?? 0;
      return {
        key: line.key,
        name: line.product.name,
        options: line.options.map((o) => o.name),
        quantity: line.quantity,
        grossKurus: gross,
        discountKurus: discount,
        totalKurus: gross - discount,
        complimentary: line.complimentary,
        campaigns: pricing?.lineCampaigns[i] ?? [],
      };
    }),
    grossKurus: summary.gross,
    discountKurus: summary.discount,
    totalKurus: summary.total,
    campaign: !!pricing,
    couponCode: pricing?.couponCode ?? null,
  };
}

/**
 * Ödeme penceresinin müşteri ekranına yansıyan durumu. Ödeme penceresi (PaymentModal) yazar; satış penceresindeki
 * yayıncı okur. Kasiyer oturumu burada tutulmaz.
 */
interface CustomerDisplayState {
  payment: CustomerPayment | null;
  thanks: (CustomerThanks & { until: number }) | null;
  /** Sepette kampanya/kupon uygulanmışsa satış ekranının hesabı */
  campaign: CampaignPricingView | null;
  setPayment: (payment: CustomerPayment | null) => void;
  setCampaign: (campaign: CampaignPricingView | null) => void;
  showThanks: (thanks: CustomerThanks, durationMs: number) => void;
  clearThanks: () => void;
}

export const useCustomerDisplay = create<CustomerDisplayState>((set) => ({
  payment: null,
  thanks: null,
  campaign: null,
  setPayment: (payment) => set({ payment }),
  setCampaign: (campaign) => set({ campaign }),
  showThanks: (thanks, durationMs) => set({ payment: null, thanks: { ...thanks, until: Date.now() + durationMs } }),
  clearThanks: () => set({ thanks: null }),
}));

/**
 * Müşteri ekranında ne görüneceği. Öncelik: kasa kilitli/çekmece kapalı → boşta; yeni satışa başlandıysa sepet;
 * az önce satış bittiyse teşekkürler; ödeme penceresi açıksa ödeme; sepet doluysa sepet; değilse boşta.
 */
export function customerScreen(input: {
  /** Satış ekranı açık (oturum var, çekmece açık, menü hazır) */
  selling: boolean;
  cart: CartLine[];
  adjustment: Adjustment | null;
  payment: CustomerPayment | null;
  thanks: (CustomerThanks & { until: number }) | null;
  campaign?: CampaignPricingView | null;
  now: number;
}): CustomerScreen {
  const { selling, cart, adjustment, payment, thanks, now } = input;
  if (!selling) return { kind: 'idle' };
  if (cart.length === 0 && thanks && thanks.until > now) {
    return { kind: 'thanks', thanks: { totalKurus: thanks.totalKurus, discountKurus: thanks.discountKurus, changeKurus: thanks.changeKurus } };
  }
  if (cart.length === 0) return { kind: 'idle' };
  const view = customerCartView(cart, adjustment, input.campaign ?? null);
  return payment ? { kind: 'payment', cart: view, payment } : { kind: 'cart', cart: view };
}
