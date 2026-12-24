import { useEffect, useState } from 'react';
import { Alert, Button, Chip, Divider, Group, Modal, SegmentedControl, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import { IconGift } from '@tabler/icons-react';
import { formatKurus } from '@shared/format';
import type { DiscountRequest } from '../agent';
import { emptyCalc, parseKurus, press, type Key } from '../calculator';
import { lineTotal, summarize, usePos, type CartLine } from '../store';
import { ManagerApproval } from './ManagerApproval';
import { NumPad } from './NumPad';
import classes from './pos.module.css';

const PERCENTS = [5, 10, 15, 20, 25, 50];
const AMOUNT_KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '00', '0', ',', 'C', '←'];
export const DISCOUNT_REASONS = ['Personel', 'Müşteri memnuniyeti', 'Kampanya', 'Hatalı ürün', 'Diğer'];

type Mode = 'NONE' | 'PERCENT' | 'AMOUNT';

/**
 * İndirim ve ikram: sepete yüzde ya da tutar indirimi, seçilen satırlara ikram. Sebep zorunlu;
 * barista uyguluyorsa şube yöneticisi PIN'iyle onaylar.
 */
export function DiscountModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const { cart, adjustment, session, applyAdjustment } = usePos();
  const [mode, setMode] = useState<Mode>('NONE');
  const [percent, setPercent] = useState(10);
  const [entry, setEntry] = useState(emptyCalc);
  const [gifts, setGifts] = useState<string[]>([]);
  const [reason, setReason] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);

  // Açılınca mevcut ayarı göster
  useEffect(() => {
    if (!opened) return;
    const d = adjustment?.discount;
    setMode(d?.percent ? 'PERCENT' : d?.amountKurus ? 'AMOUNT' : 'NONE');
    setPercent(d?.percent ?? 10);
    setEntry(d?.amountKurus ? { ...emptyCalc, current: (d.amountKurus / 100).toFixed(2).replace('.', ',').replace(/,00$/, '') } : emptyCalc);
    setGifts(cart.filter((l) => l.complimentary).map((l) => l.key));
    setReason(adjustment?.reason ?? null);
    setApproving(false);
  }, [opened]);

  const discount: DiscountRequest | null =
    mode === 'PERCENT' ? { percent } : mode === 'AMOUNT' && parseKurus(entry.current) > 0 ? { amountKurus: parseKurus(entry.current) } : null;
  const preview = summarize(cart.map((l) => ({ ...l, complimentary: gifts.includes(l.key) })), discount);
  const nothing = !discount && gifts.length === 0;
  const isManager = session?.role === 'BRANCH_MANAGER';
  const problem = preview.problem ?? (!nothing && !reason ? 'Sebep seçin.' : null);

  const apply = (approval: { id: string; managerName: string } | null) => {
    applyAdjustment(nothing ? null : { discount, reason: reason!, approval }, gifts);
    onClose();
  };

  return (
    <Modal opened={opened} onClose={onClose} size="xl" centered title={<Text fw={700} size="xl">İndirim / ikram</Text>}>
      {approving ? (
        <ManagerApproval purpose="DISCOUNT" onApproved={apply} onBack={() => setApproving(false)} />
      ) : (
        <Stack gap="md">
          <SimpleGrid cols={2} spacing="lg">
            <Stack gap="sm">
              <Text fw={600}>Sepet indirimi</Text>
              <SegmentedControl size="lg" fullWidth value={mode} onChange={(v) => setMode(v as Mode)}
                data={[
                  { value: 'NONE', label: 'Yok' },
                  { value: 'PERCENT', label: 'Yüzde' },
                  { value: 'AMOUNT', label: 'Tutar' },
                ]} />
              {mode === 'PERCENT' && (
                <SimpleGrid cols={3} spacing="xs">
                  {PERCENTS.map((p) => (
                    <Button key={p} size="xl" h={64} variant={p === percent ? 'filled' : 'default'} onClick={() => setPercent(p)}>
                      %{p}
                    </Button>
                  ))}
                </SimpleGrid>
              )}
              {mode === 'AMOUNT' && (
                <>
                  <div className={classes.display}>
                    <Text size="sm" c="dimmed">
                      İndirim tutarı
                    </Text>
                    <Text fz={28} fw={700}>
                      {entry.current ? formatKurus(parseKurus(entry.current)) : '—'}
                    </Text>
                  </div>
                  <NumPad keys={AMOUNT_KEYS} onKey={(k) => setEntry((s) => press(s, k as Key))} />
                </>
              )}
            </Stack>

            <Stack gap="sm">
              <Text fw={600}>İkram edilecek ürünler</Text>
              <Stack gap={6}>
                {cart.map((l) => (
                  <GiftRow key={l.key} line={l} selected={gifts.includes(l.key)}
                    onToggle={() => setGifts(gifts.includes(l.key) ? gifts.filter((k) => k !== l.key) : [...gifts, l.key])} />
                ))}
              </Stack>
              <Divider my={4} />
              <Text fw={600}>Sebep</Text>
              <Chip.Group value={reason ?? ''} onChange={(v) => setReason(v as string)}>
                <Group gap="xs">
                  {DISCOUNT_REASONS.map((r) => (
                    <Chip key={r} value={r} size="lg" radius="md">
                      {r}
                    </Chip>
                  ))}
                </Group>
              </Chip.Group>
            </Stack>
          </SimpleGrid>

          <Divider />
          <Group justify="space-between">
            <Stack gap={0}>
              <Text c="dimmed">İndirim + ikram: {formatKurus(preview.discount)}</Text>
              <Text fz={28} fw={800}>
                Yeni toplam {formatKurus(preview.total)}
              </Text>
            </Stack>
            {!isManager && !nothing && (
              <Text size="sm" c="dimmed" maw={260} ta="right">
                Uygulamak için şube yöneticisinin onayı gerekir.
              </Text>
            )}
          </Group>
          {problem && !nothing && (
            <Alert color="yellow" variant="light">
              {problem}
            </Alert>
          )}
          <Group justify="space-between">
            <Button variant="subtle" color="red" size="lg" disabled={!adjustment}
              onClick={() => {
                applyAdjustment(null, []);
                onClose();
              }}>
              İndirimi kaldır
            </Button>
            <Group gap="sm">
              <Button variant="default" size="lg" onClick={onClose}>
                Vazgeç
              </Button>
              <Button size="lg" disabled={!nothing && !!problem}
                onClick={() => (nothing || isManager ? apply(null) : setApproving(true))}>
                {nothing || isManager ? 'Uygula' : 'Onaya gönder'}
              </Button>
            </Group>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}

function GiftRow({ line, selected, onToggle }: { line: CartLine; selected: boolean; onToggle: () => void }) {
  return (
    <UnstyledButton onClick={onToggle} p="sm"
      style={{
        borderRadius: 10,
        border: `2px solid ${selected ? 'var(--mantine-color-kahve-6)' : 'var(--mantine-color-gray-3)'}`,
        background: selected ? 'var(--mantine-color-kahve-0)' : undefined,
      }}>
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
          <IconGift size={20} color={selected ? 'var(--mantine-color-kahve-7)' : 'var(--mantine-color-gray-5)'} />
          <Text fw={600} truncate>
            {line.quantity} × {line.product.name}
            {line.options.length > 0 && (
              <Text span c="dimmed" fw={400} size="sm">
                {' '}
                ({line.options.map((o) => o.name).join(', ')})
              </Text>
            )}
          </Text>
        </Group>
        <Text fw={600} td={selected ? 'line-through' : undefined}>
          {formatKurus(lineTotal(line))}
        </Text>
      </Group>
    </UnstyledButton>
  );
}
