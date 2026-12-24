import { local } from './agent';

/**
 * Kasaya bağlı donanım: fiş yazıcısı (ESC/POS), yazıcıya bağlı para çekmecesi ve yazarkasa (ÖKC) modu.
 * Yazdırma satışı hiçbir zaman engellemez; hata olursa durum çubuğunda görünür.
 */

export type PrinterType = 'YOK' | 'AG' | 'WINDOWS';
export type AutoPrint = 'HER_ZAMAN' | 'SOR' | 'HICBIR_ZAMAN';
export type FiscalMode = 'MANUEL' | 'SIMULATOR' | 'GMP3';

export interface HardwareSettings {
  printerType: PrinterType;
  /** Ağ yazıcısının IP adresi */
  host: string | null;
  port: number;
  /** Windows'ta kurulu yazıcının adı */
  windowsPrinter: string | null;
  /** 58 veya 80 mm */
  paperWidth: number;
  /** ESC t n: yazıcının Türkçe kod sayfası numarası */
  codePage: number;
  /** Türkçe harfleri sadeleştir (ç→c, ş→s...) */
  transliterate: boolean;
  autoPrint: AutoPrint;
  drawerKickOnCash: boolean;
  /** Çekmece kablosunun bağlı olduğu pin: 2 veya 5 */
  drawerPin: number;
  fiscalMode: FiscalMode;
  footer: string | null;
}

export interface HardwareStatus {
  printerType: PrinterType;
  autoPrint: AutoPrint;
  fiscalMode: FiscalMode;
  lastPrintAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  /** Son hata satış sonrası otomatik yazdırmada mı oldu (ekranda bildirim gösterilir) */
  lastErrorAfterSale: boolean;
}

/** Satışın yazarkasa durumu: elle kesilecek, cihazdan geldi ya da cihaz hata verdi. */
export type FiscalStatus = 'MANUEL' | 'CIHAZ' | 'HATA';

export const hardware = {
  settings: () => local<HardwareSettings>('/local/hardware/settings'),
  save: (settings: HardwareSettings) =>
    local<HardwareSettings>('/local/hardware/settings', { method: 'PUT', body: JSON.stringify(settings) }),
  /** Windows'ta kurulu yazıcılar */
  printers: () => local<string[]>('/local/hardware/printers'),
  testPrint: () => local<void>('/local/hardware/test-print', { method: 'POST' }),
  openDrawer: (reason: string, approvalId: string | null) =>
    local<void>('/local/hardware/drawer/open', { method: 'POST', body: JSON.stringify({ reason, approvalId }) }),
  printSale: (saleId: string) => local<void>(`/local/hardware/sales/${saleId}/print`, { method: 'POST' }),
  printDrawerSummary: (drawerId: string) =>
    local<void>(`/local/hardware/drawer-sessions/${drawerId}/print`, { method: 'POST' }),
  /** Yazarkasadan elle kesilen fişin numarası (isteğe bağlı) */
  setFiscalReceiptNo: (saleId: string, fiscalReceiptNo: string) =>
    local<void>(`/local/sales/${saleId}/fiscal-receipt`, { method: 'POST', body: JSON.stringify({ fiscalReceiptNo }) }),
};
