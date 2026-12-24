import { useEffect, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Divider,
  Drawer,
  Group,
  NumberInput,
  Select,
  Stack,
  Table,
  Tabs,
  Text,
  Textarea,
  TextInput,
} from '@mantine/core';
import {
  IconCheck,
  IconHistory,
  IconPlus,
  IconSend,
  IconSparkles,
  IconTrash,
  IconTruckDelivery,
  IconX,
} from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays, formatDateTime, formatQuantity, formatSignedQuantity } from '@shared/format';
import { api } from '../../session';
import type {
  BranchStockLine,
  ConsumptionLine,
  OrderDetail,
  OrderStatus,
  OrderSummary,
  StockItem,
  StockMovement,
  StockMovementKind,
  Supplier,
} from '../../types';
import { ErrorAlert, ExportButton, LoadingBlock, PageHeader, json, useSave } from '../../components/common';
import { useBranchId, useBranchName } from './BranchPages';

const STATUS: Record<OrderStatus, { label: string; color: string }> = {
  DRAFT: { label: 'Taslak', color: 'gray' },
  SENT: { label: 'Gönderildi', color: 'blue' },
  RECEIVED: { label: 'Teslim alındı', color: 'green' },
  CANCELLED: { label: 'İptal', color: 'red' },
};

export function OrderStatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge variant="light" color={STATUS[status].color} style={{ minWidth: 'max-content' }}>
      {STATUS[status].label}
    </Badge>
  );
}

const MOVEMENT: Record<StockMovementKind, { label: string; color: string }> = {
  SATIS: { label: 'Satış', color: 'blue' },
  IPTAL: { label: 'Satış iptali', color: 'grape' },
  SAYIM: { label: 'Sayım farkı', color: 'orange' },
  TESLIM: { label: 'Teslim alma', color: 'green' },
};

/** Miktar kutusu: Türkçe ondalık (12,5), en fazla 3 hane. Boş bırakılırsa null. */
function QtyInput({ value, onChange, w = 110, placeholder }: {
  value: number | null;
  onChange: (v: number | null) => void;
  w?: number;
  placeholder?: string;
}) {
  return (
    <NumberInput size="xs" w={w} min={0} decimalScale={3} decimalSeparator="," thousandSeparator="." hideControls
      placeholder={placeholder} value={value ?? ''}
      onChange={(v) => onChange(v === '' ? null : typeof v === 'number' ? v : Number(String(v).replace(',', '.')) || 0)} />
  );
}

/** Eksi değer kırmızı, artı yeşil. */
function signColor(value: number) {
  return value < 0 ? 'red.7' : value > 0 ? 'green.7' : 'dimmed';
}

export function PurchasingPage() {
  const branchId = useBranchId()!;
  const branchName = useBranchName(branchId);
  const [tab, setTab] = useState<string | null>('stok');
  const [openOrder, setOpenOrder] = useState<string | null>(null);

  return (
    <Stack gap="lg">
      <PageHeader title={`Stok ve sipariş${branchName ? `: ${branchName}` : ''}`}
        description="Stok, satışlarda reçeteye göre düşer; sayımla düzeltin. Par seviyesinin altındaki kalemler için tedarikçi başına sipariş önerilir." />
      <Tabs value={tab} onChange={setTab}>
        <Tabs.List>
          <Tabs.Tab value="stok">Stok ve sayım</Tabs.Tab>
          <Tabs.Tab value="siparis">Siparişler</Tabs.Tab>
          <Tabs.Tab value="tuketim">Tüketim</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="stok" pt="md">
          <StockTab branchId={branchId} onOrdersCreated={(first) => {
            setTab('siparis');
            setOpenOrder(first);
          }} />
        </Tabs.Panel>
        <Tabs.Panel value="siparis" pt="md">
          <OrdersTab branchId={branchId} onOpen={setOpenOrder} />
        </Tabs.Panel>
        <Tabs.Panel value="tuketim" pt="md">
          {/* Her açılışta yeniden yüklensin: arada kasalardan satış gelmiş olabilir */}
          {tab === 'tuketim' && <ConsumptionTab branchId={branchId} />}
        </Tabs.Panel>
      </Tabs>
      <OrderDrawer orderId={openOrder} branchId={branchId} onClose={() => setOpenOrder(null)} />
    </Stack>
  );
}

