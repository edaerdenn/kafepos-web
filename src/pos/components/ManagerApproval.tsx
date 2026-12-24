import { useEffect, useState } from 'react';
import { Button, Group, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { agent, type ApprovalPurpose, type StaffMember } from '../agent';
import { NumPad } from './NumPad';
import classes from './pos.module.css';

const PIN_LENGTH = 6;
const PIN_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '←'];
const PURPOSE_LABEL: Record<ApprovalPurpose, string> = {
  DISCOUNT: 'İndirim / ikram',
  CANCEL: 'İptal',
  CEKMECE: 'Satışsız çekmece açma',
};

/**
 * Yönetici onayı: kasadaki şube yöneticisi adını seçip kendi PIN'ini girer. Onay 5 dakika geçerlidir ve
 * tek işlemde kullanılır.
 */
export function ManagerApproval({ purpose, onApproved, onBack }: {
  purpose: ApprovalPurpose;
  onApproved: (approval: { id: string; managerName: string }) => void;
  onBack: () => void;
}) {
  const staff = useQuery({ queryKey: ['staff'], queryFn: agent.staff });
  const managers = (staff.data ?? []).filter((m) => m.role === 'BRANCH_MANAGER');
  const [manager, setManager] = useState<StaffMember | null>(null);
  const [pin, setPin] = useState('');
  const [error, setError] = useState<string | null>(null);

  // Tek yönetici varsa doğrudan PIN'e geç
  useEffect(() => {
    if (!manager && managers.length === 1) setManager(managers[0]);
  }, [staff.data, manager]);

  const back = () => {
    if (manager && managers.length > 1) {
      setManager(null);
      setPin('');
    } else {
      onBack();
    }
  };

  useEffect(() => {
    if (!manager || pin.length !== PIN_LENGTH) return;
    agent
      .approve(manager.id, pin, purpose)
      .then((a) => onApproved({ id: a.approvalId, managerName: a.managerName }))
      .catch((e: Error) => {
        setError(e.message);
        setPin('');
      });
    // onApproved her render'da yeni olabilir; istek sadece PIN tamamlanınca atılır
  }, [pin, manager, purpose]);

  const onKey = (key: string) => {
    setError(null);
    if (key === 'C') setPin('');
    else if (key === '←') setPin((p) => p.slice(0, -1));
    else setPin((p) => (p.length < PIN_LENGTH ? p + key : p));
  };

  return (
    <Stack gap="md">
      <Text fw={700} size="lg" ta="center">
        Yönetici onayı
      </Text>
      {!manager ? (
        <>
          <Text c="dimmed" ta="center">
            {PURPOSE_LABEL[purpose]} için şube yöneticisi adına dokunsun.
          </Text>
          {managers.length === 0 && !staff.isPending && (
            <Text c="red" ta="center">
              Bu kasada PIN'i tanımlı şube yöneticisi yok.
            </Text>
          )}
          <SimpleGrid cols={2}>
            {managers.map((m) => (
              <UnstyledButton key={m.id} className={classes.staff} onClick={() => setManager(m)}>
                {m.fullName}
              </UnstyledButton>
            ))}
          </SimpleGrid>
        </>
      ) : (
        <Stack gap="sm" maw={360} mx="auto" w="100%">
          <Text ta="center">
            <b>{manager.fullName}</b>, PIN'inizi girin
          </Text>
          <div className={classes.pinDots}>
            {Array.from({ length: PIN_LENGTH }, (_, i) => (
              <span key={i} className={classes.pinDot} data-filled={i < pin.length || undefined} />
            ))}
          </div>
          <Text c="red" ta="center" size="sm" mih={20}>
            {error}
          </Text>
          <NumPad keys={PIN_KEYS} onKey={onKey} />
        </Stack>
      )}
      <Group justify="center">
        <Button variant="subtle" size="lg" onClick={back}>
          Geri
        </Button>
      </Group>
    </Stack>
  );
}
