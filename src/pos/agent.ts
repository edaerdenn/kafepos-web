import { ApiRequestError, readJson, send } from '@shared/http';
import { usePos } from './store';
import type { FiscalStatus, HardwareStatus } from './hardware';
import type { Campaign } from './campaigns';

/**
 * Satış ekranı sadece aynı bilgisayardaki Kasa Servisi ile konuşur (/local/...).
 * İnternet olmasa da bu istekler çalışır. Tutarlar kuruş cinsindendir.
 */

/** Merkeze ulaşmamış kayıt. rejected: merkez reddetti; değilse hâlâ deneniyor ama gönderilemiyor. */
export interface SyncProblem {
  id: string;
  type: 'SALE' | 'CANCEL' | 'CASH_SESSION' | 'EVENT' | 'TIME_ENTRY';
  receiptNo: string | null;
  error: string | null;
  attempts: number;
  createdAt: string;
  rejected: boolean;
  /** Kaydı tanıtan kısa bilgi (mesai kaydında personelin adı) */
  detail?: string | null;
}

/** Puantaj: kişinin mesai durumu. DISARIDA: mesaide değil. */
export type TimeClockState = 'DISARIDA' | 'MESAIDE' | 'MOLADA';
export type TimeClockAction = 'START' | 'BREAK_START' | 'BREAK_END' | 'END';

export interface TimeClockStatus {
  userId: string;
  fullName: string;
  state: TimeClockState;
  clockInAt: string | null;
  breakStartAt: string | null;
  businessDate: string;
  /** Bugünkü (iş günü) çalışma, mola düşülmüş; açık mesai şu ana kadar sayılır */
  todayWorkedMinutes: number;
  todayBreakMinutes: number;
  /** Yapılan işlemin sonucu */
  message: string | null;
  /** Bu haftanın (pazartesi–pazar) günlük toplamları, kasadaki yerel veriden */
  weekStart: string;
  week: { date: string; workedMinutes: number; breakMinutes: number }[];
  weekWorkedMinutes: number;
  weekBreakMinutes: number;
}

export interface LicenseState {
  allowed: boolean;
  code: string | null;
  message: string | null;
  daysLeft: number | null;
}

export interface AgentStatus {
  agentVersion: string;
  paired: boolean;
  revoked: boolean;
  terminalName: string | null;
  terminalCode: string | null;
  companyName: string | null;
  branchName: string | null;
  serverReachable: boolean;
  lastServerContactAt: string | null;
  lastPullAt: string | null;
  pendingSync: number;
  /** Merkezin reddettiği ya da uzun süredir gönderilemeyen kayıt sayısı */
  syncProblems: number;
  catalogReady: boolean;
  license: LicenseState;
  drawerOpen: boolean;
  /** Merkezde en son kapatılan iş günü (YYYY-AA-GG) */
  lastClosedDate: string | null;
  /** Fiş yazıcısı, otomatik fiş ve yazarkasa modu */
  hardware: HardwareStatus;
  /** Kasa Servisi güncellemesi */
  updateStatus: UpdateStatus;
  updateVersion: string | null;
  updateError: string | null;
  /** Güncelleme bu kurulumda kurulabilir mi (geliştirme ortamında sadece bildirilir) */
  updateInstallable: boolean;
}

export type UpdateStatus = 'YOK' | 'INDIRILIYOR' | 'HAZIR' | 'HATA' | 'KURULUYOR';

/** Açık kasa çekmecesi. Beklenen nakit = açılış nakdi + iptal edilmemiş nakit satışlar. */
export interface Drawer {
  id: string;
  businessDate: string;
  openedAt: string;
  openedBy: string;
  openingFloatKurus: number;
  saleCount: number;
  cashSalesKurus: number;
  cardSalesKurus: number;
  expectedKurus: number;
}

export interface DrawerClosed {
  id: string;
  expectedKurus: number;
  countedKurus: number;
  differenceKurus: number;
}

export type ApprovalPurpose = 'DISCOUNT' | 'CANCEL' | 'CEKMECE';

export interface Approval {
  approvalId: string;
  managerName: string;
  expiresAt: string;
}

export interface StaffMember {
  id: string;
  fullName: string;
  role: 'BRANCH_MANAGER' | 'BARISTA';
}

export interface Product {
  id: string;
  categoryId: string;
  name: string;
  priceKurus: number;
  vatRate: number;
  featured: boolean;
  optionGroupIds: string[];
}

export interface OptionItem {
  id: string;
  name: string;
  priceDeltaKurus: number;
}

export interface OptionGroup {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  items: OptionItem[];
}

export interface Catalog {
  categories: { id: string; name: string }[];
  products: Product[];
  optionGroups: OptionGroup[];
  popularProductIds: string[];
  daypart: number;
  /** Menünün bir sonraki değişeceği an: gün dilimi sonu ya da daha önceyse ilk fiyat değişikliği */
  nextChangeAt: string;
  /** Gün diliminin (çok satanlar listesinin) bittiği an; eski Kasa Servisi göndermez */
  daypartEndsAt?: string;
}

export interface Session {
  token: string;
  userId: string;
  fullName: string;
  role: string;
}

/** Sepet indirimi: yüzde (1-100) ya da tutar (kuruş). */
export interface DiscountRequest {
  percent?: number;
  amountKurus?: number;
}

