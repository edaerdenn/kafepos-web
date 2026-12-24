import { useEffect, useState } from 'react';
import { Alert, Button, Center, Group, Loader, Modal, Paper, SimpleGrid, Stack, Text, Textarea, ThemeIcon, Title } from '@mantine/core';
import { IconAlertCircle, IconCash, IconCheck, IconLock } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatKurus, formatTime } from '@shared/format';
import { agent, type DrawerClosed } from '../agent';
import { emptyCalc, parseKurus, press, type Key } from '../calculator';
import { usePos } from '../store';
import { NumPad } from '../components/NumPad';
import { PrintSummaryButton } from '../components/Hardware';
import classes from '../components/pos.module.css';

const AMOUNT_KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '00', '0', ',', 'C', '←'];

/**
 * Kasa çekmecesi kapalıyken: açılış nakdi sayılıp girilir. Çekmece az önce kapatıldıysa önce kapanış özeti
 * gösterilir.
 */
export function OpenDrawerScreen() {
  const lastClosed = usePos((s) => s.lastClosed);
  const setLastClosed = usePos((s) => s.setLastClosed);
  const lock = usePos((s) => s.lock);

  if (lastClosed) {
    return (
      <Center h="100%">
        <Paper withBorder radius="lg" p="xl" shadow="sm" w={480}>
          <ClosedSummary closed={lastClosed} />
          <PrintSummaryButton drawerId={lastClosed.id} />
          <Group grow mt="lg">
            <Button size="lg" variant="default" leftSection={<IconLock size={18} />}
              onClick={() => {
                void agent.logout().catch(() => undefined);
                lock();
              }}>
              Kilitle
            </Button>
            <Button size="lg" onClick={() => setLastClosed(null)}>
              Yeni kasa aç
            </Button>
          </Group>
        </Paper>
      </Center>
    );
  }
  return <OpenDrawerForm />;
}

