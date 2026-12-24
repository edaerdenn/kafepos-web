import { customerDisplayUrl } from './protocol';

/** Pencere adı sabit: tekrar basılınca ikinci pencere açılmaz, var olan yenilenir/öne gelir. */
const WINDOW_NAME = 'kafepos-musteri-ekrani';

export type OpenResult =
  /** İkinci monitör bulundu, pencere onun boyutunda oraya açıldı */
  | 'ikinci-ekran'
  /** Tek monitör görünüyor ya da tarayıcı ekran bilgisini vermedi: normal pencere açıldı */
  | 'pencere'
  /** Açılır pencere engellendi */
  | 'engellendi';

interface ScreenDetailed {
  availLeft: number;
  availTop: number;
  availWidth: number;
  availHeight: number;
  isPrimary: boolean;
}

interface ScreenDetails {
  screens: ScreenDetailed[];
  currentScreen: ScreenDetailed;
}

/**
 * Müşteri ekranını satış ekranıyla aynı tarayıcı profilinde açar (BroadcastChannel ancak böyle çalışır).
 * Chromium tabanlı tarayıcılarda (Edge/Chrome) "Pencere yönetimi" izniyle (Window Management API) ikinci monitörün
 * konum ve boyutunu alır; tarayıcı ilk seferde izin sorar. İzin yoksa pencere ana monitörde açılır, elle taşınır.
 * Tam ekran için müşteri penceresinde F11 (tarayıcının kendi özelliği) kullanılır; sayfa kendisi tam ekrana geçemez,
 * çünkü bunun için o pencerede bir dokunuş gerekir.
 */
export async function openCustomerDisplay(): Promise<OpenResult> {
  let features = 'popup,width=1280,height=800';
  let placed = false;
  const getScreenDetails = (window as unknown as { getScreenDetails?: () => Promise<ScreenDetails> }).getScreenDetails;
  if (typeof getScreenDetails === 'function') {
    try {
      const details = await getScreenDetails.call(window);
      const other = details.screens.find((s) => s !== details.currentScreen && !s.isPrimary)
        ?? details.screens.find((s) => s !== details.currentScreen);
      if (other) {
        features = `popup,left=${other.availLeft},top=${other.availTop},width=${other.availWidth},height=${other.availHeight}`;
        placed = true;
      }
    } catch {
      // İzin verilmedi ya da desteklenmiyor: normal pencere
    }
  }
  const win = window.open(customerDisplayUrl(), WINDOW_NAME, features);
  if (!win) return 'engellendi';
  try {
    // Müşteri penceresi satış penceresine (ve oradaki oturuma) erişemesin; veri sadece BroadcastChannel ile gider
    win.opener = null;
    win.focus();
  } catch {
    // Bazı tarayıcılar odak vermeye izin vermez; önemli değil
  }
  return placed ? 'ikinci-ekran' : 'pencere';
}
