import { useEffect, useState } from 'react';
import { Alert, Badge, Button, Center, Group, Loader, Paper, SimpleGrid, Stack, Table, Text, Title, UnstyledButton } from '@mantine/core';
import { IconArrowLeft, IconCoffee, IconLogin, IconLogout, IconPlayerPlay } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { formatDate, formatTime } from '@shared/format';
import { agent, type StaffMember, type TimeClockAction, type TimeClockStatus } from '../agent';
import { NumPad } from '../components/NumPad';
import classes from '../components/pos.module.css';

const PIN_LENGTH = 6;
const PIN_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '←'];
/** İşlemden sonra bu süre dokunulmazsa ekran personel listesine döner (PIN bellekten silinir). */
const AUTO_CLOSE_MS = 20_000;

const STATE_LABEL: Record<TimeClockStatus['state'], { label: string; color: string }> = {
  DISARIDA: { label: 'Mesaide değil', color: 'gray' },
  MESAIDE: { label: 'Mesaide', color: 'green' },
  MOLADA: { label: 'Molada', color: 'orange' },
};

/** Duruma göre yapılabilecek işlemler (sunucu da ayrıca kontrol eder). */
const ACTIONS: Record<TimeClockStatus['state'], { action: TimeClockAction; label: string; color: string; icon: typeof IconLogin }[]> = {
  DISARIDA: [{ action: 'START', label: 'Mesaiye başla', color: 'green', icon: IconLogin }],
  MESAIDE: [
    { action: 'BREAK_START', label: 'Molaya çık', color: 'orange', icon: IconCoffee },
    { action: 'END', label: 'Mesaiyi bitir', color: 'red', icon: IconLogout },
  ],
  MOLADA: [
    { action: 'BREAK_END', label: 'Moladan dön', color: 'green', icon: IconPlayerPlay },
    { action: 'END', label: 'Mesaiyi bitir', color: 'red', icon: IconLogout },
  ],
};

function hours(minutes: number): string {
  return `${Math.floor(minutes / 60)} sa ${minutes % 60} dk`;
}

/**
 * Kilit ekranından açılan "Mesai" bölümü: personel adına dokunur, kendi PIN'ini girer, mesaiye başlar /
 * molaya çıkar / moladan döner / mesaiyi bitirir. İnternet gerekmez; satış oturumu açılmaz.
 */
export function TimeClockScreen({ onClose }: { onClose: () => void }) {
  const staff = useQuery({ queryKey: ['staff'], queryFn: agent.staff, refetchInterval: 60_000 });
  const [selected, setSelected] = useState<StaffMember | null>(null);

  if (staff.isPending) {
    return (
      <Center h="100%">
        <Loader size="lg" />
      </Center>
    );
  }

  return (
    <Center h="100%">
      <Stack w="100%" maw={selected ? 560 : 900} gap="lg">
        {selected ? (
          <MemberClock member={selected} onBack={() => setSelected(null)} />
        ) : (
          <>
            <Group justify="space-between">
              <Button variant="subtle" size="lg" leftSection={<IconArrowLeft />} onClick={onClose}>
                Satış ekranına dön
              </Button>
            </Group>
            <Title order={2} ta="center">
              Mesai: adınıza dokunun
            </Title>
            <Text ta="center" c="dimmed">
              Mesaiye başlamak, molaya çıkmak veya mesaiyi bitirmek için kendi PIN'inizi girin.
            </Text>
            <SimpleGrid cols={{ base: 2, sm: 3, md: 4 }}>
              {staff.data?.map((m) => (
                <UnstyledButton key={m.id} className={classes.staff} onClick={() => setSelected(m)}>
                  {m.fullName}
                  <Text size="xs" c="dimmed" fw={400}>
                    {m.role === 'BRANCH_MANAGER' ? 'Şube yöneticisi' : 'Barista'}
                  </Text>
                </UnstyledButton>
              ))}
            </SimpleGrid>
          </>
        )}
      </Stack>
    </Center>
  );
}

const DAY_NAMES = ['Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi', 'Pazar'];

