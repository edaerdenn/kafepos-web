/**
 * Müşteri ekranı aktarım sözleşmesi: satış penceresi ile aynı bilgisayardaki ikinci monitörde açık müşteri ekranı
 * arasında, aynı origin'de BroadcastChannel ile giden mesajlar. Tutarlar kuruş cinsindendir.
 *
 * Sürüm kuralı (iki pencere güncellemeden sonra kısa süre farklı sürümde olabilir):
 * - Alan EKLEMEK sürümü değiştirmez; okuyan taraf bilmediği alanı yok sayar, eksik alanı varsayılanla doldurur.
 * - Alan silmek/anlamını değiştirmek CUSTOMER_DISPLAY_VERSION'ı artırır. Müşteri ekranı daha yeni sürümlü mesaj
 *   görürse kendini yeniden yükler (yeni kodu alır), daha eskisini görürse boşta ekranında kalır.
 *
 * Bu mesajlarda kasiyer oturumu, PIN, personel adı, onay bilgisi veya indirim sebebi ASLA bulunmaz: müşteri ekranı
 * sadece müşterinin görmesi gerekeni alır.
 */

export const CUSTOMER_DISPLAY_CHANNEL = 'kafepos-musteri-ekrani';
export const CUSTOMER_DISPLAY_VERSION = 1;

/** Satış penceresi değişiklik olmasa da bu aralıkla durumu yeniden yayınlar (canlılık sinyali). */
export const HEARTBEAT_MS = 2_000;
/** Müşteri ekranı bu süre mesaj almazsa (satış penceresi kapandı/yenilendi) boşta ekranına döner. */
export const STALE_AFTER_MS = 8_000;
/** Satış bittikten sonra "Teşekkürler" ekranının süresi. */
export const THANKS_MS = 6_000;

export interface CustomerLine {
  key: string;
  name: string;
  /** Seçenek adları (ör. "Büyük", "Yulaf sütü") */
  options: string[];
  quantity: number;
  /** İndirimsiz satır tutarı */
  grossKurus: number;
  /** Satıra düşen indirim/ikram (sepet indirimi payı dahil) */
  discountKurus: number;
  /** Ödenecek satır tutarı */
  totalKurus: number;
  complimentary: boolean;
  /** Satıra uygulanan kampanya adları (kombo, saat indirimi, kupon); eski satış penceresinde yok */
  campaigns?: string[];
}

export interface CustomerCart {
  lines: CustomerLine[];
  grossKurus: number;
  discountKurus: number;
  totalKurus: number;
  /** İndirim kampanyadan geliyorsa true ("Kampanya indirimi" yazılır); eski satış penceresinde yok */
  campaign?: boolean;
  /** Uygulanan kupon kodu */
  couponCode?: string | null;
}

export type PaymentMethod = 'CASH' | 'CARD' | 'MIXED';

/** Ödeme penceresindeki anlık durum (satış ekranının hesapladığı değerler). */
export interface CustomerPayment {
  method: PaymentMethod;
  totalKurus: number;
  /** Nakitte müşteriden alınan (girilmediyse null) */
  tenderedKurus: number | null;
  /** Nakitte para üstü (alınan tutardan az ise null) */
  changeKurus: number | null;
  /** Kart + nakitte karttan çekilecek kısım */
  cardKurus: number | null;
  /** Kart + nakitte nakit kalan */
  cashKurus: number | null;
  /** Tamamı ikram: ödeme alınmaz */
  free: boolean;
}

/** Satış kaydedildi: kısa süre "Teşekkürler" gösterilir. */
export interface CustomerThanks {
  totalKurus: number;
  discountKurus: number;
  changeKurus: number;
}

export type CustomerScreen =
  | { kind: 'idle' }
  | { kind: 'cart'; cart: CustomerCart }
  | { kind: 'payment'; cart: CustomerCart; payment: CustomerPayment }
  | { kind: 'thanks'; thanks: CustomerThanks };

export interface CustomerPlace {
  companyName: string | null;
  branchName: string | null;
}

export interface FeaturedProduct {
  name: string;
  priceKurus: number;
}

/** Satış penceresi → müşteri ekranı */
export interface CustomerStateMessage {
  v: number;
  type: 'state';
  /** Yayın anı (ms); müşteri ekranı sadece bilgi amaçlı kullanır */
  sentAt: number;
  place: CustomerPlace;
  /** Boşta ekranında gösterilen öne çıkan ürünler (boş olabilir) */
  featured: FeaturedProduct[];
  screen: CustomerScreen;
}

/** Satış penceresi kapanıyor/yenileniyor: müşteri ekranı beklemeden boşta ekranına geçer. */
export interface CustomerByeMessage {
  v: number;
  type: 'bye';
}

/** Müşteri ekranı → satış penceresi: yeni açıldım, son durumu gönder. */
export interface CustomerHelloMessage {
  v: number;
  type: 'hello';
}

export type CustomerDisplayMessage = CustomerStateMessage | CustomerByeMessage | CustomerHelloMessage;

/** Gelen verinin en azından sürüm ve tip taşıdığını kontrol eder (başka sürümden/bozuk mesaja karşı). */
export function isCustomerMessage(data: unknown): data is CustomerDisplayMessage {
  if (!data || typeof data !== 'object') return false;
  const m = data as { v?: unknown; type?: unknown };
  return typeof m.v === 'number' && (m.type === 'state' || m.type === 'bye' || m.type === 'hello');
}

/** BroadcastChannel yoksa (çok eski tarayıcı) null; müşteri ekranı özelliği sessizce devre dışı kalır. */
export function openChannel(): BroadcastChannel | null {
  return typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CUSTOMER_DISPLAY_CHANNEL);
}

/** Müşteri ekranı adresi: satış ekranıyla aynı origin ve sayfa, `?ekran=musteri`. */
export function customerDisplayUrl(): string {
  const url = new URL(window.location.href);
  url.search = '?ekran=musteri';
  url.hash = '';
  return url.toString();
}

export function isCustomerDisplayPage(): boolean {
  return new URLSearchParams(window.location.search).get('ekran') === 'musteri';
}
