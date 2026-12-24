import { useState } from 'react';
import { Alert, Badge, Button, List, Modal, Stack, Text, UnstyledButton } from '@mantine/core';
import { IconAlertCircle, IconDownload, IconRefresh } from '@tabler/icons-react';
import { agent, type AgentStatus } from '../agent';
import { usePos } from '../store';

/**
 * Üst çubukta Kasa Servisi güncellemesi: hazırsa rozet; dokununca açıklama ve şube yöneticisi için
 * "Güncellemeyi şimdi kur" (sadece kasa çekmecesi kapalıyken). Kurulmazsa güncelleme kasa kapalı ve
 * kimse giriş yapmamışken kendiliğinden kurulur.
 */
export function UpdateBadge({ status }: { status?: AgentStatus }) {
  const [open, setOpen] = useState(false);
  if (!status || (status.updateStatus !== 'HAZIR' && status.updateStatus !== 'KURULUYOR')) return null;

  if (status.updateStatus === 'KURULUYOR') {
    return (
      <Badge size="lg" color="blue" variant="filled" leftSection={<IconRefresh size={16} />}>
        Güncelleniyor…
      </Badge>
    );
  }
  return (
    <>
      <UnstyledButton onClick={() => setOpen(true)} aria-label="Güncelleme ayrıntıları">
        <Badge size="lg" color="teal" variant="filled" leftSection={<IconDownload size={16} />} style={{ cursor: 'pointer' }}>
          Güncelleme hazır
        </Badge>
      </UnstyledButton>
      <UpdateModal opened={open} onClose={() => setOpen(false)} status={status} />
    </>
  );
}

function UpdateModal({ opened, onClose, status }: { opened: boolean; onClose: () => void; status: AgentStatus }) {
  const session = usePos((s) => s.session);
  const lock = usePos((s) => s.lock);
  const [error, setError] = useState<string | null>(null);
  const [installing, setInstalling] = useState(false);
  const isManager = session?.role === 'BRANCH_MANAGER';
  const canInstall = isManager && !status.drawerOpen && status.updateInstallable;

  const install = async () => {
    setInstalling(true);
    setError(null);
    try {
      await agent.applyUpdate();
      // Kasa Servisi birkaç saniye içinde kapanıp yeni sürümle açılır; oturum da kapanır
      lock();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Güncelleme başlatılamadı.');
    } finally {
      setInstalling(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} title={`Kasa Servisi ${status.updateVersion ?? ''} hazır`} size="lg">
      <Stack>
        <Text>
          Yeni sürüm indirildi ({status.agentVersion} → {status.updateVersion}). Kasa kapalıyken ve kimse giriş
          yapmamışken (gün sonundan sonra) kendiliğinden kurulur; kurulum yaklaşık bir dakika sürer.
        </Text>
        {!status.updateInstallable && (
          <Alert color="gray" icon={<IconAlertCircle size={18} />}>
            Bu kasa geliştirme ortamında çalışıyor: güncelleme sadece bildirilir, kurulmaz.
          </Alert>
        )}
        {error && (
          <Alert color="red" icon={<IconAlertCircle size={18} />}>
            {error}
          </Alert>
        )}
        <Text size="sm" c="dimmed">
          Şimdi kurmak için:
        </Text>
        <List size="sm">
          <List.Item>Şube yöneticisi PIN ile giriş yapmış olmalı{isManager ? ' ✓' : ''}</List.Item>
          <List.Item>Kasa çekmecesi kapalı olmalı (gün sonu){status.drawerOpen ? '' : ' ✓'}</List.Item>
        </List>
        <Button size="lg" leftSection={<IconDownload size={20} />} disabled={!canInstall} loading={installing}
          onClick={() => void install()}>
          Güncellemeyi şimdi kur
        </Button>
      </Stack>
    </Modal>
  );
}
