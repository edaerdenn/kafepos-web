import { useEffect, useState } from 'react';
import { Alert, Button, Center, Group, Loader, Paper, SimpleGrid, Stack, Text, Title, UnstyledButton } from '@mantine/core';
import { IconAlertCircle, IconClock } from '@tabler/icons-react';
import { TimeClockScreen } from './TimeClockScreen';
import { useQuery } from '@tanstack/react-query';
import { agent, type LicenseState, type StaffMember } from '../agent';
import { usePos } from '../store';
import { NumPad } from '../components/NumPad';
import classes from '../components/pos.module.css';

const PIN_LENGTH = 6;
const PIN_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '←'];

/** Kilit ekranı: personel adını seçer, 6 haneli PIN'ini girer. İnternet gerekmez. */
export function LockScreen({ license }: { license: LicenseState }) {
  const staff = useQuery({ queryKey: ['staff'], queryFn: agent.staff, refetchInterval: 60_000 });
  const [selected, setSelected] = useState<StaffMember | null>(null);
  const [timeClock, setTimeClock] = useState(false);

  // Mesai (puantaj) bölümü satıştan bağımsızdır: giriş yapmadan da satış yapılabilir
  if (timeClock) {
    return <TimeClockScreen onClose={() => setTimeClock(false)} />;
  }

  if (staff.isPending) {
    return (
      <Center h="100%">
        <Loader size="lg" />
      </Center>
    );
  }

  return (
    <Center h="100%">
      <Stack w="100%" maw={selected ? 420 : 900} gap="lg">
        {!license.allowed && (
          <Alert color="red" variant="filled" icon={<IconAlertCircle />} title="Satış yapılamıyor">
            {license.message}
          </Alert>
        )}
        {license.allowed && license.message && (
          <Alert color="orange" variant="light" icon={<IconAlertCircle />}>
            {license.message}
          </Alert>
        )}
        {selected ? (
          <PinPad member={selected} onBack={() => setSelected(null)} />
        ) : (
          <>
            <Group justify="flex-end">
              <Button size="xl" variant="light" color="kahve" leftSection={<IconClock size={26} />}
                onClick={() => setTimeClock(true)}>
                Mesai
              </Button>
            </Group>
            <Title order={2} ta="center">
              Satışa başlamak için adınıza dokunun
            </Title>
            {staff.data?.length === 0 && (
              <Text ta="center" c="dimmed">
                Bu şubede PIN'i tanımlı personel yok. Şube yöneticisi panelden personel ekleyebilir.
              </Text>
            )}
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

function PinPad({ member, onBack }: { member: StaffMember; onBack: () => void }) {
  const setSession = usePos((s) => s.setSession);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    if (pin.length !== PIN_LENGTH) return;
    setChecking(true);
    agent
      .login(member.id, pin)
      .then(setSession)
      .catch((e: Error) => {
        setError(e.message);
        setPin('');
      })
      .finally(() => setChecking(false));
  }, [pin, member.id, setSession]);

  // Fiziksel klavyeyle de PIN girilebilir
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (/^\d$/.test(e.key)) setPin((p) => (p.length < PIN_LENGTH ? p + e.key : p));
      if (e.key === 'Backspace') setPin((p) => p.slice(0, -1));
      if (e.key === 'Escape') onBack();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onBack]);

  const onKey = (key: string) => {
    setError(null);
    if (key === 'C') setPin('');
    else if (key === '←') setPin((p) => p.slice(0, -1));
    else setPin((p) => (p.length < PIN_LENGTH ? p + key : p));
  };

  return (
    <Paper withBorder radius="lg" p="xl" shadow="sm">
      <Stack gap="lg">
        <Stack gap={2} align="center">
          <Text size="lg" fw={700}>
            {member.fullName}
          </Text>
          <Text c="dimmed">PIN'inizi girin</Text>
        </Stack>
        <div className={classes.pinDots}>
          {Array.from({ length: PIN_LENGTH }, (_, i) => (
            <span key={i} className={classes.pinDot} data-filled={i < pin.length || undefined} />
          ))}
        </div>
        <Text c="red" ta="center" size="sm" mih={20}>
          {checking ? '' : error}
        </Text>
        <NumPad keys={PIN_KEYS} onKey={onKey} />
        <Button variant="subtle" size="lg" onClick={onBack}>
          Geri
        </Button>
      </Stack>
    </Paper>
  );
}