function OpenDrawerForm() {
  const queryClient = useQueryClient();
  const [entry, setEntry] = useState(emptyCalc);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);

  const open = async () => {
    setOpening(true);
    setError(null);
    try {
      await agent.openDrawer(parseKurus(entry.current));
      await queryClient.invalidateQueries({ queryKey: ['agent-status'] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kasa açılamadı.');
    } finally {
      setOpening(false);
    }
  };

  return (
    <Center h="100%">
      <Paper withBorder radius="lg" p="xl" shadow="sm" w={720}>
        <SimpleGrid cols={2} spacing="xl">
          <Stack gap="md" justify="center">
            <ThemeIcon size={56} radius="xl" variant="light">
              <IconCash size={32} />
            </ThemeIcon>
            <Title order={2}>Kasayı aç</Title>
            <Text c="dimmed">
              Çekmecedeki açılış nakdini (bozuk para dahil) sayıp girin. Gün sonunda beklenen nakit bu tutara göre
              hesaplanır.
            </Text>
            <div className={classes.display}>
              <Text size="sm" c="dimmed">
                Açılış nakdi
              </Text>
              <Text fz={34} fw={800}>
                {formatKurus(parseKurus(entry.current))}
              </Text>
            </div>
            {error && (
              <Alert color="red" variant="light" icon={<IconAlertCircle size={18} />}>
                {error}
              </Alert>
            )}
            <Button size="xl" h={64} color="green" loading={opening} onClick={() => void open()}>
              Kasayı aç
            </Button>
          </Stack>
          <NumPad keys={AMOUNT_KEYS} onKey={(k) => setEntry((s) => press(s, k as Key))} />
        </SimpleGrid>
      </Paper>
    </Center>
  );
}

/** Kasa kapanışı: beklenen nakit gösterilir, sayılan nakit girilir, fark kaydedilir. */
export function CloseDrawerModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const queryClient = useQueryClient();
  const setLastClosed = usePos((s) => s.setLastClosed);
  const drawer = useQuery({ queryKey: ['drawer'], queryFn: agent.drawer, enabled: opened });
  const [entry, setEntry] = useState(emptyCalc);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);

  useEffect(() => {
    if (opened) {
      setEntry(emptyCalc);
      setNote('');
      setError(null);
      void drawer.refetch();
    }
  }, [opened]);

  const d = drawer.data;
  const counted = parseKurus(entry.current);
  const difference = d ? counted - d.expectedKurus : 0;

  const close = async () => {
    setClosing(true);
    setError(null);
    try {
      // Özet kasa açma ekranında gösterilir: çekmece kapanınca satış ekranı (ve bu pencere) kalkar
      setLastClosed(await agent.closeDrawer(counted, note.trim()));
      onClose();
      void queryClient.invalidateQueries({ queryKey: ['agent-status'] });
      void queryClient.invalidateQueries({ queryKey: ['recent'] });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kasa kapatılamadı.');
    } finally {
      setClosing(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} size="xl" centered title={<Text fw={700} size="xl">Kasa kapat</Text>}>
      {drawer.isPending ? (
        <Center p="xl">
          <Loader />
        </Center>
      ) : !d ? (
        <Text c="dimmed">Açık kasa yok.</Text>
      ) : (
        <SimpleGrid cols={2} spacing="lg">
          <Stack gap="xs">
            <Text c="dimmed" size="sm">
              Açılış {formatTime(d.openedAt)} · {d.openedBy} · {d.saleCount} satış
            </Text>
            <Summary label="Açılış nakdi" value={formatKurus(d.openingFloatKurus)} />
            <Summary label="Nakit satış" value={formatKurus(d.cashSalesKurus)} />
            <Summary label="Kart satış" value={formatKurus(d.cardSalesKurus)} muted />
            <Summary label="Çekmecede olması gereken" value={formatKurus(d.expectedKurus)} strong />
            <div className={classes.display}>
              <Text size="sm" c="dimmed">
                Sayılan nakit
              </Text>
              <Text fz={30} fw={800}>
                {entry.current ? formatKurus(counted) : '—'}
              </Text>
            </div>
            {entry.current && (
              <Summary label="Fark" value={formatKurus(difference)} color={diffColor(difference)} strong />
            )}
            <Textarea placeholder="Not (fark varsa sebebi)" value={note} onChange={(e) => setNote(e.currentTarget.value)} />
            {error && (
              <Alert color="red" variant="light">
                {error}
              </Alert>
            )}
          </Stack>
          <Stack gap="sm">
            <NumPad keys={AMOUNT_KEYS} onKey={(k) => setEntry((s) => press(s, k as Key))} />
            <Button size="xl" h={60} color="red" disabled={!entry.current} loading={closing} onClick={() => void close()}>
              Kasayı kapat
            </Button>
          </Stack>
        </SimpleGrid>
      )}
    </Modal>
  );
}

function ClosedSummary({ closed }: { closed: DrawerClosed }) {
  return (
    <Stack align="center" gap="sm">
      <ThemeIcon size={64} radius="xl" color="green">
        <IconCheck size={40} />
      </ThemeIcon>
      <Text fw={700} size="xl">
        Kasa kapatıldı
      </Text>
      <Summary label="Beklenen" value={formatKurus(closed.expectedKurus)} />
      <Summary label="Sayılan" value={formatKurus(closed.countedKurus)} />
      <Summary label="Fark" value={formatKurus(closed.differenceKurus)} color={diffColor(closed.differenceKurus)} strong />
      <Text size="sm" c="dimmed" ta="center">
        Kayıt merkeze gönderilecek. Yazarkasadan Z raporunu almayı unutmayın.
      </Text>
    </Stack>
  );
}

function diffColor(kurus: number) {
  return kurus === 0 ? 'green' : kurus < 0 ? 'red' : 'orange';
}

function Summary({ label, value, strong, muted, color }: { label: string; value: string; strong?: boolean; muted?: boolean; color?: string }) {
  return (
    <Group justify="space-between" w="100%">
      <Text c={muted ? 'dimmed' : undefined} fw={strong ? 700 : undefined}>
        {label}
      </Text>
      <Text fz={strong ? 22 : 18} fw={strong ? 800 : 600} c={color ?? (muted ? 'dimmed' : undefined)}>
        {value}
      </Text>
    </Group>
  );
}
