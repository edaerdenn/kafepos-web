import { Badge, Tooltip } from '@mantine/core';
import { formatDateTime } from '@shared/format';
import type { TerminalUpdateState } from '../types';

/**
 * Kasanın merkeze bildirdiği güncelleme durumu (agent UpdateService → POST /api/sync/update/status).
 * Eski kasalar durum bildirmez: "Bildirilmedi".
 */
export function UpdateStateBadge({ state }: { state: TerminalUpdateState }) {
  const { updateStatus: status, updateVersion: version, updateError: error, updateInstallable: installable } = state;
  const reported = state.updateReportedAt ? `Son bildirim: ${formatDateTime(state.updateReportedAt)}` : '';

  let color = 'gray';
  let label: string;
  let hint: string;
  switch (status) {
    case null:
      label = 'Bildirilmedi';
      hint = 'Bu kasa güncelleme durumunu bildirmiyor (eski sürüm) veya merkeze henüz ulaşmadı.';
      break;
    case 'YOK':
      if (installable === false) {
        label = 'Geliştirme kurulumu';
        hint = 'Bu kasa paket dışından çalışıyor; güncelleme almaz.';
      } else {
        color = 'green';
        label = 'Güncel';
        hint = 'Merkezde bu kasanın sürümünden yeni, yayında bir sürüm yok.';
      }
      break;
    case 'INDIRILIYOR':
      color = 'blue';
      label = `${version ?? ''} indiriliyor`;
      hint = 'Paket kasaya indiriliyor.';
      break;
    case 'HAZIR':
      color = 'yellow';
      label = `${version ?? ''} kurulmayı bekliyor`;
      hint =
        installable === false
          ? 'Geliştirme kurulumu: güncelleme sadece bildirilir, kurulmaz.'
          : 'Kasa çekmecesi kapalı ve kimse giriş yapmamışken kendiliğinden kurulur. Şube yöneticisi satış ' +
            'ekranından hemen kurabilir.';
      break;
    case 'KURULUYOR':
      color = 'blue';
      label = `${version ?? ''} kuruluyor`;
      hint = 'Kasa Servisi yeniden başlıyor. Yeni sürüm açılmazsa önceki sürüme döner.';
      break;
    case 'HATA':
      color = 'red';
      label = version ? `${version} kurulamadı` : 'Güncelleme hatası';
      hint = error ?? 'Ayrıntı yok.';
      break;
  }

  return (
    <Tooltip label={[hint, reported].filter(Boolean).join(' · ')} multiline w={320} withArrow>
      <Badge color={color} variant="light" miw="max-content" style={{ textTransform: 'none', cursor: 'help' }}>
        {label.trim()}
      </Badge>
    </Tooltip>
  );
}
