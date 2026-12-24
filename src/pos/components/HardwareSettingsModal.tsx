import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Text,
  TextInput,
  UnstyledButton,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconDeviceDesktop, IconPrinter } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { openCustomerDisplay } from '../customer/open';
import { hardware, type AutoPrint, type FiscalMode, type HardwareSettings, type PrinterType } from '../hardware';
import { NumPad } from './NumPad';
import classes from './pos.module.css';

type Field = 'host' | 'port' | 'codePage';

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', '←'];

const FISCAL_HINT: Record<FiscalMode, string> = {
  MANUEL: 'Kasiyer tutarı yazarkasaya elle girer; isterse satıştan sonra ÖKC fiş numarasını yazar.',
  SIMULATOR: 'Deneme ve eğitim için: yazarkasa yokken SIM-000001 gibi numara üretir. Gerçek satışta kullanmayın.',
  GMP3: '',
};

/**
 * Kasa ayarları (sadece şube yöneticisi): fiş yazıcısı, kağıt, Türkçe karakter, otomatik fiş, çekmece ve
 * yazarkasa modu. IP, port ve kod sayfası ekrandaki tuş takımıyla girilir.
 */
export function HardwareSettingsModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const current = useQuery({ queryKey: ['hardware-settings'], queryFn: hardware.settings, enabled: opened });
  const [form, setForm] = useState<HardwareSettings | null>(null);
  const [field, setField] = useState<Field>('host');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'save' | 'test' | null>(null);
  const printers = useQuery({
    queryKey: ['printers'],
    queryFn: hardware.printers,
    enabled: opened && form?.printerType === 'WINDOWS',
  });

  useEffect(() => {
    if (opened) {
      setForm(current.data ?? null);
      setError(null);
      setField(current.data?.printerType === 'AG' ? 'host' : 'codePage');
    }
  }, [opened]);
  useEffect(() => {
    if (opened && !form && current.data) setForm(current.data);
  }, [current.data]);

  const set = (patch: Partial<HardwareSettings>) => setForm((f) => (f ? { ...f, ...patch } : f));

  const onKey = (key: string) => {
    if (!form) return;
    setError(null);
    if (field === 'host') {
      const text = form.host ?? '';
      if (key === '←') set({ host: text.slice(0, -1) });
      else if (!(key === '.' && (text === '' || text.endsWith('.'))) && text.length < 60) set({ host: text + key });
      return;
    }
    if (key === '.') return;
    const text = String(form[field]);
    const next = Number((key === '←' ? text.slice(0, -1) : text === '0' ? key : text + key) || '0');
    if (field === 'port') set({ port: Math.min(next, 65535) });
    else set({ codePage: Math.min(next, 255) });
  };

  const save = async (thenTest: boolean) => {
    if (!form) return;
    setBusy(thenTest ? 'test' : 'save');
    setError(null);
    try {
      const saved = await hardware.save(form);
      queryClient.setQueryData(['hardware-settings'], saved);
      void queryClient.invalidateQueries({ queryKey: ['agent-status'] });
      setForm(saved);
      if (thenTest) {
        await hardware.testPrint();
        notifications.show({ color: 'green', message: 'Deneme fişi yazdırıldı. Türkçe harfleri kontrol edin.' });
      } else {
        notifications.show({ color: 'green', message: 'Kasa ayarları kaydedildi.' });
        onClose();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ayarlar kaydedilemedi.');
    } finally {
      setBusy(null);
    }
  };

  const printer = form && form.printerType !== 'YOK';
  const showPad = !!form && (form.printerType === 'AG' || (printer && !form.transliterate));

  return (
    <Modal opened={opened} onClose={onClose} size={980} centered title={<Text fw={700} size="xl">Kasa ayarları</Text>}>
      {!form ? (
        <Center p="xl">
          <Loader />
        </Center>
      ) : (
        <Stack gap="md">
          <SimpleGrid cols={2} spacing="xl">
            <Stack gap="sm">
              <Text fw={700}>Fiş yazıcısı</Text>
              <SegmentedControl size="md" fullWidth value={form.printerType}
                onChange={(v) => {
                  set({ printerType: v as PrinterType });
                  setField(v === 'AG' ? 'host' : 'codePage');
                }}
                data={[
                  { value: 'YOK', label: 'Yok' },
                  { value: 'AG', label: 'Ağ (IP)' },
                  { value: 'WINDOWS', label: 'Windows yazıcısı' },
                ]} />
              {form.printerType === 'AG' && (
                <SimpleGrid cols={2} spacing="xs">
                  <FieldBox label="IP adresi" value={form.host ?? ''} active={field === 'host'}
                    onClick={() => setField('host')} />
                  <FieldBox label="Port" value={String(form.port)} active={field === 'port'}
                    onClick={() => setField('port')} />
                </SimpleGrid>
              )}
              {form.printerType === 'WINDOWS' && (
                <Select size="lg" placeholder={printers.isPending ? 'Yazıcılar yükleniyor…' : 'Yazıcı seçin'}
                  data={printers.data ?? []} value={form.windowsPrinter} searchable
                  nothingFoundMessage="Bu bilgisayarda kurulu yazıcı bulunamadı"
                  onChange={(v) => set({ windowsPrinter: v })} />
              )}
              {printer && (
                <>
                  <Text fw={600}>Kağıt genişliği</Text>
                  <SegmentedControl size="md" fullWidth value={String(form.paperWidth)}
                    onChange={(v) => set({ paperWidth: Number(v) })}
                    data={[
                      { value: '58', label: '58 mm' },
                      { value: '80', label: '80 mm' },
                    ]} />
                  <Switch size="lg" label="Türkçe harfleri sadeleştir (ç→c, ş→s)"
                    description="Yazıcıda Türkçe kod sayfası yoksa açın." checked={form.transliterate}
                    onChange={(e) => {
                      const on = e.currentTarget.checked;
                      set({ transliterate: on });
                      if (on && field === 'codePage') setField('host');
                    }} />
                  {!form.transliterate && (
                    <FieldBox label="Türkçe kod sayfası (ESC t) · Epson ve çoğu uyumlu yazıcıda 13"
                      value={String(form.codePage)} active={field === 'codePage'} onClick={() => setField('codePage')} />
                  )}
                </>
              )}
              {showPad && <NumPad keys={KEYS} onKey={onKey} />}
            </Stack>

            <Stack gap="sm">
              {printer && (
                <>
                  <Text fw={700}>Satıştan sonra fiş</Text>
                  <SegmentedControl size="md" fullWidth value={form.autoPrint}
                    onChange={(v) => set({ autoPrint: v as AutoPrint })}
                    data={[
                      { value: 'HER_ZAMAN', label: 'Her zaman' },
                      { value: 'SOR', label: 'Sor' },
                      { value: 'HICBIR_ZAMAN', label: 'Yazdırma' },
                    ]} />
                  <Text fw={700}>Para çekmecesi</Text>
                  <Switch size="lg" label="Nakit satışta çekmeceyi aç" checked={form.drawerKickOnCash}
                    onChange={(e) => set({ drawerKickOnCash: e.currentTarget.checked })} />
                  <SegmentedControl size="md" value={String(form.drawerPin)}
                    onChange={(v) => set({ drawerPin: Number(v) })}
                    data={[
                      { value: '2', label: 'Pin 2' },
                      { value: '5', label: 'Pin 5' },
                    ]} />
                  <Text size="xs" c="dimmed">
                    Çekmece kablosu yazıcının arkasındaki çekmece (DK, RJ11/RJ12) girişine takılır. Çekmece açılmazsa
                    pini değiştirip deneyin.
                  </Text>
                  <TextInput size="md" label="Fiş altı yazısı" maxLength={120} value={form.footer ?? ''}
                    onChange={(e) => set({ footer: e.currentTarget.value })} />
                </>
              )}
              <Text fw={700}>Yazarkasa (ÖKC)</Text>
              <SegmentedControl size="md" fullWidth value={form.fiscalMode}
                onChange={(v) => set({ fiscalMode: v as FiscalMode })}
                data={[
                  { value: 'MANUEL', label: 'Manuel' },
                  { value: 'SIMULATOR', label: 'Simülatör' },
                  { value: 'GMP3', label: 'GMP3', disabled: true },
                ]} />
              <Text size="xs" c="dimmed">
                {FISCAL_HINT[form.fiscalMode]} Bilgisayar bağlantılı yazarkasa (GMP3) henüz yok: yazarkasa üreticisiyle
                entegratör anlaşması gerekir. Bilgi fişi mali belge değildir.
              </Text>
              <CustomerDisplaySection />
            </Stack>
          </SimpleGrid>

          {error && (
            <Alert color="red" variant="light">
              {error}
            </Alert>
          )}
          <Group justify="space-between">
            <Button variant="light" size="lg" leftSection={<IconPrinter size={20} />} disabled={!printer}
              loading={busy === 'test'} onClick={() => void save(true)}>
              Kaydet ve deneme fişi yazdır
            </Button>
            <Group gap="sm">
              <Button variant="default" size="lg" onClick={onClose}>
                Vazgeç
              </Button>
              <Button size="lg" loading={busy === 'save'} onClick={() => void save(false)}>
                Kaydet
              </Button>
            </Group>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}

/** Tuş takımıyla doldurulan alan; dokununca seçilir. */
function FieldBox({ label, value, active, onClick }: { label: string; value: string; active: boolean; onClick: () => void }) {
  return (
    <UnstyledButton className={classes.display} onClick={onClick}
      style={{
        textAlign: 'left',
        borderColor: active ? 'var(--mantine-color-kahve-6)' : undefined,
        boxShadow: active ? '0 0 0 1px var(--mantine-color-kahve-6)' : undefined,
      }}>
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text fz={22} fw={700}>
        {value || '—'}
      </Text>
    </UnstyledButton>
  );
}

const OPEN_MESSAGES = {
  'ikinci-ekran': { color: 'green', text: 'Müşteri ekranı ikinci monitörde açıldı. Tam ekran için o pencerede F11.' },
  pencere: {
    color: 'yellow',
    text: 'Müşteri ekranı açıldı ama ikinci monitör bulunamadı. Pencereyi ikinci monitöre taşıyın (Win+Shift+→) ve F11.',
  },
  engellendi: { color: 'red', text: 'Tarayıcı açılır pencereyi engelledi. Adres çubuğundan bu siteye izin verin.' },
} as const;

/** Aynı bilgisayara takılı ikinci monitörde müşteriye dönük ekranı açar (satış penceresiyle aynı profilde). */
function CustomerDisplaySection() {
  const [busy, setBusy] = useState(false);
  const open = async () => {
    setBusy(true);
    try {
      const result = await openCustomerDisplay();
      notifications.show({ color: OPEN_MESSAGES[result].color, message: OPEN_MESSAGES[result].text, autoClose: 8000 });
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Text fw={700}>Müşteri ekranı</Text>
      <Button variant="light" size="md" leftSection={<IconDeviceDesktop size={20} />} loading={busy}
        onClick={() => void open()}>
        Müşteri ekranını aç
      </Button>
      <Text size="xs" c="dimmed">
        Kasaya takılı ikinci monitörde sepeti, toplamı ve para üstünü müşteriye gösterir. Tarayıcı ilk seferde
        "pencere yönetimi" izni sorabilir: izin verin. Kurulumda otomatik açmak için: docs/KASA_KURULUM.md.
      </Text>
    </>
  );
}
