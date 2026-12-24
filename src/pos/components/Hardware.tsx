import { useEffect, useRef, useState } from 'react';
import { ActionIcon, Alert, Badge, Button, Chip, Group, Modal, Stack, Text, Tooltip } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconAlertCircle, IconCashBanknote, IconPrinter, IconPrinterOff, IconSettings } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { agent, type AgentStatus, type RecentSale, type SaleResult } from '../agent';
import { hardware } from '../hardware';
import { usePos } from '../store';
import { HardwareSettingsModal } from './HardwareSettingsModal';
import { ManagerApproval } from './ManagerApproval';
import { NumPad } from './NumPad';
import classes from './pos.module.css';

const DRAWER_REASONS = ['Para bozdurma', 'Para üstü düzeltme', 'Bozuk para ekleme', 'Kasa sayımı', 'Diğer'];
const FISCAL_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '←'];

const errorText = (e: unknown) => (e instanceof Error ? e.message : 'İşlem yapılamadı.');

/** Kasa durumu (PosApp'in 5 saniyede bir yenilediği sorgu). */
function useHardwareStatus() {
  return useQuery({ queryKey: ['agent-status'], queryFn: agent.status }).data?.hardware;
}

/** Sepet başlığındaki düğmeler: satışsız çekmece açma ve (yöneticiye) kasa ayarları. */
export function HardwareActions() {
  const isManager = usePos((s) => s.session?.role === 'BRANCH_MANAGER');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  return (
    <>
      <Tooltip label="Çekmeceyi aç">
        <ActionIcon variant="subtle" size="lg" onClick={() => setDrawerOpen(true)} aria-label="Çekmeceyi aç">
          <IconCashBanknote />
        </ActionIcon>
      </Tooltip>
      {isManager && (
        <Tooltip label="Kasa ayarları">
          <ActionIcon variant="subtle" size="lg" onClick={() => setSettingsOpen(true)} aria-label="Kasa ayarları">
            <IconSettings />
          </ActionIcon>
        </Tooltip>
      )}
      <OpenCashDrawerModal opened={drawerOpen} onClose={() => setDrawerOpen(false)} />
      <HardwareSettingsModal opened={settingsOpen} onClose={() => setSettingsOpen(false)} />
    </>
  );
}

