import type { Role } from './session';

export type AccountStatus = 'ACTIVE' | 'SUSPENDED';

export interface CompanySummary {
  id: string;
  name: string;
  taxNo: string | null;
  status: AccountStatus;
  branchCount: number;
  createdAt: string;
}

export interface BranchView {
  id: string;
  companyId: string;
  name: string;
  address: string | null;
  status: AccountStatus;
  licenseStart: string;
  licenseEnd: string;
  licenseDaysLeft: number;
  maxTerminals: number;
  activeTerminals: number;
  dayCutoffHour: number;
}

export interface UserView {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  roleLabel: string;
  branchId: string | null;
  branchName: string | null;
  active: boolean;
  hasPassword: boolean;
  hasPin: boolean;
  createdAt: string;
}

export interface CompanyDetail {
  id: string;
  name: string;
  taxNo: string | null;
  status: AccountStatus;
  createdAt: string;
  branches: BranchView[];
  managers: UserView[];
}

export interface CategoryView {
  id: string;
  name: string;
  sortOrder: number;
  active: boolean;
}

export interface ProductView {
  id: string;
  categoryId: string;
  name: string;
  basePrice: number;
  vatRate: number;
  featured: boolean;
  sortOrder: number;
  active: boolean;
  optionGroupIds: string[];
}

export interface OptionItemView {
  id: string;
  name: string;
  priceDelta: number;
  sortOrder: number;
}

export interface OptionGroupView {
  id: string;
  name: string;
  minSelect: number;
  maxSelect: number;
  sortOrder: number;
  active: boolean;
  items: OptionItemView[];
}

export interface CatalogView {
  categories: CategoryView[];
  products: ProductView[];
  optionGroups: OptionGroupView[];
}

export interface BranchProductView {
  productId: string;
  productName: string;
  categoryId: string;
  categoryName: string;
  basePrice: number;
  priceOverride: number | null;
  available: boolean;
  effectivePrice: number;
}

/** Kasanın bildirdiği güncelleme durumu; eski kasalarda alanlar null. */
export interface TerminalUpdateState {
  updateStatus: 'YOK' | 'INDIRILIYOR' | 'HAZIR' | 'HATA' | 'KURULUYOR' | null;
  updateVersion: string | null;
  updateError: string | null;
  updateInstallable: boolean | null;
  updateReportedAt: string | null;
}

export interface TerminalView extends TerminalUpdateState {
  id: string;
  code: number;
  name: string;
  active: boolean;
  appVersion: string | null;
  lastSyncAt: string | null;
  createdAt: string;
}

// ---------------------------------------------------------------- gün sonu

export interface DayEndReport {
  branchId: string;
  branchName: string;
  companyName: string;
  businessDate: string;
  generatedAt: string;
  close: { closedAt: string; closedBy: string; note: string | null } | null;
  totals: {
    saleCount: number;
    gross: number;
    discount: number;
    net: number;
    vat: number;
    averageTicket: number;
    cancelledCount: number;
    cancelledAmount: number;
    /** Kampanya/kupon indirimi (kampanyalardan önce kapatılmış günlerde boş) */
    campaignDiscount: number | null;
    /** Elle (yönetici onaylı) indirim ve ikram */
    manualDiscount: number | null;
  };
  vat: { rate: number; net: number; base: number; vat: number }[];
  payments: { cash: number; card: number };
  products: { category: string; product: string; quantity: number; amount: number }[];
  options: { group: string; option: string; quantity: number }[];
  staff: { name: string; saleCount: number; net: number }[];
  hourly: { hour: number; saleCount: number; net: number }[];
  cancellations: {
    receiptNo: string;
    occurredAt: string;
    cancelledAt: string;
    soldBy: string;
    cancelledBy: string | null;
    approvedBy: string | null;
    amount: number;
    reason: string | null;
  }[];
  discounts: {
    receiptNo: string;
    occurredAt: string;
    soldBy: string;
    approvedBy: string | null;
    discount: number;
    complimentaryLines: number;
    reason: string | null;
  }[];
  cashSessions: {
    terminal: string;
    openedAt: string;
    openedBy: string;
    openingFloat: number;
    cashSales: number;
    expected: number;
    closedAt: string | null;
    closedBy: string | null;
    counted: number | null;
    difference: number | null;
    note: string | null;
  }[];
  terminals: { name: string; code: number; lastSyncAt: string | null; stale: boolean }[];
  warnings: string[];
  late: { lateSales: number; lateSalesAmount: number; lateCancellations: number } | null;
  /** Kampanya bazında kullanım (eski kapanışlarda boş) */
  campaigns: { name: string; type: CampaignType; useCount: number; discount: number; flaggedCount: number }[] | null;
}

// ---------------------------------------------------------------- kampanyalar (server: CampaignService)

export type CampaignType = 'TIME_DISCOUNT' | 'COMBO' | 'COUPON';

export interface CampaignSlotView {
  name: string;
  productIds: string[];
  categoryIds: string[];
}

export interface CampaignView {
  id: string;
  name: string;
  type: CampaignType;
  active: boolean;
  allBranches: boolean;
  branchIds: string[];
  discountKind: 'PERCENT' | 'AMOUNT' | null;
  discountValue: number | null;
  comboPrice: number | null;
  slots: CampaignSlotView[];
  /** 1 pazartesi … 7 pazar */
  days: number[];
  startMinute: number | null;
  endMinute: number | null;
  startDate: string | null;
  endDate: string | null;
  couponMode: 'GENERAL' | 'SINGLE_USE' | null;
  couponCode: string | null;
  usageLimit: number | null;
  codeCount: number;
  usedCodeCount: number;
  useCount: number;
  discountTotal: number;
  flaggedCount: number;
  limitReached: boolean;
  /** Kampanyanın durdurulduğu şubeler (o şubelerin kasalarına inmez) */
  pausedBranchIds: string[];
}