/** Bu haftanın puantajı (kasadaki kayıtlardan; internetsiz de görünür). */
function WeekTable({ status }: { status: TimeClockStatus }) {
  return (
    <Stack gap={4}>
      <Text fw={600}>Bu hafta</Text>
      <Table striped verticalSpacing={6} fz="md">
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Gün</Table.Th>
            <Table.Th ta="right">Çalışma</Table.Th>
            <Table.Th ta="right">Mola</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {status.week.map((d, i) => (
            <Table.Tr key={d.date} fw={d.date === status.businessDate ? 700 : undefined}>
              <Table.Td>
                {DAY_NAMES[i]} <Text span c="dimmed" size="sm">{formatDate(d.date)}</Text>
              </Table.Td>
              <Table.Td ta="right">{d.workedMinutes > 0 ? hours(d.workedMinutes) : '—'}</Table.Td>
              <Table.Td ta="right">{d.breakMinutes > 0 ? hours(d.breakMinutes) : '—'}</Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
        <Table.Tfoot>
          <Table.Tr fw={700}>
            <Table.Td>Toplam</Table.Td>
            <Table.Td ta="right">{hours(status.weekWorkedMinutes)}</Table.Td>
            <Table.Td ta="right">{hours(status.weekBreakMinutes)}</Table.Td>
          </Table.Tr>
        </Table.Tfoot>
      </Table>
    </Stack>
  );
}

function MemberClock({ member, onBack }: { member: StaffMember; onBack: () => void }) {
  const [pin, setPin] = useState('');
  const [verifiedPin, setVerifiedPin] = useState<string | null>(null);
  const [status, setStatus] = useState<TimeClockStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // PIN tamamlanınca durum sorulur (PIN burada doğrulanır)
  useEffect(() => {
    if (pin.length !== PIN_LENGTH || verifiedPin) return;
    setBusy(true);
    agent
      .timeClockStatus(member.id, pin)
      .then((s) => {
        setStatus(s);
        setVerifiedPin(pin);
      })
      .catch((e: Error) => {
        setError(e.message);
        setPin('');
      })
      .finally(() => setBusy(false));
  }, [pin, verifiedPin, member.id]);

  // İşlemden sonra ekran kendiliğinden kapanır
  useEffect(() => {
    if (!status) return;
    const id = window.setTimeout(onBack, AUTO_CLOSE_MS);
    return () => window.clearTimeout(id);
  }, [status, onBack]);

  // Fiziksel klavyeyle de PIN girilebilir
  useEffect(() => {
    if (verifiedPin) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) setPin((p) => (p.length < PIN_LENGTH ? p + e.key : p));
      if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack, verifiedPin]);

  const punch = (action: TimeClockAction) => {
    if (!verifiedPin || busy) return;
    setBusy(true);
    setError(null);
    agent
      .timeClockPunch(member.id, verifiedPin, action)
      .then(setStatus)
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };

  if (!status) {
    const onKey = (key: string) => {
      setError(null);
      if (key === 'C') setPin('');
      else if (key === '←') setPin((p) => p.slice(0, -1));
      else setPin((p) => (p.length < PIN_LENGTH ? p + key : p));
    };
    return (
      <Paper withBorder radius="lg" p="xl" shadow="sm" maw={420} mx="auto" w="100%">
        <Stack gap="lg">
          <Stack gap={2} align="center">
            <Text size="lg" fw={700}>
              {member.fullName}
            </Text>
            <Text c="dimmed">Mesai için PIN'inizi girin</Text>
          </Stack>
          <div className={classes.pinDots}>
            {Array.from({ length: PIN_LENGTH }, (_, i) => (
              <span key={i} className={classes.pinDot} data-filled={i < pin.length || undefined} />
            ))}
          </div>
          <Text c="red" ta="center" size="sm" mih={20}>
            {busy ? '' : error}
          </Text>
          <NumPad keys={PIN_KEYS} onKey={onKey} />
          <Button variant="subtle" size="lg" onClick={onBack}>
            Geri
          </Button>
        </Stack>
      </Paper>
    );
  }

  const state = STATE_LABEL[status.state];
  const since = status.state === 'MOLADA' ? status.breakStartAt : status.clockInAt;
  return (
    <Paper withBorder radius="lg" p="xl" shadow="sm">
      <Stack gap="lg">
        <Group justify="space-between" align="flex-start">
          <Stack gap={4}>
            <Title order={2}>{status.fullName}</Title>
            <Group gap="sm">
              <Badge size="xl" color={state.color} variant="filled">
                {state.label}
              </Badge>
              {since && <Text c="dimmed">{formatTime(since)}'dan beri</Text>}
            </Group>
          </Stack>
          <Stack gap={0} align="flex-end">
            <Text c="dimmed" size="sm">
              Bugün çalışılan
            </Text>
            <Text fw={700} size="xl">
              {hours(status.todayWorkedMinutes)}
            </Text>
            {status.todayBreakMinutes > 0 && (
              <Text c="dimmed" size="sm">
                Mola: {hours(status.todayBreakMinutes)}
              </Text>
            )}
          </Stack>
        </Group>

        {status.message && (
          <Alert color="green" variant="light" styles={{ message: { fontSize: 18 } }}>
            {status.message}
          </Alert>
        )}
        {error && (
          <Alert color="red" variant="light" styles={{ message: { fontSize: 18 } }}>
            {error}
          </Alert>
        )}

        <SimpleGrid cols={ACTIONS[status.state].length}>
          {ACTIONS[status.state].map(({ action, label, color, icon: Icon }) => (
            <Button key={action} h={96} size="xl" color={color} leftSection={<Icon size={28} />} loading={busy}
              onClick={() => punch(action)}>
              {label}
            </Button>
          ))}
        </SimpleGrid>
        <WeekTable status={status} />
        <Button variant="default" size="lg" onClick={onBack}>
          Tamam
        </Button>
      </Stack>
    </Paper>
  );
}