/** Satış olmadan çekmeceyi açma: sebep zorunlu, barista için yönetici onayı. Her açılış loglanır. */
function OpenCashDrawerModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const isManager = usePos((s) => s.session?.role === 'BRANCH_MANAGER');
  const noDrawer = useHardwareStatus()?.printerType === 'YOK';
  const [reason, setReason] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (opened) {
      setReason(null);
      setApproving(false);
      setError(null);
    }
  }, [opened]);

  const open = async (approvalId: string | null) => {
    if (!reason) return;
    setApproving(false);
    setBusy(true);
    setError(null);
    try {
      await hardware.openDrawer(reason, approvalId);
      notifications.show({ color: 'green', message: 'Çekmece açıldı.' });
      onClose();
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} centered size="lg" title={<Text fw={700} size="xl">Çekmeceyi aç</Text>}>
      {approving ? (
        <ManagerApproval purpose="CEKMECE" onApproved={(a) => void open(a.id)} onBack={() => setApproving(false)} />
      ) : noDrawer ? (
        <Stack>
          <Alert color="yellow" variant="light" icon={<IconAlertCircle size={18} />} title="Bağlı çekmece yok">
            Para çekmecesi fiş yazıcısına kabloyla bağlanır ve yazıcı üzerinden açılır. Bu kasada yazıcı tanımlı değil;
            şube yöneticisi Kasa ayarlarından yazıcıyı seçmeli.
          </Alert>
          <Button size="lg" onClick={onClose}>
            Tamam
          </Button>
        </Stack>
      ) : (
        <Stack>
          <Text c="dimmed">Satış yapmadan çekmeceyi açmak kayda geçer ve merkezdeki işlem loguna gider.</Text>
          <Text fw={600}>Sebep</Text>
          <Chip.Group value={reason ?? ''} onChange={(v) => setReason(v as string)}>
            <Group gap="xs">
              {DRAWER_REASONS.map((r) => (
                <Chip key={r} value={r} size="lg" radius="md">
                  {r}
                </Chip>
              ))}
            </Group>
          </Chip.Group>
          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          <Group justify="flex-end">
            <Button variant="default" size="lg" onClick={onClose}>
              Vazgeç
            </Button>
            <Button size="lg" disabled={!reason} loading={busy}
              onClick={() => (isManager ? void open(null) : setApproving(true))}>
              {isManager ? 'Çekmeceyi aç' : 'Onaya gönder'}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}

/** Satışın bilgi fişini yazdırır (daha önce basıldıysa "KOPYA" yazar). Yazıcı yoksa görünmez. */
export function PrintSaleButton({ saleId, big }: { saleId: string; big?: boolean }) {
  const status = useHardwareStatus();
  const [busy, setBusy] = useState(false);
  if (!status || status.printerType === 'YOK') return null;

  const print = async () => {
    setBusy(true);
    try {
      await hardware.printSale(saleId);
      notifications.show({ color: 'green', message: 'Fiş yazdırıldı.' });
    } catch (e) {
      notifications.show({ color: 'red', title: 'Fiş yazdırılamadı', message: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size={big ? 'lg' : 'xs'} fullWidth={big} variant="light" loading={busy}
      leftSection={<IconPrinter size={big ? 20 : 14} />} onClick={() => void print()}>
      Fiş yazdır
    </Button>
  );
}

/** Son satışlar listesinde yazarkasa bilgisi. */
export function SaleFiscalInfo({ sale }: { sale: RecentSale }) {
  if (sale.fiscalReceiptNo) {
    return (
      <Text size="xs" c="dimmed">
        ÖKC fiş no: {sale.fiscalReceiptNo}
      </Text>
    );
  }
  if (sale.fiscalStatus === 'HATA') {
    return (
      <Badge size="xs" color="red" variant="light">
        Yazarkasa hatası · mali fiş elle kesilmeli
      </Badge>
    );
  }
  return null;
}

/** Kasa kapanış özetini yazdırır. Yazıcı yoksa görünmez. */
export function PrintSummaryButton({ drawerId }: { drawerId: string }) {
  const status = useHardwareStatus();
  const [busy, setBusy] = useState(false);
  if (!status || status.printerType === 'YOK') return null;

  const print = async () => {
    setBusy(true);
    try {
      await hardware.printDrawerSummary(drawerId);
      notifications.show({ color: 'green', message: 'Kasa özeti yazdırıldı.' });
    } catch (e) {
      notifications.show({ color: 'red', title: 'Özet yazdırılamadı', message: errorText(e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size="lg" variant="light" fullWidth mt="lg" loading={busy} leftSection={<IconPrinter size={20} />}
      onClick={() => void print()}>
      Özeti yazdır
    </Button>
  );
}

/** Satış tamamlandı ekranı: fiş/çekmece durumu, yazarkasa uyarısı ve isteğe bağlı ÖKC fiş no. */
export function AfterSaleHardware({ result }: { result: SaleResult }) {
  const status = useHardwareStatus();
  const activity = [result.printing && 'Fiş yazdırılıyor', result.drawerKick && 'Çekmece açılıyor'].filter(Boolean);
  return (
    <Stack gap="xs" w="100%" align="center">
      {activity.length > 0 && (
        <Group gap={6}>
          <IconPrinter size={16} color="var(--mantine-color-dimmed)" />
          <Text size="sm" c="dimmed">
            {activity.join(' · ')}
          </Text>
        </Group>
      )}
      {!result.printing && status?.autoPrint === 'SOR' && <PrintSaleButton saleId={result.id} big />}
      {result.fiscalError && (
        <Alert color="red" variant="light" w="100%" icon={<IconAlertCircle size={18} />}>
          {result.fiscalError}
        </Alert>
      )}
      {result.fiscalReceiptNo ? (
        <Text c="dimmed">ÖKC fiş no: {result.fiscalReceiptNo}</Text>
      ) : (
        <ManualFiscalEntry saleId={result.id} />
      )}
    </Stack>
  );
}

/** Kasiyer yazarkasadan kestiği fişin numarasını isterse yazar; numara satışa kaydedilip merkeze gider. */
function ManualFiscalEntry({ saleId }: { saleId: string }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (saved) {
    return (
      <Text size="sm" c="green.8">
        ÖKC fiş no kaydedildi: {saved}
      </Text>
    );
  }
  if (!open) {
    return (
      <Stack gap={4} align="center">
        <Text size="sm" c="dimmed">
          Tutarı yazarkasaya girip mali fişi kesmeyi unutmayın.
        </Text>
        <Button variant="subtle" size="md" onClick={() => setOpen(true)}>
          ÖKC fiş no yaz (isteğe bağlı)
        </Button>
      </Stack>
    );
  }

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      await hardware.setFiscalReceiptNo(saleId, value);
      setSaved(value);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const onKey = (key: string) => {
    setError(null);
    if (key === 'C') setValue('');
    else if (key === '←') setValue((v) => v.slice(0, -1));
    else setValue((v) => (v.length < 20 ? v + key : v));
  };

  return (
    <Stack gap="xs" w="100%">
      <div className={classes.display}>
        <Text size="sm" c="dimmed">
          ÖKC fiş no
        </Text>
        <Text fz={26} fw={700}>
          {value || '—'}
        </Text>
      </div>
      <NumPad keys={FISCAL_KEYS} onKey={onKey} />
      {error && (
        <Text c="red" size="sm">
          {error}
        </Text>
      )}
      <Group grow>
        <Button variant="default" size="lg" onClick={() => setOpen(false)}>
          Vazgeç
        </Button>
        <Button size="lg" disabled={!value} loading={busy} onClick={() => void save()}>
          Kaydet
        </Button>
      </Group>
    </Stack>
  );
}

/**
 * Üst çubukta yazıcı hatası. Satış sonrası otomatik yazdırma başarısız olursa ekranda bildirim de çıkar;
 * satış zaten kaydedilmiştir.
 */
export function PrinterBadge({ status }: { status?: AgentStatus }) {
  const hw = status?.hardware;
  const seen = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (!hw) return;
    // Ekran açıldığında önceki hata için bildirim gösterilmez
    if (seen.current !== undefined && hw.lastErrorAt && hw.lastErrorAt !== seen.current && hw.lastErrorAfterSale) {
      notifications.show({
        color: 'red',
        title: 'Fiş yazdırılamadı',
        message: `${hw.lastError ?? ''} Satış kaydedildi; fişi Son satışlar'dan tekrar yazdırabilirsiniz.`,
        autoClose: 10_000,
      });
    }
    seen.current = hw.lastErrorAt;
  }, [hw?.lastErrorAt]);

  const failing = !!hw && hw.printerType !== 'YOK' && !!hw.lastErrorAt
    && (!hw.lastPrintAt || new Date(hw.lastErrorAt).getTime() > new Date(hw.lastPrintAt).getTime());
  if (!failing) return null;
  return (
    <Tooltip label={hw.lastError} multiline w={320}>
      <Badge size="lg" color="red" variant="filled" leftSection={<IconPrinterOff size={16} />}>
        Yazıcı hatası
      </Badge>
    </Tooltip>
  );
}