// ---------------------------------------------------------------- stok sayımı

interface CountEdit {
  /** Sayılan miktar; boşsa kalem sayılmadı (sadece par seviyesi değişebilir). */
  counted: number | null;
  parLevel: number;
}

function StockTab({ branchId, onOrdersCreated }: { branchId: string; onOrdersCreated: (firstOrderId: string | null) => void }) {
  const queryClient = useQueryClient();
  const key = ['branch-stock', branchId];
  const stock = useQuery({ queryKey: key, queryFn: () => api<BranchStockLine[]>(`/api/branches/${branchId}/stock`) });
  // Girilenler, satışlarla teorik stok yenilense de kaydedilene kadar korunur
  const [edits, setEdits] = useState<Record<string, CountEdit>>({});
  const [history, setHistory] = useState<BranchStockLine | null>(null);

  const rows = (stock.data ?? []).map((l) => {
    const e = edits[l.stockItemId];
    const counted = e?.counted ?? null;
    const parLevel = e?.parLevel ?? l.parLevel;
    const expected = counted ?? l.currentQty;
    const changed = !!e && (counted !== null || parLevel !== l.parLevel);
    return { ...l, counted, parLevel, suggested: Math.max(parLevel - Math.max(expected, 0), 0), changed };
  });
  const dirty = rows.some((r) => r.changed);
  const groups = new Map<string, typeof rows>();
  rows.forEach((r) => {
    const name = r.supplierName ?? 'Tedarikçisiz';
    groups.set(name, [...(groups.get(name) ?? []), r]);
  });
  const bySupplier = [...groups];
  const toOrder = rows.filter((r) => r.suggested > 0).length;

  const setRow = (id: string, patch: Partial<CountEdit>) => {
    const base = rows.find((r) => r.stockItemId === id)!;
    setEdits({ ...edits, [id]: { counted: base.counted, parLevel: base.parLevel, ...patch } });
  };

  const save = useSave(
    () => api<BranchStockLine[]>(`/api/branches/${branchId}/stock`, json('PUT', {
      counts: rows.filter((r) => r.changed).map((r) => ({
        stockItemId: r.stockItemId,
        currentQty: r.counted ?? undefined,
        parLevel: r.parLevel,
      })),
    })),
    {
      success: 'Sayım kaydedildi.',
      invalidate: [],
      onDone: (r) => {
        queryClient.setQueryData(key, r);
        setEdits({});
      },
    },
  );
  const suggest = useSave(
    () => api<OrderSummary[]>(`/api/branches/${branchId}/purchase-orders/suggest`, { method: 'POST' }),
    {
      success: 'Taslak siparişler oluşturuldu.',
      invalidate: [['purchase-orders', branchId]],
      onDone: (orders) => onOrdersCreated(orders.length === 1 ? orders[0].id : null),
    },
  );

  if (stock.isPending) return <LoadingBlock />;
  return (
    <Stack>
      <ErrorAlert error={stock.error} />
      <Group justify="space-between">
        <Text size="sm" c="dimmed" maw={640}>
          Teorik stok: son sayım + teslimler − satışlarda reçeteyle düşülen. Saydığınız kalemin miktarını "Sayılan"a
          girin; fark (fire, kayıp) sayım hareketi olarak kaydedilir. Boş bırakılan kalem sayılmamış kabul edilir. Par
          seviyesi: bir sonraki teslimata kadar elde olması gereken miktar.
        </Text>
        <Group gap="xs">
          <Button variant="default" leftSection={<IconCheck size={16} />} disabled={!dirty} loading={save.isPending}
            onClick={() => save.mutate(undefined)}>
            Sayımı kaydet
          </Button>
          <Button leftSection={<IconSparkles size={16} />} disabled={dirty || toOrder === 0} loading={suggest.isPending}
            title={dirty ? 'Önce sayımı kaydedin' : undefined} onClick={() => suggest.mutate(undefined)}>
            Öneriden sipariş oluştur{toOrder > 0 ? ` (${toOrder} kalem)` : ''}
          </Button>
        </Group>
      </Group>
      {rows.length === 0 ? (
        <Alert variant="light">
          Henüz stok kalemi tanımlanmamış. Firma yöneticisi "Tedarikçiler ve Stok" sayfasından kalem ekleyebilir.
        </Alert>
      ) : (
        bySupplier.map(([supplier, lines]) => (
          <Card key={supplier} withBorder padding={0}>
            <Text fw={600} px="md" pt="sm" pb={4}>
              {supplier}
            </Text>
            <Table verticalSpacing={6}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Kalem</Table.Th>
                  <Table.Th w={120} ta="right">
                    Teorik stok
                  </Table.Th>
                  <Table.Th w={130}>Sayılan</Table.Th>
                  <Table.Th w={130}>Par seviyesi</Table.Th>
                  <Table.Th w={130} ta="right">
                    Önerilen sipariş
                  </Table.Th>
                  <Table.Th>Son sayım</Table.Th>
                  <Table.Th w={40} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {lines.map((r) => (
                  <Table.Tr key={r.stockItemId} bg={r.changed ? 'var(--mantine-color-yellow-light)' : undefined}>
                    <Table.Td>
                      <Text size="sm" fw={500}>
                        {r.name}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {r.unit}
                      </Text>
                    </Table.Td>
                    <Table.Td ta="right" fw={600} c={r.currentQty < 0 ? 'red.7' : undefined}
                      title={r.currentQty < 0 ? 'Eksi: reçetede veya teslimde eksik kayıt olabilir; sayımla düzeltin.' : undefined}>
                      {formatQuantity(r.currentQty)} {r.unit}
                    </Table.Td>
                    <Table.Td>
                      <QtyInput value={r.counted} placeholder="Sayılmadı" onChange={(v) => setRow(r.stockItemId, { counted: v })} />
                      {r.counted !== null && (
                        <Text size="xs" c={signColor(r.counted - r.currentQty)}>
                          Fark {formatSignedQuantity(Math.round((r.counted - r.currentQty) * 1000) / 1000)}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <QtyInput value={r.parLevel} onChange={(v) => setRow(r.stockItemId, { parLevel: v ?? 0 })} />
                    </Table.Td>
                    <Table.Td ta="right" fw={r.suggested > 0 ? 700 : undefined} c={r.suggested > 0 ? 'orange.8' : 'dimmed'}>
                      {r.suggested > 0 ? `${formatQuantity(r.suggested)} ${r.unit}` : '—'}
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs" c="dimmed">
                        {r.countedAt ? `${formatDateTime(r.countedAt)} · ${r.countedBy ?? ''}` : 'Sayılmadı'}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <ActionIcon variant="subtle" aria-label="Hareketler" title="Hareketler" onClick={() => setHistory(r)}>
                        <IconHistory size={16} />
                      </ActionIcon>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Card>
        ))
      )}
      <MovementsDrawer branchId={branchId} line={history} onClose={() => setHistory(null)} />
    </Stack>
  );
}

/** Kalemin stok hareketleri: satış, iptal, sayım farkı, teslim. */
function MovementsDrawer({ branchId, line, onClose }: { branchId: string; line: BranchStockLine | null; onClose: () => void }) {
  const movements = useQuery({
    queryKey: ['stock-movements', branchId, line?.stockItemId],
    queryFn: () => api<StockMovement[]>(`/api/branches/${branchId}/stock/${line!.stockItemId}/movements`),
    enabled: !!line,
  });
  return (
    <Drawer opened={!!line} onClose={onClose} position="right" size="lg" title={line ? <Text fw={700}>{line.name}: hareketler</Text> : ''}>
      {line && (
        <Stack>
          <Group gap="xl">
            <div>
              <Text size="xs" c="dimmed">
                Teorik stok
              </Text>
              <Text fw={700} c={line.currentQty < 0 ? 'red.7' : undefined}>
                {formatQuantity(line.currentQty)} {line.unit}
              </Text>
            </div>
            <div>
              <Text size="xs" c="dimmed">
                Son sayım
              </Text>
              <Text size="sm">{line.countedAt ? `${formatDateTime(line.countedAt)} · ${line.countedBy ?? ''}` : 'Sayılmadı'}</Text>
            </div>
          </Group>
          <ErrorAlert error={movements.error} />
          {movements.isPending ? (
            <LoadingBlock />
          ) : (
            <Table verticalSpacing={6}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Zaman</Table.Th>
                  <Table.Th>Hareket</Table.Th>
                  <Table.Th ta="right">Miktar</Table.Th>
                  <Table.Th>Referans</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {movements.data?.length === 0 && (
                  <Table.Tr>
                    <Table.Td colSpan={4}>
                      <Text c="dimmed" size="sm" ta="center" py="xs">
                        Henüz hareket yok.
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                )}
                {movements.data?.map((m) => (
                  <Table.Tr key={m.id}>
                    <Table.Td>
                      <Text size="xs">{formatDateTime(m.occurredAt)}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Badge variant="light" color={MOVEMENT[m.kind].color} style={{ minWidth: 'max-content' }}>
                        {MOVEMENT[m.kind].label}
                      </Badge>
                    </Table.Td>
                    <Table.Td ta="right" fw={600} c={signColor(m.quantity)}>
                      {formatSignedQuantity(m.quantity)} {line.unit}
                    </Table.Td>
                    <Table.Td>
                      <Text size="xs">
                        {m.kind === 'TESLIM' ? `Sipariş ${m.reference ?? ''}` : m.reference ? `Fiş ${m.reference}` : '—'}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {m.createdBy ?? (m.kind === 'SATIS' || m.kind === 'IPTAL' ? 'Kasa' : '')}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          )}
          <Text size="xs" c="dimmed">
            Son 200 hareket. Sayım farkı eksi ise sayımda beklenenden az çıktı (fire, kayıp, reçeteden fazla kullanım).
          </Text>
        </Stack>
      )}
    </Drawer>
  );
}

// ---------------------------------------------------------------- tüketim

function ConsumptionTab({ branchId }: { branchId: string }) {
  const business = useQuery({
    queryKey: ['business-date', branchId],
    queryFn: () => api<{ businessDate: string }>(`/api/branches/${branchId}/business-date`),
  });
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const today = business.data?.businessDate;
  const from = range?.from ?? (today ? addDays(today, -6) : null);
  const to = range?.to ?? today ?? null;
  const report = useQuery({
    queryKey: ['stock-consumption', branchId, from, to],
    queryFn: () => api<ConsumptionLine[]>(`/api/branches/${branchId}/stock/consumption?from=${from}&to=${to}`),
    enabled: !!from && !!to,
  });

  return (
    <Stack>
      <Group align="flex-end">
        <TextInput type="date" label="Başlangıç" value={from ?? ''}
          onChange={(e) => e.currentTarget.value && setRange({ from: e.currentTarget.value, to: to ?? e.currentTarget.value })} />
        <TextInput type="date" label="Bitiş" value={to ?? ''}
          onChange={(e) => e.currentTarget.value && setRange({ from: from ?? e.currentTarget.value, to: e.currentTarget.value })} />
      </Group>
      <ErrorAlert error={business.error ?? report.error} />
      <Card withBorder padding={0}>
        {report.isPending ? (
          <LoadingBlock />
        ) : (
          <Table verticalSpacing={6}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Kalem</Table.Th>
                <Table.Th ta="right">Satışla tüketim</Table.Th>
                <Table.Th ta="right">Teslim alınan</Table.Th>
                <Table.Th ta="right">Sayım farkı</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {report.data?.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={4}>
                    <Text c="dimmed" ta="center" size="sm" py="md">
                      Bu aralıkta stok hareketi yok.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {report.data?.map((l) => (
                <Table.Tr key={l.stockItemId}>
                  <Table.Td fw={500}>{l.name}</Table.Td>
                  <Table.Td ta="right" fw={600}>
                    {formatQuantity(l.consumed)} {l.unit}
                  </Table.Td>
                  <Table.Td ta="right">{l.received ? `${formatQuantity(l.received)} ${l.unit}` : '—'}</Table.Td>
                  <Table.Td ta="right" c={signColor(l.countVariance)}>
                    {l.countVariance ? `${formatSignedQuantity(l.countVariance)} ${l.unit}` : '—'}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>
      <Text size="xs" c="dimmed">
        Satışla tüketim: satışlarda reçeteye göre düşülen − iptal edilen satışlar. Sayım farkı: sayılan − teorik stok; eksi
        ise fire veya kayıp, artı ise kayda geçmemiş giriş (ör. ilk sayım). Günler şubenin gün dönümü saatine göre sayılır.
      </Text>
    </Stack>
  );
}

// ---------------------------------------------------------------- siparişler

function OrdersTab({ branchId, onOpen }: { branchId: string; onOpen: (id: string) => void }) {
  const orders = useQuery({
    queryKey: ['purchase-orders', branchId],
    queryFn: () => api<OrderSummary[]>(`/api/branches/${branchId}/purchase-orders`),
  });
  const suppliers = useQuery({ queryKey: ['suppliers'], queryFn: () => api<Supplier[]>('/api/suppliers') });
  const [supplierId, setSupplierId] = useState<string | null>(null);
  const create = useSave(
    () => api<OrderDetail>(`/api/branches/${branchId}/purchase-orders`, json('POST', { supplierId, lines: [] })),
    { success: 'Taslak sipariş oluşturuldu.', invalidate: [['purchase-orders', branchId]], onDone: (o) => onOpen(o.id) },
  );

  return (
    <Stack>
      <ErrorAlert error={orders.error} />
      <Group justify="flex-end" gap="xs">
        <Select placeholder="Tedarikçi seçin" w={240} value={supplierId} onChange={setSupplierId} clearable
          data={(suppliers.data ?? []).filter((s) => s.active).map((s) => ({ value: s.id, label: s.name }))} />
        <Button variant="default" leftSection={<IconPlus size={16} />} disabled={!supplierId} loading={create.isPending}
          onClick={() => create.mutate(undefined)}>
          Boş sipariş
        </Button>
      </Group>
      <Card withBorder padding={0}>
        {orders.isPending ? (
          <LoadingBlock />
        ) : (
          <Table highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>No</Table.Th>
                <Table.Th>Tedarikçi</Table.Th>
                <Table.Th>Durum</Table.Th>
                <Table.Th ta="right">Kalem</Table.Th>
                <Table.Th>Oluşturma</Table.Th>
                <Table.Th>Gönderim / teslim</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {orders.data?.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={6}>
                    <Text c="dimmed" ta="center" size="sm" py="md">
                      Henüz sipariş yok. Stok sayımı sekmesinden öneriyle oluşturabilirsiniz.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {orders.data?.map((o) => (
                <Table.Tr key={o.id} style={{ cursor: 'pointer' }} onClick={() => onOpen(o.id)}>
                  <Table.Td fw={600}>{o.orderNo}</Table.Td>
                  <Table.Td>{o.supplierName ?? '—'}</Table.Td>
                  <Table.Td>
                    <OrderStatusBadge status={o.status} />
                  </Table.Td>
                  <Table.Td ta="right">{o.lineCount}</Table.Td>
                  <Table.Td>
                    <Text size="sm">{formatDateTime(o.createdAt)}</Text>
                    <Text size="xs" c="dimmed">
                      {o.createdBy}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    <Text size="xs" c="dimmed">
                      {o.sentAt ? `Gönderim ${formatDateTime(o.sentAt)}` : '—'}
                    </Text>
                    {o.receivedAt && (
                      <Text size="xs" c="dimmed">
                        Teslim {formatDateTime(o.receivedAt)}
                      </Text>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>
    </Stack>
  );
}

// ---------------------------------------------------------------- sipariş ayrıntısı

interface LineDraft {
  key: string;
  lineId: string | null;
  stockItemId: string;
  name: string;
  unit: string;
  quantity: number;
  receivedQty: number;
}

function OrderDrawer({ orderId, branchId, onClose }: { orderId: string | null; branchId: string; onClose: () => void }) {
  const queryClient = useQueryClient();
  const key = ['purchase-order', orderId];
  const order = useQuery({
    queryKey: key,
    queryFn: () => api<OrderDetail>(`/api/purchase-orders/${orderId}`),
    enabled: !!orderId,
  });
  const stockItems = useQuery({ queryKey: ['stock-items'], queryFn: () => api<StockItem[]>('/api/stock-items'), enabled: !!orderId });
  const [lines, setLines] = useState<LineDraft[]>([]);
  const [note, setNote] = useState('');
  const [dirty, setDirty] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);

  useEffect(() => {
    if (!order.data) return;
    setLines(order.data.lines.map((l) => ({
      key: l.id, lineId: l.id, stockItemId: l.stockItemId, name: l.name, unit: l.unit,
      quantity: l.quantity, receivedQty: l.receivedQty ?? l.quantity,
    })));
    setNote(order.data.note ?? '');
    setDirty(false);
  }, [order.data]);

  const done = (result: OrderDetail) => {
    queryClient.setQueryData(key, result);
    void queryClient.invalidateQueries({ queryKey: ['purchase-orders', branchId] });
  };
  const save = useSave(
    () => api<OrderDetail>(`/api/purchase-orders/${orderId}`, json('PUT', {
      note, lines: lines.map((l) => ({ stockItemId: l.stockItemId, quantity: l.quantity })),
    })),
    { success: 'Sipariş kaydedildi.', invalidate: [], onDone: done },
  );
  const send = useSave(() => api<OrderDetail>(`/api/purchase-orders/${orderId}/send`, { method: 'POST' }),
    { success: 'Sipariş gönderildi olarak işaretlendi.', invalidate: [], onDone: done });
  const receive = useSave(
    () => api<OrderDetail>(`/api/purchase-orders/${orderId}/receive`, json('POST', {
      lines: lines.map((l) => ({ lineId: l.lineId, receivedQty: l.receivedQty })),
    })),
    { success: 'Teslim alındı; stok güncellendi.', invalidate: [['branch-stock', branchId]], onDone: done },
  );
  const cancel = useSave(() => api<OrderDetail>(`/api/purchase-orders/${orderId}/cancel`, { method: 'POST' }),
    { success: 'Sipariş iptal edildi.', invalidate: [], onDone: done });

  const o = order.data;
  const draft = o?.status === 'DRAFT';
  const sent = o?.status === 'SENT';
  const change = (next: LineDraft[]) => {
    setLines(next);
    setDirty(true);
  };
  const available = (stockItems.data ?? []).filter((i) => i.active && !lines.some((l) => l.stockItemId === i.id)
    && (!o?.supplierId || i.supplierId === o.supplierId || i.supplierId === null));

  return (
    <Drawer opened={!!orderId} onClose={onClose} position="right" size="lg"
      title={o ? <Group gap="sm"><Text fw={700}>{o.orderNo}</Text><OrderStatusBadge status={o.status} /></Group> : 'Sipariş'}>
      <ErrorAlert error={order.error} />
      {!o || order.isPending ? (
        <LoadingBlock />
      ) : (
        <Stack>
          <Card withBorder padding="sm">
            <Text fw={600}>{o.supplierName ?? 'Tedarikçi seçilmemiş'}</Text>
            <Text size="sm" c="dimmed">
              {[o.supplierPhone, o.supplierEmail].filter(Boolean).join(' · ') || 'İletişim bilgisi yok'}
            </Text>
            <Text size="xs" c="dimmed" mt={4}>
              Oluşturan {o.createdBy} · {formatDateTime(o.createdAt)}
              {o.sentAt && ` · gönderim ${formatDateTime(o.sentAt)}`}
              {o.receivedAt && ` · teslim ${formatDateTime(o.receivedAt)} (${o.receivedBy ?? ''})`}
            </Text>
          </Card>

          <Group gap="xs">
            <ExportButton size="xs" label="Excel" disabled={dirty}
              path={`/api/purchase-orders/${o.id}/export?format=xlsx`} filename={`siparis-${o.orderNo}.xlsx`} />
            <ExportButton size="xs" label="PDF" disabled={dirty}
              path={`/api/purchase-orders/${o.id}/export?format=pdf`} filename={`siparis-${o.orderNo}.pdf`} />
            {dirty && (
              <Text size="xs" c="orange">
                Dosya almadan önce kaydedin.
              </Text>
            )}
          </Group>

          <Table verticalSpacing={6}>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Kalem</Table.Th>
                <Table.Th w={130}>Sipariş</Table.Th>
                {(sent || o.status === 'RECEIVED') && <Table.Th w={130}>Gelen</Table.Th>}
                {draft && <Table.Th w={40} />}
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {lines.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={3}>
                    <Text c="dimmed" size="sm" ta="center" py="xs">
                      Kalem yok.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {lines.map((l, i) => (
                <Table.Tr key={l.key}>
                  <Table.Td>
                    <Text size="sm">{l.name}</Text>
                    <Text size="xs" c="dimmed">
                      {l.unit}
                    </Text>
                  </Table.Td>
                  <Table.Td>
                    {draft ? (
                      <QtyInput value={l.quantity}
                        onChange={(v) => change(lines.map((x, j) => (j === i ? { ...x, quantity: v ?? 0 } : x)))} />
                    ) : (
                      `${formatQuantity(l.quantity)} ${l.unit}`
                    )}
                  </Table.Td>
                  {sent && (
                    <Table.Td>
                      <QtyInput value={l.receivedQty}
                        onChange={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, receivedQty: v ?? 0 } : x)))} />
                    </Table.Td>
                  )}
                  {o.status === 'RECEIVED' && (
                    <Table.Td c={l.receivedQty !== l.quantity ? 'orange.8' : undefined}>
                      {formatQuantity(l.receivedQty)} {l.unit}
                    </Table.Td>
                  )}
                  {draft && (
                    <Table.Td>
                      <ActionIcon variant="subtle" color="red" aria-label="Kalemi çıkar"
                        onClick={() => change(lines.filter((_, j) => j !== i))}>
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Table.Td>
                  )}
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>

          {draft && (
            <Group gap="xs" align="flex-end">
              <Select label="Kalem ekle" placeholder="Stok kalemi seçin" searchable style={{ flex: 1 }} value={adding}
                onChange={setAdding} data={available.map((i) => ({ value: i.id, label: `${i.name} (${i.unit})` }))}
                nothingFoundMessage="Eklenebilecek kalem yok" />
              <Button variant="light" leftSection={<IconPlus size={16} />} disabled={!adding}
                onClick={() => {
                  const item = stockItems.data!.find((i) => i.id === adding)!;
                  change([...lines, { key: `yeni-${item.id}`, lineId: null, stockItemId: item.id, name: item.name, unit: item.unit, quantity: 1, receivedQty: 1 }]);
                  setAdding(null);
                }}>
                Ekle
              </Button>
            </Group>
          )}

          {draft ? (
            <Textarea label="Not" placeholder="Tedarikçiye not (teslim saati vb.)" value={note}
              onChange={(e) => {
                setNote(e.currentTarget.value);
                setDirty(true);
              }} />
          ) : (
            o.note && (
              <Text size="sm">
                <b>Not:</b> {o.note}
              </Text>
            )
          )}

          <Divider />
          <Group justify="space-between">
            {(draft || sent) ? (
              <Button color="red" variant="subtle" leftSection={<IconX size={16} />} loading={cancel.isPending}
                onClick={() => window.confirm(`${o.orderNo} iptal edilsin mi?`) && cancel.mutate(undefined)}>
                Siparişi iptal et
              </Button>
            ) : (
              <span />
            )}
            <Group gap="xs">
              {draft && (
                <>
                  <Button variant="default" disabled={!dirty} loading={save.isPending} onClick={() => save.mutate(undefined)}>
                    Kaydet
                  </Button>
                  <Button leftSection={<IconSend size={16} />} disabled={dirty || lines.length === 0} loading={send.isPending}
                    title={dirty ? 'Önce kaydedin' : undefined} onClick={() => send.mutate(undefined)}>
                    Gönderildi
                  </Button>
                </>
              )}
              {sent && (
                <Button leftSection={<IconTruckDelivery size={16} />} loading={receive.isPending}
                  onClick={() => receive.mutate(undefined)}>
                  Teslim al
                </Button>
              )}
            </Group>
          </Group>
          {draft && (
            <Text size="xs" c="dimmed">
              Siparişi Excel/PDF olarak tedarikçiye ilettikten sonra "Gönderildi" ile işaretleyin. Teslimatta gelen
              miktarlar stoğa eklenir.
            </Text>
          )}
        </Stack>
      )}
    </Drawer>
  );
}
