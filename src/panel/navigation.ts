import type { Role } from './session';

export interface NavItem {
  label: string;
  path?: string;
  /** Henüz yapılmadıysa hangi fazda geleceği */
  comingIn?: string;
}

/** Rol bazlı menü. Yolu olmayanlar sonraki fazlarda gelecek modüller. */
export function navigationFor(role: Role): NavItem[] {
  const home: NavItem = { label: 'Ana Sayfa', path: '/' };
  switch (role) {
    case 'PLATFORM_ADMIN':
      return [
        home,
        { label: 'Firmalar', path: '/firmalar' },
        { label: 'Kasa Sürümleri', path: '/kasa-surumleri' },
        { label: 'İşlem Logları', path: '/loglar' },
      ];
    case 'COMPANY_MANAGER':
      return [
        home,
        { label: 'Menü ve Ürünler', path: '/menu' },
        { label: 'Fiyat Planları', path: '/fiyat-planlari' },
        { label: 'Kampanyalar', path: '/kampanyalar' },
        { label: 'Şubeler', path: '/subeler' },
        { label: 'Personel', path: '/personel' },
        { label: 'Son Satışlar', path: '/satislar' },
        { label: 'Raporlar', path: '/raporlar' },
        { label: 'Puantaj', path: '/puantaj' },
        { label: 'Tedarikçiler ve Stok', path: '/tedarikciler' },
        { label: 'İşlem Logları', path: '/loglar' },
      ];
    case 'BRANCH_MANAGER':
      return [
        home,
        { label: 'Gün Sonu', path: '/gun-sonu' },
        { label: 'Son Satışlar', path: '/satislar' },
        { label: 'Vardiya Planı', path: '/vardiya' },
        { label: 'Puantaj', path: '/puantaj' },
        { label: 'Stok ve Sipariş', path: '/tedarik' },
        { label: 'Vardiyalarım', path: '/vardiyalarim' },
        { label: 'Personel ve PIN', path: '/personel' },
        { label: 'Kasalar', path: '/kasalar' },
        { label: 'Şube Fiyatları', path: '/sube-fiyatlari' },
        { label: 'Fiyat Planları', path: '/fiyat-planlari' },
        { label: 'Kampanyalar', path: '/kampanyalar' },
      ];
    case 'BARISTA':
      return [home, { label: 'Vardiyalarım', path: '/vardiyalarim' }];
  }
}

export function canSeeAuditLogs(role: Role): boolean {
  return role === 'PLATFORM_ADMIN' || role === 'COMPANY_MANAGER';
}

/** Menüde alt sayfalar da (ör. /firmalar/123) ilgili maddeyi seçili göstersin. */
export function isActive(itemPath: string, current: string): boolean {
  return itemPath === '/' ? current === '/' : current === itemPath || current.startsWith(`${itemPath}/`);
}
