import { create } from 'zustand';
import { ApiRequestError, readJson, send } from '@shared/http';

export type Role = 'PLATFORM_ADMIN' | 'COMPANY_MANAGER' | 'BRANCH_MANAGER' | 'BARISTA';

/** server: UserProfile */
export interface UserProfile {
  id: string;
  username: string;
  fullName: string;
  role: Role;
  roleLabel: string;
  companyId: string | null;
  companyName: string | null;
  branchId: string | null;
  branchName: string | null;
  licenseEnd: string | null;
  licenseDaysLeft: number | null;
}

interface TokenResponse {
  accessToken: string;
  expiresAt: string;
  user: UserProfile;
}

/** Lisans/hesap durumu yüzünden erişimin kapandığını bildiren hata kodları. */
const LICENSE_CODES = new Set(['LISANS_SURESI_DOLDU', 'LISANS_BASLAMADI', 'SUBE_ASKIDA', 'FIRMA_ASKIDA']);

interface SessionState {
  status: 'loading' | 'anonymous' | 'authenticated';
  /** Erişim anahtarı sadece bellekte tutulur (sayfa yenilenince çerezle yeniden alınır). */
  accessToken: string | null;
  user: UserProfile | null;
  /** Lisans dolduysa veya hesap askıya alındıysa gösterilecek mesaj. */
  blockedMessage: string | null;
}

export const useSession = create<SessionState>(() => ({
  status: 'loading',
  accessToken: null,
  user: null,
  blockedMessage: null,
}));

function setSession(response: TokenResponse) {
  useSession.setState({
    status: 'authenticated',
    accessToken: response.accessToken,
    user: response.user,
    blockedMessage: null,
  });
}

function clearSession(blockedMessage: string | null = null) {
  useSession.setState({ status: 'anonymous', accessToken: null, user: null, blockedMessage });
}

export async function login(username: string, password: string): Promise<void> {
  const response = await send('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  setSession(await readJson<TokenResponse>(response));
}

export async function logout(): Promise<void> {
  try {
    await send('/api/auth/logout', { method: 'POST' });
  } finally {
    clearSession();
  }
}

/**
 * Yenileme çereziyle yeni erişim anahtarı alır.
 * Aynı anda birden fazla çağrı gelirse tek istek atılır: yenileme anahtarı her kullanımda
 * değiştiği için paralel istekler sunucuda "çalınmış anahtar" olarak algılanıp oturumu kapatırdı.
 */
let refreshInFlight: Promise<boolean> | null = null;

export function refreshSession(): Promise<boolean> {
  refreshInFlight ??= (async () => {
    try {
      const response = await send('/api/auth/refresh', { method: 'POST' });
      setSession(await readJson<TokenResponse>(response));
      return true;
    } catch (error) {
      if (error instanceof ApiRequestError && LICENSE_CODES.has(error.code)) {
        clearSession(error.message);
      } else if (error instanceof ApiRequestError) {
        clearSession();
      } else {
        // Ağ hatası: oturumu silme, kullanıcı bağlantı gelince tekrar deneyebilir
        if (useSession.getState().status === 'loading') clearSession();
      }
      return false;
    } finally {
      refreshInFlight = null;
    }
  })();
  return refreshInFlight;
}

/** Dosya uçları (PDF, Excel) yetki istediği için düz bağlantı yerine anahtarla çekilir. */
export async function fetchFile(path: string): Promise<Blob> {
  const call = () => {
    const token = useSession.getState().accessToken;
    return send(path, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  };
  let response = await call();
  if (response.status === 401 && (await refreshSession())) {
    response = await call();
  }
  if (!response.ok) {
    await readJson(response); // sunucunun hata mesajını fırlatır
  }
  return response.blob();
}

/** Tarayıcının dosya bağlantısını hemen silmek bazı tarayıcılarda indirmeyi iptal eder; bir süre sonra silinir. */
const REVOKE_AFTER_MS = 60_000;

/** Dosyayı İndirilenler klasörüne kaydeder. */
export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  // Bağlantı sayfaya eklenmeden tıklanırsa bazı tarayıcılar indirmeyi yok sayar
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), REVOKE_AFTER_MS);
}


/**
 * Merkez sunucuya yetkili istek atar. Erişim anahtarı süresi dolmuşsa bir kez yenileyip tekrar dener.
 */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const call = () => {
    const headers = new Headers(init.headers);
    const token = useSession.getState().accessToken;
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    return send(path, { ...init, headers });
  };

  let response = await call();
  if (response.status === 401 && (await refreshSession())) {
    response = await call();
  }
  try {
    return await readJson<T>(response);
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      clearSession();
    } else if (error instanceof ApiRequestError && error.status === 403 && LICENSE_CODES.has(error.code)) {
      clearSession(error.message);
    }
    throw error;
  }
}