export interface SaleRequest {
  id: string;
  items: { productId: string; quantity: number; optionItemIds: string[]; complimentary: boolean }[];
  payments: { method: 'CASH' | 'CARD'; amountKurus: number; tenderedKurus?: number | null }[];
  discount: DiscountRequest | null;
  discountReason: string | null;
  /** Barista indirim/ikram yapıyorsa yöneticinin verdiği onay */
  approvalId: string | null;
  /** Kasiyerin girdiği kupon kodu */
  couponCode?: string | null;
  /** Otomatik kampanyalar (saat indirimi, kombo) sepetten kaldırıldı */
  campaignsOff?: boolean;
  /** Ekranın kampanyaları hesapladığı an (kasa en fazla 10 dk öncesini kabul eder) */
  pricedAt?: string;
}

export interface SaleResult {
  id: string;
  receiptNo: string;
  totalKurus: number;
  discountKurus: number;
  changeKurus: number;
  occurredAt: string;
  duplicate: boolean;
  /** Yazarkasanın verdiği mali fiş numarası (simülatör/cihaz) */
  fiscalReceiptNo: string | null;
  /** Yazarkasa hata verdiyse kasiyere uyarı: mali fiş elle kesilmeli */
  fiscalError: string | null;
  /** Bilgi fişi arka planda yazdırılıyor */
  printing: boolean;
  /** Çekmece açılıyor (nakit ödeme) */
  drawerKick: boolean;
}

export interface RecentSale {
  id: string;
  receiptNo: string;
  userName: string;
  totalKurus: number;
  discountKurus: number;
  changeKurus: number;
  paymentSummary: string;
  occurredAt: string;
  status: 'COMPLETED' | 'CANCELLED';
  /** Açık çekmecede ve günü kapanmamışsa iptal edilebilir */
  cancellable: boolean;
  cancelReason: string | null;
  synced: boolean;
  fiscalReceiptNo: string | null;
  fiscalStatus: FiscalStatus;
}

export async function local<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set('Content-Type', 'application/json');
  const token = usePos.getState().session?.token;
  if (token) headers.set('X-Pos-Session', token);
  try {
    return await readJson<T>(await send(path, { ...init, headers }));
  } catch (error) {
    // Oturum süresi dolduysa kilit ekranına dön
    if (error instanceof ApiRequestError && error.code === 'OTURUM_YOK') {
      usePos.getState().lock();
    }
    throw error;
  }
}

export const agent = {
  status: () => local<AgentStatus>('/local/status'),
  staff: () => local<StaffMember[]>('/local/staff'),
  catalog: () => local<Catalog>('/local/catalog'),
  pair: (body: { username: string; password: string; terminalName: string }) =>
    local<{ branchName: string; terminalName: string }>('/local/pairing', { method: 'POST', body: JSON.stringify(body) }),
  login: (userId: string, pin: string) =>
    local<Session>('/local/auth/pin', { method: 'POST', body: JSON.stringify({ userId, pin }) }),
  logout: () => local<void>('/local/auth/logout', { method: 'POST' }),
  sell: (body: SaleRequest) => local<SaleResult>('/local/sales', { method: 'POST', body: JSON.stringify(body) }),
  recent: () => local<RecentSale[]>('/local/sales/recent'),
  syncNow: () => local<void>('/local/sync', { method: 'POST' }),
  syncProblems: () => local<SyncProblem[]>('/local/sync/problems'),
  retrySync: (id: string) => local<void>(`/local/sync/problems/${id}/retry`, { method: 'POST' }),
  /** Açık çekmece yoksa null */
  drawer: async () => (await local<Drawer | null>('/local/drawer')) ?? null,
  openDrawer: (openingFloatKurus: number) =>
    local<Drawer>('/local/drawer/open', { method: 'POST', body: JSON.stringify({ openingFloatKurus }) }),
  closeDrawer: (countedKurus: number, note: string) =>
    local<DrawerClosed>('/local/drawer/close', { method: 'POST', body: JSON.stringify({ countedKurus, note }) }),
  approve: (managerId: string, pin: string, purpose: ApprovalPurpose) =>
    local<Approval>('/local/approvals', { method: 'POST', body: JSON.stringify({ managerId, pin, purpose }) }),
  cancel: (saleId: string, reason: string, approvalId: string | null) =>
    local<RecentSale>(`/local/sales/${saleId}/cancel`, { method: 'POST', body: JSON.stringify({ reason, approvalId }) }),
  /** Otomatik kampanyalar (saat/gün indirimi, kombo) */
  campaigns: () => local<Campaign[]>('/local/campaigns'),
  /** Kupon kodunu doğrular; geçersizse sebebiyle hata */
  coupon: (code: string) => local<Campaign>(`/local/coupons/${encodeURIComponent(code.trim())}`),
  /** Şube yöneticisi, çekmece kapalıyken: Kasa Servisi güncellenip yeniden başlar */
  applyUpdate: () => local<{ status: UpdateStatus }>('/local/update/apply', { method: 'POST' }),
  /** Puantaj (satış oturumu gerekmez; her istek kişinin kendi PIN'iyle) */
  timeClockStatus: (userId: string, pin: string) =>
    local<TimeClockStatus>('/local/timeclock/status', { method: 'POST', body: JSON.stringify({ userId, pin }) }),
  timeClockPunch: (userId: string, pin: string, action: TimeClockAction) =>
    local<TimeClockStatus>('/local/timeclock/punch', { method: 'POST', body: JSON.stringify({ userId, pin, action }) }),
};

/** Onay alınmadan/süresi geçmiş onayla yapılan işlemin hata kodları. */
export const APPROVAL_ERRORS = new Set(['ONAY_GEREKLI', 'ONAY_GECERSIZ']);