export interface CampaignStats {
  campaignId: string;
  name: string;
  useCount: number;
  discount: number;
  branches: { branchId: string; branchName: string; useCount: number; discount: number }[];
  flagged: {
    saleId: string;
    receiptNo: string;
    branchName: string;
    occurredAt: string;
    couponCode: string | null;
    discount: number;
    flags: string[];
  }[];
}

export interface BranchDaySummary {
  branchId: string;
  branchName: string;
  businessDate: string;
  saleCount: number;
  net: number;
  cash: number;
  card: number;
  closed: boolean;
}

// ---------------------------------------------------------------- vardiya

export interface ShiftTemplate {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  sortOrder: number;
  active: boolean;
}

export interface ShiftAssignment {
  id: string;
  userId: string;
  workDate: string;
  startTime: string;
  endTime: string;
  note: string | null;
  hours: number;
}

export interface WeekPlan {
  branchId: string;
  branchName: string;
  weekStart: string;
  days: string[];
  staff: { id: string; fullName: string; role: string; weekHours: number; overLimit: boolean }[];
  assignments: ShiftAssignment[];
  templates: ShiftTemplate[];
  warnings: string[];
}

// ---------------------------------------------------------------- tedarik

export interface Supplier {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  note: string | null;
  active: boolean;
}

export interface StockItem {
  id: string;
  supplierId: string | null;
  supplierName: string | null;
  name: string;
  unit: string;
  sortOrder: number;
  active: boolean;
}

export interface BranchStockLine {
  stockItemId: string;
  name: string;
  unit: string;
  supplierId: string | null;
  supplierName: string | null;
  currentQty: number;
  parLevel: number;
  suggested: number;
  countedAt: string | null;
  countedBy: string | null;
}

/** server: StockMovementView. quantity stoğa etkisidir (+ giriş, − çıkış). */
export type StockMovementKind = 'SATIS' | 'IPTAL' | 'SAYIM' | 'TESLIM';

export interface StockMovement {
  id: number;
  kind: StockMovementKind;
  quantity: number;
  occurredAt: string;
  /** Satış/iptalde fiş no, teslimde sipariş no. */
  reference: string | null;
  createdBy: string | null;
}

export interface ConsumptionLine {
  stockItemId: string;
  name: string;
  unit: string;
  consumed: number;
  received: number;
  countVariance: number;
}

/** Ürün reçetesinde 1 adet için harcanan; seçenekte ürün başına eklenen (+) veya düşülen (−) miktar. */
export interface RecipeLine {
  stockItemId: string;
  name: string;
  unit: string;
  quantity: number;
}

export interface RecipesView {
  products: { productId: string; lines: RecipeLine[] }[];
  options: { optionItemId: string; lines: RecipeLine[] }[];
}

export type OrderStatus = 'DRAFT' | 'SENT' | 'RECEIVED' | 'CANCELLED';

export interface OrderSummary {
  id: string;
  orderNo: string;
  supplierId: string | null;
  supplierName: string | null;
  status: OrderStatus;
  lineCount: number;
  createdAt: string;
  createdBy: string;
  sentAt: string | null;
  receivedAt: string | null;
}

export interface OrderDetail extends Omit<OrderSummary, 'lineCount'> {
  branchId: string;
  branchName: string;
  supplierPhone: string | null;
  supplierEmail: string | null;
  note: string | null;
  receivedBy: string | null;
  lines: { id: string; stockItemId: string; name: string; unit: string; quantity: number; receivedQty: number | null }[];
}

export interface SaleView {
  id: string;
  receiptNo: string;
  branchName: string;
  terminalName: string;
  userName: string;
  businessDate: string;
  occurredAt: string;
  receivedAt: string;
  total: number;
  paymentMethods: string[];
  lines: { productName: string; quantity: number; lineTotal: number; options: string[] }[];
  /** Yazarkasanın mali fiş numarası (girildiyse) */
  fiscalReceiptNo: string | null;
}

// ---------------------------------------------------------------- ileri tarihli fiyat planları

export type PricePlanRule = 'PERCENT' | 'AMOUNT' | 'FIXED';

export interface PricePlanItemView {
  productId: string;
  productName: string;
  oldPrice: number;
  newPrice: number;
}

/** branchId boşsa firma menü fiyatı planı. */
export interface PricePlanView {
  id: string;
  branchId: string | null;
  branchName: string | null;
  name: string | null;
  effectiveAt: string;
  status: 'PLANNED' | 'APPLIED' | 'CANCELLED';
  ruleKind: PricePlanRule;
  ruleValue: number;
  roundingStep: number | null;
  createdByName: string | null;
  createdAt: string;
  appliedAt: string | null;
  cancelledAt: string | null;
  cancelledByName: string | null;
  items: PricePlanItemView[];
}

export interface PricePlanPreview {
  effectiveAt: string;
  items: {
    productId: string;
    productName: string;
    categoryName: string;
    oldPrice: number;
    newPrice: number;
    otherPlanned: number;
  }[];
  unchanged: number;
}
