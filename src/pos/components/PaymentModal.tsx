import { useEffect, useState } from 'react';
import { Alert, Button, Group, Modal, SegmentedControl, SimpleGrid, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconAlertCircle, IconCheck, IconCreditCard, IconGift } from '@tabler/icons-react';
import { formatKurus } from '@shared/format';
import { ApiRequestError } from '@shared/http';
import { agent, APPROVAL_ERRORS, type SaleRequest, type SaleResult } from '../agent';
import { emptyCalc, parseKurus, press, type Key } from '../calculator';
import type { Adjustment, CartLine } from '../store';
import { THANKS_MS } from '../customer/protocol';
import { useCustomerDisplay } from '../customer/view';
import { AfterSaleHardware } from './Hardware';
import { NumPad } from './NumPad';
import classes from './pos.module.css';

type Method = 'CASH' | 'CARD' | 'MIXED';

const AMOUNT_KEYS = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '00', '0', ',', 'C', '←'];
const BILLS = [5000, 10000, 20000, 50000, 100000];

/**
 * Ödeme: nakit (para üstüyle), kart (banka POS'undan çekilir) veya ikisi birlikte.
 * Satış kimliği pencere açılınca bir kez üretilir: "Tamamla"ya iki kez basılsa da tek satış oluşur.
 */
