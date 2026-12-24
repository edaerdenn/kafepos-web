import { useEffect, useState } from 'react';
import { Badge, Box, Button, Center, Group, Loader, Paper, Stack, Text, ThemeIcon, Title, Tooltip } from '@mantine/core';
import { IconAlertTriangle, IconCloudOff, IconCloudUpload, IconCoffee, IconLock, IconWifi } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { formatDateTime, formatTime } from '@shared/format';
import { agent, type AgentStatus } from './agent';
import { usePos } from './store';
import { PairingScreen } from './screens/PairingScreen';
import { LockScreen } from './screens/LockScreen';
import { SalesScreen } from './screens/SalesScreen';
import { OpenDrawerScreen } from './screens/DrawerScreens';
import { PrinterBadge } from './components/Hardware';
import { UpdateBadge } from './components/UpdateBadge';
import { SyncProblemsBadge } from './components/SyncProblemsBadge';
import { useCustomerDisplayPublisher } from './customer/publisher';

/** Bu süre ekrana dokunulmazsa satış ekranı kilitlenir ve PIN istenir. */
const IDLE_LOCK_MS = 3 * 60 * 1000;

export function PosApp() {
  const status = useQuery({ queryKey: ['agent-status'], queryFn: agent.status, refetchInterval: 5000 });
  const session = usePos((s) => s.session);
  const lock = usePos((s) => s.lock);
  useIdleLock(!!session, () => {
    void agent.logout().catch(() => undefined);
    lock();
  });

  const s = status.data;
  // İkinci monitördeki müşteri ekranına sepet/ödeme durumunu yayınlar (açık değilse zararsız)
  useCustomerDisplayPublisher(s);
  // Lisans kapandıysa veya kasa kaldırıldıysa açık oturum da kapanır
  useEffect(() => {
    if (s && session && (!s.license.allowed || !s.paired)) lock();
  }, [s, session, lock]);

  let body;
  if (status.isPending) {
    body = (
      <Center h="100%">
        <Loader size="lg" />
      </Center>
    );
  } else if (status.isError || !s) {
    body = <AgentDown />;
  } else if (!s.paired || s.revoked) {
    body = <PairingScreen revoked={s.revoked} />;
  } else if (!s.catalogReady) {
    body = <WaitingForData status={s} />;
  } else if (!session) {
    body = <LockScreen license={s.license} />;
  } else if (!s.drawerOpen) {
    body = <OpenDrawerScreen />;
  } else {
    body = <SalesScreen />;
  }

  return (
    <Stack h="100vh" gap={0} bg="gray.1">
      <TopBar status={s} agentDown={status.isError} />
      <Box style={{ flex: 1, minHeight: 0 }}>{body}</Box>
    </Stack>
  );
}

function TopBar({ status, agentDown }: { status?: AgentStatus; agentDown: boolean }) {
  const now = useClock();
  const session = usePos((s) => s.session);
  const lock = usePos((s) => s.lock);
  const place = status?.paired
    ? [status.branchName, status.terminalName].filter(Boolean).join(' · ')
    : 'Eşlenmemiş kasa';

  return (
    <Group h={64} px="lg" justify="space-between" bg="kahve.8" c="white" wrap="nowrap" style={{ flexShrink: 0 }}>
      <Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
        <IconCoffee size={28} />
        <Text fw={700} size="lg">
          Kafe POS
        </Text>
        <Text size="md" c="kahve.1" truncate>
          {place}
        </Text>
      </Group>

      <Group gap="md" wrap="nowrap">
        <PrinterBadge status={status} />
        <UpdateBadge status={status} />
        <SyncProblemsBadge status={status} />
        {status && status.pendingSync > 0 && (
          <Tooltip label="İnternet gelince otomatik gönderilecek">
            <Badge size="lg" color="yellow" variant="filled" leftSection={<IconCloudUpload size={16} />}>
              {status.pendingSync} kayıt bekliyor
            </Badge>
          </Tooltip>
        )}
        {agentDown ? (
          <Badge size="lg" color="red" variant="filled" leftSection={<IconAlertTriangle size={16} />}>
            Kasa Servisi kapalı
          </Badge>
        ) : status?.serverReachable ? (
          <Badge size="lg" color="green" variant="filled" leftSection={<IconWifi size={16} />}>
            Çevrimiçi
          </Badge>
        ) : (
          <Tooltip label={`Son bağlantı: ${formatDateTime(status?.lastServerContactAt)}. Satış devam eder.`}>
            <Badge size="lg" color="orange" variant="filled" leftSection={<IconCloudOff size={16} />}>
              Çevrimdışı
            </Badge>
          </Tooltip>
        )}
        {session && (
          <Button variant="white" color="kahve" leftSection={<IconLock size={18} />}
            onClick={() => {
              void agent.logout().catch(() => undefined);
              lock();
            }}>
            {session.fullName.split(' ')[0]} · Kilitle
          </Button>
        )}
        <Text fw={600} size="xl" style={{ fontVariantNumeric: 'tabular-nums' }}>
          {formatTime(now)}
        </Text>
      </Group>
    </Group>
  );
}

function WaitingForData({ status }: { status: AgentStatus }) {
  return (
    <Center h="100%">
      <Paper withBorder radius="lg" p="xl" maw={520}>
        <Stack gap="sm" align="center">
          <Loader />
          <Title order={3}>Menü indiriliyor</Title>
          <Text c="dimmed" ta="center">
            Kasa eşlendi ({status.branchName}). Menü ve personel listesi merkezden indiriliyor; bunun için bir kez
            internet bağlantısı gerekli.
          </Text>
          <Button variant="light" onClick={() => void agent.syncNow()}>
            Şimdi dene
          </Button>
        </Stack>
      </Paper>
    </Center>
  );
}

function AgentDown() {
  return (
    <Center h="100%">
      <Paper withBorder radius="lg" p="xl" maw={560} shadow="sm">
        <Stack gap="sm">
          <Group gap="sm">
            <ThemeIcon size={44} radius="xl" color="red" variant="light">
              <IconAlertTriangle size={24} />
            </ThemeIcon>
            <Title order={2}>Kasa Servisi çalışmıyor</Title>
          </Group>
          <Text c="dimmed">
            Satış ekranı bu bilgisayardaki Kasa Servisi'ne bağlanamıyor. Servis birkaç saniye içinde açılırsa ekran
            kendiliğinden düzelir. Düzelmezse bilgisayarı yeniden başlatın.
          </Text>
        </Stack>
      </Paper>
    </Center>
  );
}

function useClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

/** Dokunma/klavye olmadan geçen süre dolunca ekranı kilitler. */
function useIdleLock(active: boolean, onIdle: () => void) {
  useEffect(() => {
    if (!active) return;
    let timer = window.setTimeout(onIdle, IDLE_LOCK_MS);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(onIdle, IDLE_LOCK_MS);
    };
    const events = ['pointerdown', 'keydown'] as const;
    events.forEach((e) => window.addEventListener(e, reset));
    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
    // onIdle her render'da yeni; zamanlayıcı sadece oturum açılıp kapanınca kurulur
  }, [active]);
}
