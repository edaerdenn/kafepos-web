import { useEffect, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  List,
  Modal,
  Progress,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import { IconAlertTriangle, IconChevronLeft, IconChevronRight, IconLock } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { addDays, formatDate, formatDateTime, formatMoney, formatTime } from '@shared/format';
import { api } from '../../session';
import type { DayEndReport } from '../../types';
import { ErrorAlert, ExportButton, LoadingBlock, json, useSave } from '../../components/common';
import { useBranchId, useBranchName } from './BranchPages';
import { CAMPAIGN_TYPE_LABEL } from '../company/CampaignsPage';

export function DayEndPage() {
  const branchId = useBranchId()!;
  const branchName = useBranchName(branchId);
  const [params, setParams] = useSearchParams();
  const [closing, setClosing] = useState(false);

  // Varsayılan gün: şubenin şu anki iş günü (gece yarısını geçen saatler önceki güne sayılır)
  const current = useQuery({
    queryKey: ['business-date', branchId],
    queryFn: () => api<{ businessDate: string }>(`/api/branches/${branchId}/business-date`),
  });
  const date = params.get('tarih') ?? current.data?.businessDate ?? null;
  const setDate = (d: string) => setParams({ tarih: d });

  const report = useQuery({
    queryKey: ['day-end', branchId, date],
    queryFn: () => api<DayEndReport>(`/api/branches/${branchId}/day-end?date=${date}`),
    enabled: !!date,
    refetchInterval: 30_000,
  });
  const r = report.data;
  const isToday = date === current.data?.businessDate;

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end" wrap="wrap">
        <Stack gap={2}>
          <Title order={2}>Gün sonu{branchName ? `: ${branchName}` : ''}</Title>
          <Text c="dimmed" size="sm">
            Kasalardan merkeze ulaşan satışlara göre. Gün kapatılınca rapor o anki haliyle saklanır.
          </Text>
        </Stack>
        <Group gap="xs">
          <ActionIcon variant="default" size="lg" onClick={() => date && setDate(addDays(date, -1))} aria-label="Önceki gün">
            <IconChevronLeft size={18} />
          </ActionIcon>
          <TextInput type="date" value={date ?? ''} onChange={(e) => e.currentTarget.value && setDate(e.currentTarget.value)}
            max={current.data?.businessDate} w={160} />
          <ActionIcon variant="default" size="lg" disabled={isToday}
            onClick={() => date && setDate(addDays(date, 1))} aria-label="Sonraki gün">
            <IconChevronRight size={18} />
          </ActionIcon>
          <ExportButton label="PDF" disabled={!r} path={`/api/branches/${branchId}/day-end/pdf?date=${date}`}
            filename={`gun-sonu-${date}.pdf`} />
          {r && !r.close && (
            <Button leftSection={<IconLock size={16} />} onClick={() => setClosing(true)}>
              Günü kapat
            </Button>
          )}
        </Group>
      </Group>

      <ErrorAlert error={report.error} />
      {report.isPending || !r ? (
        <LoadingBlock />
      ) : (
        <>
          <Group gap="xs">
            <Text fw={600}>{formatDate(r.businessDate)}</Text>
            {r.close ? (
              <Badge color="gray" leftSection={<IconLock size={12} />}>
                Kapatıldı · {formatDateTime(r.close.closedAt)} · {r.close.closedBy}
              </Badge>
            ) : (
              <Badge color="green" variant="light">
                Gün açık · {formatTime(r.generatedAt)} itibarıyla
              </Badge>
            )}
          </Group>

          {(r.warnings.length > 0 || r.late) && (
            <Alert color="orange" variant="light" icon={<IconAlertTriangle size={18} />} title="Dikkat">
              <List size="sm" spacing={2}>
                {r.warnings.map((w) => (
                  <List.Item key={w}>{w}</List.Item>
                ))}
                {r.late && (
                  <List.Item>
                    Gün kapatıldıktan sonra {r.late.lateSales} satış ({formatMoney(r.late.lateSalesAmount)}) ve{' '}
                    {r.late.lateCancellations} iptal merkeze ulaştı; bu rapora dahil değil.
                  </List.Item>
                )}
              </List>
            </Alert>
          )}

          <SimpleGrid cols={{ base: 2, md: 4 }}>
            <Stat label="Net ciro" value={formatMoney(r.totals.net)} strong />
            <Stat label="Satış" value={`${r.totals.saleCount} fiş`} hint={`Ortalama ${formatMoney(r.totals.averageTicket)}`} />
            <Stat label="Nakit" value={formatMoney(r.payments.cash)} />
            <Stat label="Kart" value={formatMoney(r.payments.card)} />
            <Stat label="Elle indirim / ikram" value={formatMoney(r.totals.manualDiscount ?? r.totals.discount)}
              hint={`Kampanya ${formatMoney(r.totals.campaignDiscount ?? 0)} · Brüt ${formatMoney(r.totals.gross)}`} />
            <Stat label="KDV" value={formatMoney(r.totals.vat)} />
            <Stat label="İptal" value={`${r.totals.cancelledCount} satış`} hint={formatMoney(r.totals.cancelledAmount)} />
            <Stat label="Kasa farkı" value={formatMoney(r.cashSessions.reduce((s, c) => s + (c.difference ?? 0), 0))} />
          </SimpleGrid>

          <Section title="Kasa çekmeceleri">
            <Table verticalSpacing="sm">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Kasa</Table.Th>
                  <Table.Th>Açılış</Table.Th>
                  <Table.Th ta="right">Açılış nakdi</Table.Th>
                  <Table.Th ta="right">Nakit satış</Table.Th>
                  <Table.Th ta="right">Beklenen</Table.Th>
                  <Table.Th ta="right">Sayılan</Table.Th>
                  <Table.Th ta="right">Fark</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {r.cashSessions.length === 0 && <Empty colSpan={7} text="Bu gün için kasa açılmamış." />}
                {r.cashSessions.map((s, i) => (
                  <Table.Tr key={i}>
                    <Table.Td fw={500}>{s.terminal}</Table.Td>
                    <Table.Td>
                      <Text size="sm">
                        {formatTime(s.openedAt)} · {s.openedBy}
                      </Text>
                      <Text size="xs" c={s.closedAt ? 'dimmed' : 'orange'}>
                        {s.closedAt ? `Kapanış ${formatTime(s.closedAt)} · ${s.closedBy}` : 'Henüz kapatılmadı'}
                      </Text>
                    </Table.Td>
                    <Table.Td ta="right">{formatMoney(s.openingFloat)}</Table.Td>
                    <Table.Td ta="right">{formatMoney(s.cashSales)}</Table.Td>
                    <Table.Td ta="right" fw={600}>
                      {formatMoney(s.expected)}
                    </Table.Td>
                    <Table.Td ta="right">{formatMoney(s.counted)}</Table.Td>
                    <Table.Td ta="right" fw={700} c={s.difference ? (s.difference < 0 ? 'red' : 'orange') : undefined}>
                      {s.difference === null ? '—' : formatMoney(s.difference)}
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Section>

          <SimpleGrid cols={{ base: 1, lg: 2 }}>
            <Section title="Ürün satışları">
              <Table verticalSpacing={6} striped>
                <Table.Tbody>
                  {r.products.length === 0 && <Empty colSpan={3} text="Satış yok." />}
                  {r.products.map((p, i) => (
                    <Table.Tr key={i}>
                      <Table.Td>
                        <Text size="sm">{p.product}</Text>
                        <Text size="xs" c="dimmed">
                          {p.category}
                        </Text>
                      </Table.Td>
                      <Table.Td ta="right">{p.quantity} adet</Table.Td>
                      <Table.Td ta="right" fw={500}>
                        {formatMoney(p.amount)}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Section>
            <Stack>
              <Section title="Personel">
                <Table verticalSpacing={6}>
                  <Table.Tbody>
                    {r.staff.map((s) => (
                      <Table.Tr key={s.name}>
                        <Table.Td>{s.name}</Table.Td>
                        <Table.Td ta="right">{s.saleCount} satış</Table.Td>
                        <Table.Td ta="right" fw={500}>
                          {formatMoney(s.net)}
                        </Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Section>
              <Section title="Saatlik satış">
                <Stack gap={6} p="md">
                  {r.hourly.length === 0 && <Text c="dimmed" size="sm">Satış yok.</Text>}
                  {r.hourly.map((h) => {
                    const max = Math.max(...r.hourly.map((x) => x.net), 1);
                    return (
                      <Group key={h.hour} gap="sm" wrap="nowrap">
                        <Text size="xs" w={42} c="dimmed" style={{ fontVariantNumeric: 'tabular-nums' }}>
                          {String(h.hour).padStart(2, '0')}:00
                        </Text>
                        <Progress value={(h.net / max) * 100} style={{ flex: 1 }} size="lg" />
                        <Text size="xs" w={90} ta="right">
                          {formatMoney(h.net)}
                        </Text>
                      </Group>
                    );
                  })}
                </Stack>
              </Section>
              {r.options.length > 0 && (
                <Section title="Seçenekler">
                  <Table verticalSpacing={6}>
                    <Table.Tbody>
                      {r.options.map((o, i) => (
                        <Table.Tr key={i}>
                          <Table.Td c="dimmed">{o.group}</Table.Td>
                          <Table.Td>{o.option}</Table.Td>
                          <Table.Td ta="right">{o.quantity}</Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </Section>
              )}
            </Stack>
          </SimpleGrid>

          {r.campaigns && r.campaigns.length > 0 && (
            <Section title="Kampanyalar">
              <Table verticalSpacing="xs">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Kampanya</Table.Th>
                    <Table.Th>Tür</Table.Th>
                    <Table.Th ta="right">Kullanım</Table.Th>
                    <Table.Th ta="right">İndirim</Table.Th>
                    <Table.Th ta="right">Kural dışı</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {r.campaigns.map((c) => (
                    <Table.Tr key={c.name + c.type}>
                      <Table.Td>{c.name}</Table.Td>
                      <Table.Td>{CAMPAIGN_TYPE_LABEL[c.type] ?? c.type}</Table.Td>
                      <Table.Td ta="right">{c.useCount}</Table.Td>
                      <Table.Td ta="right">{formatMoney(c.discount)}</Table.Td>
                      <Table.Td ta="right" c={c.flaggedCount > 0 ? 'red' : undefined}>
                        {c.flaggedCount > 0 ? c.flaggedCount : '—'}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Section>
          )}

          {r.discounts.length > 0 && (
            <Section title="Elle indirim ve ikramlar">
              <Table verticalSpacing="xs">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Fiş</Table.Th>
                    <Table.Th>Satan / onaylayan</Table.Th>
                    <Table.Th>Sebep</Table.Th>
                    <Table.Th ta="right">İndirim</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {r.discounts.map((d) => (
                    <Table.Tr key={d.receiptNo}>
                      <Table.Td>
                        {d.receiptNo}
                        <Text size="xs" c="dimmed">
                          {formatTime(d.occurredAt)}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        {d.soldBy}
                        <Text size="xs" c="dimmed">
                          Onay: {d.approvedBy ?? '—'}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        {d.reason}
                        {d.complimentaryLines > 0 && (
                          <Badge ml="xs" size="xs" variant="light">
                            {d.complimentaryLines} ikram
                          </Badge>
                        )}
                      </Table.Td>
                      <Table.Td ta="right">{formatMoney(d.discount)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Section>
          )}

          {r.cancellations.length > 0 && (
            <Section title="İptal ve iadeler">
              <Table verticalSpacing="xs">
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Fiş</Table.Th>
                    <Table.Th>İptal eden / onaylayan</Table.Th>
                    <Table.Th>Sebep</Table.Th>
                    <Table.Th ta="right">Tutar</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {r.cancellations.map((c) => (
                    <Table.Tr key={c.receiptNo}>
                      <Table.Td>
                        {c.receiptNo}
                        <Text size="xs" c="dimmed">
                          Satış {formatTime(c.occurredAt)} · iptal {formatTime(c.cancelledAt)}
                        </Text>
                      </Table.Td>
                      <Table.Td>
                        {c.cancelledBy ?? '—'}
                        <Text size="xs" c="dimmed">
                          Onay: {c.approvedBy ?? '—'}
                        </Text>
                      </Table.Td>
                      <Table.Td>{c.reason}</Table.Td>
                      <Table.Td ta="right" c="red">
                        {formatMoney(c.amount)}
                      </Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Section>
          )}

          {r.close?.note && (
            <Alert variant="light" color="gray" title="Kapanış notu">
              {r.close.note}
            </Alert>
          )}
          <Text size="xs" c="dimmed">
            Bu rapor bilgi amaçlıdır; yasal Z raporu yazarkasadan alınır.
          </Text>
        </>
      )}

      {r && (
        <CloseDayModal opened={closing} onClose={() => setClosing(false)} branchId={branchId} report={r} />
      )}
    </Stack>
  );
}

function CloseDayModal({ opened, onClose, branchId, report }: {
  opened: boolean;
  onClose: () => void;
  branchId: string;
  report: DayEndReport;
}) {
  const [note, setNote] = useState('');
  useEffect(() => {
    if (opened) setNote('');
  }, [opened]);
  const close = useSave(
    () => api(`/api/branches/${branchId}/day-close`, json('POST', { businessDate: report.businessDate, note })),
    { success: 'Gün kapatıldı.', invalidate: [['day-end', branchId]], onDone: onClose },
  );
  const openDrawers = report.cashSessions.filter((s) => !s.closedAt).length;
  const staleTerminals = report.terminals.filter((t) => t.stale);

  return (
    <Modal opened={opened} onClose={onClose} title={`Günü kapat: ${formatDate(report.businessDate)}`}>
      <Stack>
        <Text size="sm">
          Net ciro <b>{formatMoney(report.totals.net)}</b>, {report.totals.saleCount} satış. Gün kapatıldıktan sonra bu
          güne ait satışlar kasada iptal edilemez; rapor bu haliyle saklanır.
        </Text>
        {openDrawers > 0 && (
          <Alert color="red" variant="light">
            {openDrawers} kasanın çekmecesi henüz kapatılmadı. Önce kasada "Kasa kapat" ile sayılan nakdi girin.
          </Alert>
        )}
        {staleTerminals.length > 0 && (
          <Alert color="orange" variant="light">
            {staleTerminals.map((t) => t.name).join(', ')} bir süredir merkeze bağlanmadı; gönderilmemiş satış olabilir.
          </Alert>
        )}
        <Textarea label="Not" placeholder="İsteğe bağlı" value={note} onChange={(e) => setNote(e.currentTarget.value)} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Vazgeç
          </Button>
          <Button leftSection={<IconLock size={16} />} loading={close.isPending} disabled={openDrawers > 0}
            onClick={() => close.mutate(undefined)}>
            Günü kapat
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function Stat({ label, value, hint, strong }: { label: string; value: string; hint?: string; strong?: boolean }) {
  return (
    <Card withBorder padding="md">
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text fz={strong ? 26 : 20} fw={700} c={strong ? 'kahve.8' : undefined}>
        {value}
      </Text>
      {hint && (
        <Text size="xs" c="dimmed">
          {hint}
        </Text>
      )}
    </Card>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card withBorder padding={0}>
      <Text fw={600} px="md" pt="sm" pb={4}>
        {title}
      </Text>
      {children}
    </Card>
  );
}

function Empty({ colSpan, text }: { colSpan: number; text: string }) {
  return (
    <Table.Tr>
      <Table.Td colSpan={colSpan}>
        <Text c="dimmed" ta="center" size="sm" py="xs">
          {text}
        </Text>
      </Table.Td>
    </Table.Tr>
  );
}