export function PaymentModal({ opened, lines, totalKurus, adjustment, campaign, onClose, onCompleted, onApprovalLost }: {
  opened: boolean;
  /** Kupon, kampanyaların kaldırılması ve ekranın hesapladığı an (kasa aynı hesabı yapar) */
  campaign?: { couponCode: string | null; campaignsOff: boolean; pricedAt: string };
  lines: CartLine[];
  /** İndirim ve ikram düşülmüş tutar */
  totalKurus: number;
  adjustment: Adjustment | null;
  onClose: () => void;
  onCompleted: (result: SaleResult) => void;
  /** Yönetici onayı kullanılmış ya da süresi dolmuşsa */
  onApprovalLost: () => void;
}) {
  const [saleId, setSaleId] = useState(() => crypto.randomUUID());
  const [method, setMethod] = useState<Method>('CASH');
  const [entry, setEntry] = useState(emptyCalc);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<SaleResult | null>(null);

  useEffect(() => {
    if (opened) {
      setSaleId(crypto.randomUUID());
      setMethod('CASH');
      setEntry(emptyCalc);
      setError(null);
      setResult(null);
    }
  }, [opened]);

  const entered = parseKurus(entry.current);
  const tendered = method === 'CASH' ? (entry.current ? entered : totalKurus) : 0;
  const cardPart = method === 'MIXED' ? entered : 0;
  const cashPart = method === 'MIXED' ? totalKurus - cardPart : 0;

  const free = totalKurus === 0;
  const problem = free
    ? null
    : method === 'CASH' && tendered < totalKurus
      ? 'Alınan para tutardan az.'
      : method === 'MIXED' && (cardPart <= 0 || cardPart >= totalKurus)
        ? 'Karttan çekilecek tutarı girin (toplamdan az olmalı).'
        : null;

  // Müşteri ekranı: ödeme penceresinin hesapladığı değerler aynen yansıtılır
  const setCustomerPayment = useCustomerDisplay((s) => s.setPayment);
  const showCustomerThanks = useCustomerDisplay((s) => s.showThanks);
  const typed = entry.current !== '';
  useEffect(() => {
    if (!opened || result) {
      setCustomerPayment(null);
      return;
    }
    setCustomerPayment({
      method,
      totalKurus,
      free,
      tenderedKurus: method === 'CASH' && typed ? tendered : null,
      changeKurus: method === 'CASH' && typed && tendered >= totalKurus ? tendered - totalKurus : null,
      cardKurus: method === 'MIXED' && cardPart > 0 ? cardPart : null,
      cashKurus: method === 'MIXED' && cardPart > 0 ? Math.max(0, cashPart) : null,
    });
  }, [opened, result, method, totalKurus, free, typed, tendered, cardPart, cashPart, setCustomerPayment]);
  useEffect(() => () => setCustomerPayment(null), [setCustomerPayment]);

  const submit = async () => {
    const payments: SaleRequest['payments'] = free
      ? []
      : method === 'CASH'
        ? [{ method: 'CASH', amountKurus: totalKurus, tenderedKurus: tendered }]
        : method === 'CARD'
          ? [{ method: 'CARD', amountKurus: totalKurus }]
          : [{ method: 'CARD', amountKurus: cardPart }, { method: 'CASH', amountKurus: cashPart, tenderedKurus: cashPart }];
    setSubmitting(true);
    setError(null);
    try {
      const sale = await agent.sell({
        id: saleId,
        items: lines.map((l) => ({
          productId: l.product.id,
          quantity: l.quantity,
          optionItemIds: l.options.map((o) => o.id),
          complimentary: l.complimentary,
        })),
        payments,
        discount: adjustment?.discount ?? null,
        discountReason: adjustment?.reason ?? null,
        approvalId: adjustment?.approval?.id ?? null,
        couponCode: campaign?.couponCode ?? null,
        campaignsOff: campaign?.campaignsOff ?? false,
        pricedAt: campaign?.pricedAt,
      });
      setResult(sale);
      showCustomerThanks(
        { totalKurus: sale.totalKurus, discountKurus: sale.discountKurus, changeKurus: sale.changeKurus },
        THANKS_MS,
      );
      onCompleted(sale);
    } catch (e) {
      if (e instanceof ApiRequestError && APPROVAL_ERRORS.has(e.code)) {
        onApprovalLost();
        setError(`${e.message} İndirim düğmesinden yeniden onay alın.`);
      } else {
        setError(e instanceof Error ? e.message : 'Satış kaydedilemedi.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  // Satış tamamlandıktan sonra: para üstü büyük puntoyla
  if (result) {
    return (
      <Modal opened={opened} onClose={onClose} size="md" centered withCloseButton={false}>
        <Stack align="center" gap="md" py="md">
          <ThemeIcon size={72} radius="xl" color="green">
            <IconCheck size={44} />
          </ThemeIcon>
          <Text fw={700} size="xl">
            Satış tamamlandı
          </Text>
          <Text c="dimmed">Fiş no: {result.receiptNo}</Text>
          {result.discountKurus > 0 && (
            <Text c="dimmed">
              {adjustment ? 'İndirim / ikram' : 'Kampanya indirimi'}: {formatKurus(result.discountKurus)} · tahsil edilen {formatKurus(result.totalKurus)}
            </Text>
          )}
          {result.changeKurus > 0 && (
            <Stack gap={0} align="center">
              <Text size="lg">Para üstü</Text>
              <Text fz={48} fw={800} c="kahve.8">
                {formatKurus(result.changeKurus)}
              </Text>
            </Stack>
          )}
          <AfterSaleHardware result={result} />
          <Button size="xl" fullWidth onClick={onClose} data-autofocus>
            Yeni satış
          </Button>
        </Stack>
      </Modal>
    );
  }

  return (
    <Modal opened={opened} onClose={onClose} size="lg" centered title={<Text fw={700} size="xl">Ödeme</Text>}>
      <Stack gap="md">
        <Group justify="space-between">
          <Text size="lg">Tutar</Text>
          <Text fz={36} fw={800}>
            {formatKurus(totalKurus)}
          </Text>
        </Group>

        {adjustment && (
          <Text c="dimmed" mt={-12} ta="right">
            {adjustment.reason}
            {adjustment.approval ? ` · onay: ${adjustment.approval.managerName}` : ''}
          </Text>
        )}

        {free ? (
          <Alert variant="light" icon={<IconGift size={20} />} title="Tamamı ikram">
            Bu satışta ödeme alınmaz. Kayıt için "Satışı tamamla"ya basın.
          </Alert>
        ) : (
          <SegmentedControl size="lg" fullWidth value={method}
            onChange={(v) => {
              setMethod(v as Method);
              setEntry(emptyCalc);
            }}
            data={[
              { value: 'CASH', label: 'Nakit' },
              { value: 'CARD', label: 'Kart' },
              { value: 'MIXED', label: 'Kart + Nakit' },
            ]}
          />
        )}

        {!free && method === 'CARD' && (
          <Alert variant="light" icon={<IconCreditCard size={20} />} title="Kartla ödeme">
            {formatKurus(totalKurus)} tutarını banka POS cihazından çekin. Onay geldikten sonra "Satışı tamamla"ya basın.
          </Alert>
        )}

        {!free && method !== 'CARD' && (
          <SimpleGrid cols={2} spacing="md">
            <Stack gap="xs">
              <div className={classes.display}>
                <Text size="sm" c="dimmed">
                  {method === 'CASH' ? 'Müşteriden alınan' : 'Karttan çekilecek'}
                </Text>
                <Text fz={30} fw={700}>
                  {entry.current ? formatKurus(entered) : method === 'CASH' ? formatKurus(totalKurus) : '—'}
                </Text>
              </div>
              {method === 'CASH' ? (
                <Stack gap={4}>
                  <Group justify="space-between">
                    <Text size="lg">Para üstü</Text>
                    <Text fz={28} fw={800} c={tendered >= totalKurus ? 'kahve.8' : 'red'}>
                      {formatKurus(Math.max(0, tendered - totalKurus))}
                    </Text>
                  </Group>
                  <Button variant="light" size="md" fullWidth onClick={() => setEntry(emptyCalc)}>
                    Tam para
                  </Button>
                  <SimpleGrid cols={3} spacing={6}>
                    {BILLS.filter((b) => b >= totalKurus).slice(0, 3).map((b) => (
                      <Button key={b} variant="default" size="md"
                        onClick={() => setEntry({ ...emptyCalc, current: String(b / 100) })}>
                        {formatKurus(b).replace(',00', '')}
                      </Button>
                    ))}
                  </SimpleGrid>
                </Stack>
              ) : (
                <Group justify="space-between">
                  <Text size="lg">Nakit kalan</Text>
                  <Text fz={28} fw={800}>
                    {formatKurus(Math.max(0, cashPart))}
                  </Text>
                </Group>
              )}
            </Stack>
            <NumPad keys={AMOUNT_KEYS} onKey={(k) => setEntry((s) => press(s, k as Key))} />
          </SimpleGrid>
        )}

        {(error || problem) && (
          <Alert color={error ? 'red' : 'yellow'} variant="light" icon={<IconAlertCircle size={18} />}>
            {error ?? problem}
          </Alert>
        )}

        <Button size="xl" color="green" disabled={!!problem} loading={submitting} onClick={() => void submit()}>
          Satışı tamamla
        </Button>
      </Stack>
    </Modal>
  );
}
