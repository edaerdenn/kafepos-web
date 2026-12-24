import { useState } from 'react';
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  MultiSelect,
  NumberInput,
  ScrollArea,
  SegmentedControl,
  Select,
  Stack,
  Table,
  Tabs,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { IconAlertTriangle, IconCalendarClock, IconInfoCircle, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { addDays, formatDateTime, formatMoney, isoDate } from '@shared/format';
import { api, useSession } from '../../session';
import type { CatalogView, PricePlanPreview, PricePlanRule, PricePlanView } from '../../types';
import { ErrorAlert, LoadingBlock, PageHeader, json, useSave } from '../../components/common';
import { useBranches } from '../branch/StaffPage';

/** Seçimde firma menü fiyatını temsil eden değer. */
const MENU = 'menu';

const STATUS: Record<PricePlanView['status'], { label: string; color: string }> = {
  PLANNED: { label: 'Planlandı', color: 'blue' },
  APPLIED: { label: 'Uygulandı', color: 'green' },
  CANCELLED: { label: 'İptal', color: 'gray' },
};

const ROUNDING = [
  { value: '0.01', label: 'Yuvarlama yok' },
  { value: '0.10', label: '0,10 TL' },
  { value: '0.25', label: '0,25 TL' },
  { value: '0.50', label: '0,50 TL' },
  { value: '1', label: '1 TL' },
  { value: '5', label: '5 TL' },
  { value: '10', label: '10 TL' },
];

function ruleText(p: Pick<PricePlanView, 'ruleKind' | 'ruleValue' | 'roundingStep'>): string {
  const v = Number(p.ruleValue);
  const rounding = p.roundingStep && Number(p.roundingStep) > 0.01 ? `, ${formatMoney(p.roundingStep)}'ye yuvarlı` : '';
  switch (p.ruleKind) {
    case 'PERCENT':
      return `${v > 0 ? '+' : ''}%${v.toLocaleString('tr-TR')}${rounding}`;
    case 'AMOUNT':
      return `${v > 0 ? '+' : '−'}${formatMoney(Math.abs(v))}${rounding}`;
    case 'FIXED':
      return `Yeni fiyat ${formatMoney(v)}`;
  }
}

/**
 * İleri tarihli fiyat değişiklikleri. Firma yöneticisi menü (firma) fiyatları ve şube fiyatları için, şube yöneticisi
 * kendi şubesinin fiyatları için plan yapar. Kasalar yeni fiyatı önceden indirir; saati gelince internet olmasa da
 * geçerli olur.
 */
export function PricePlansPage() {
  const me = useSession((s) => s.user)!;
  const isCompany = me.role === 'COMPANY_MANAGER';
  const branches = useBranches();
  const [filter, setFilter] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const query = isCompany && filter ? (filter === MENU ? '?menu=true' : `?branchId=${filter}`) : '';
  const key = ['price-plans', query];
  const plans = useQuery({ queryKey: key, queryFn: () => api<PricePlanView[]>(`/api/price-plans${query}`) });
  const upcoming = plans.data?.filter((p) => p.status === 'PLANNED') ?? [];
  const past = plans.data?.filter((p) => p.status !== 'PLANNED') ?? [];

  const scopeOptions = [
    ...(isCompany ? [{ value: MENU, label: 'Menü (firma fiyatı)' }] : []),
    ...(branches.data?.map((b) => ({ value: b.id, label: `Şube: ${b.name}` })) ?? []),
  ];

  return (
    <Stack gap="lg">
      <PageHeader
        title="Fiyat planları"
        description="İleri tarihli fiyat değişiklikleri. Kasalar yeni fiyatı önceden indirir; saati gelince internet olmasa da geçerli olur."
        actions={
          <>
            {isCompany && (
              <Select w={240} placeholder="Tüm planlar" clearable value={filter} onChange={setFilter}
                data={scopeOptions} />
            )}
            <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>
              Yeni plan
            </Button>
          </>
        }
      />
      <ErrorAlert error={plans.error} />
      {plans.isPending ? (
        <LoadingBlock />
      ) : (
        <Tabs defaultValue="upcoming" keepMounted={false}>
          <Tabs.List>
            <Tabs.Tab value="upcoming">Gelecek ({upcoming.length})</Tabs.Tab>
            <Tabs.Tab value="past">Geçmiş ({past.length})</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="upcoming" pt="md">
            <PlanTable plans={upcoming} invalidate={['price-plans']} empty="Bekleyen fiyat planı yok." canEditMenu={isCompany} />
          </Tabs.Panel>
          <Tabs.Panel value="past" pt="md">
            <PlanTable plans={past} invalidate={['price-plans']} empty="Henüz uygulanmış ya da iptal edilmiş plan yok."
              canEditMenu={isCompany} />
          </Tabs.Panel>
        </Tabs>
      )}
      {creating && (
        <CreatePlanModal
          scopeOptions={scopeOptions}
          defaultScope={isCompany ? (filter ?? MENU) : (me.branchId ?? '')}
          onClose={() => setCreating(false)}
        />
      )}
    </Stack>
  );
}

/** @param canEditMenu menü (firma) planlarını iptal edebilir mi; şube yöneticisi menü planlarını salt okunur görür */
function PlanTable({ plans, invalidate, empty, canEditMenu }: {
  plans: PricePlanView[];
  invalidate: unknown[];
  empty: string;
  canEditMenu: boolean;
}) {
  const [details, setDetails] = useState<PricePlanView | null>(null);
  const [cancelling, setCancelling] = useState<PricePlanView | null>(null);
  const cancel = useSave((p: PricePlanView) => api(`/api/price-plans/${p.id}/cancel`, json('POST', {})), {
    success: 'Fiyat planı iptal edildi.',
    invalidate: [invalidate],
    onDone: () => setCancelling(null),
  });

  return (
    <Card withBorder padding={0}>
      {/* Dar ekranda sütunlar sıkışıp rozetler kesilmesin, işlem düğmeleri kaybolmasın: yatay kaydırma */}
      <Table.ScrollContainer minWidth={900} type="native">
        <Table verticalSpacing="sm" highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Geçerlilik</Table.Th>
              <Table.Th>Kapsam</Table.Th>
              <Table.Th>Plan</Table.Th>
              <Table.Th>Değişiklik</Table.Th>
              <Table.Th ta="right">Ürün</Table.Th>
              <Table.Th>Durum</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {plans.length === 0 && (
              <Table.Tr>
                <Table.Td colSpan={7}>
                  <Text c="dimmed" ta="center" py="md">
                    {empty}
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
            {plans.map((p) => (
              <Table.Tr key={p.id}>
                <Table.Td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(p.effectiveAt)}</Table.Td>
                <Table.Td>
                  {p.branchId ? (
                    p.branchName
                  ) : (
                    <Tooltip disabled={canEditMenu} label="Firma menü planı: firma yöneticisi yönetir, burada salt okunur">
                      <Badge variant="light" miw="max-content">Menü planı</Badge>
                    </Tooltip>
                  )}
                </Table.Td>
                <Table.Td>
                  <Text size="sm" fw={500}>
                    {p.name ?? '—'}
                  </Text>
                  <Text size="xs" c="dimmed">
                    {p.createdByName ?? 'Sistem'} · {formatDateTime(p.createdAt)}
                  </Text>
                </Table.Td>
                <Table.Td>{ruleText(p)}</Table.Td>
                <Table.Td ta="right">{p.items.length}</Table.Td>
                <Table.Td>
                  <Tooltip
                    disabled={p.status === 'PLANNED'}
                    label={p.status === 'APPLIED' ? `Uygulandı: ${formatDateTime(p.appliedAt)}`
                      : `İptal: ${p.cancelledByName ?? ''} · ${formatDateTime(p.cancelledAt)}`}>
                    <Badge color={STATUS[p.status].color} variant="light" miw="max-content">
                      {STATUS[p.status].label}
                    </Badge>
                  </Tooltip>
                </Table.Td>
                <Table.Td>
                  <Group gap="xs" justify="flex-end" wrap="nowrap">
                    <Button size="xs" variant="subtle" onClick={() => setDetails(p)}>
                      Fiyatlar
                    </Button>
                    {p.status === 'PLANNED' && (p.branchId !== null || canEditMenu) && (
                      <Button size="xs" variant="subtle" color="red" onClick={() => setCancelling(p)}>
                        İptal et
                      </Button>
                    )}
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      <Modal opened={details !== null} onClose={() => setDetails(null)} title="Plandaki fiyatlar" size="lg">
        {details && <PriceList items={details.items} />}
      </Modal>
      <Modal opened={cancelling !== null} onClose={() => setCancelling(null)} title="Planı iptal et">
        <Stack>
          <Text size="sm">
            {formatDateTime(cancelling?.effectiveAt)} tarihli plan iptal edilecek; fiyatlar değişmeyecek.
          </Text>
          <Alert variant="light" color="orange" icon={<IconAlertTriangle size={18} />}>
            Kasalar iptali bağlandıklarında alır. İnternetsiz bir kasa, iptali alana kadar plan saati gelince yeni
            fiyatla satış yapabilir.
          </Alert>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setCancelling(null)}>
              Vazgeç
            </Button>
            <Button color="red" loading={cancel.isPending} onClick={() => cancelling && cancel.mutate(cancelling)}>
              İptal et
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Card>
  );
}

function PriceList({ items }: { items: { productId: string; productName: string; oldPrice: number; newPrice: number; otherPlanned?: number }[] }) {
  return (
    <ScrollArea.Autosize mah={360}>
      <Table verticalSpacing={4}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Ürün</Table.Th>
            <Table.Th ta="right">Eski</Table.Th>
            <Table.Th ta="right">Yeni</Table.Th>
            <Table.Th ta="right">Fark</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {items.map((i) => {
            const diff = Number(i.newPrice) - Number(i.oldPrice);
            return (
              <Table.Tr key={i.productId}>
                <Table.Td>
                  <Group gap={4} wrap="nowrap">
                    {i.productName}
                    {!!i.otherPlanned && (
                      <Tooltip label="Bu ürün için bekleyen başka plan da var; eski fiyat bugünkü fiyattır.">
                        <IconAlertTriangle size={14} color="var(--mantine-color-orange-6)" />
                      </Tooltip>
                    )}
                  </Group>
                </Table.Td>
                <Table.Td ta="right" c="dimmed">
                  {formatMoney(i.oldPrice)}
                </Table.Td>
                <Table.Td ta="right" fw={600}>
                  {formatMoney(i.newPrice)}
                </Table.Td>
                <Table.Td ta="right" c={diff >= 0 ? 'teal' : 'red'}>
                  {diff >= 0 ? '+' : '−'}
                  {formatMoney(Math.abs(diff))}
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </ScrollArea.Autosize>
  );
}

function CreatePlanModal({ scopeOptions, defaultScope, onClose }: {
  scopeOptions: { value: string; label: string }[];
  defaultScope: string;
  onClose: () => void;
}) {
  const catalog = useQuery({ queryKey: ['catalog'], queryFn: () => api<CatalogView>('/api/catalog') });
  const [scope, setScope] = useState<string>(defaultScope);
  const [name, setName] = useState('');
  const [date, setDate] = useState(addDays(isoDate(new Date()), 1));
  const [time, setTime] = useState('08:00');
  const [target, setTarget] = useState<'category' | 'products'>('category');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [productIds, setProductIds] = useState<string[]>([]);
  const [ruleKind, setRuleKind] = useState<PricePlanRule>('PERCENT');
  const [ruleValue, setRuleValue] = useState<number | string>('');
  const [rounding, setRounding] = useState<string>('0.50');
  const [preview, setPreview] = useState<PricePlanPreview | null>(null);
  const [previewError, setPreviewError] = useState<unknown>(null);
  const [previewing, setPreviewing] = useState(false);

  const body = () => ({
    branchId: scope === MENU ? null : scope,
    name: name.trim() || null,
    effectiveAt: `${date}T${time}`,
    categoryId: target === 'category' ? categoryId : null,
    productIds: target === 'products' ? productIds : [],
    ruleKind,
    ruleValue: ruleValue === '' ? null : Number(ruleValue),
    roundingStep: ruleKind === 'FIXED' ? null : rounding,
  });
  // Form değişince önizleme geçersizleşir; kaydetmeden önce yeniden alınmalı
  const changed = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPreview(null);
  };

  const runPreview = async () => {
    setPreviewing(true);
    setPreviewError(null);
    try {
      setPreview(await api<PricePlanPreview>('/api/price-plans/preview', json('POST', body())));
    } catch (e) {
      setPreview(null);
      setPreviewError(e);
    } finally {
      setPreviewing(false);
    }
  };
  const save = useSave(() => api<PricePlanView>('/api/price-plans', json('POST', body())), {
    success: 'Fiyat planı kaydedildi.',
    invalidate: [['price-plans']],
    onDone: onClose,
  });

  const products = catalog.data?.products.filter((p) => p.active) ?? [];
  const categoryName = new Map(catalog.data?.categories.map((c) => [c.id, c.name]) ?? []);
  const targetChosen = target === 'category' ? !!categoryId : productIds.length > 0;
  const ready = !!scope && !!date && !!time && targetChosen && ruleValue !== '';

  return (
    <Modal opened onClose={onClose} title="Yeni fiyat planı" size="lg">
      <Stack>
        <ErrorAlert error={catalog.error} />
        <Select label="Kapsam" data={scopeOptions} value={scope} allowDeselect={false}
          onChange={(v) => v && changed(setScope)(v)}
          description="Menü: firma fiyatı (şube fiyatı tanımlı şubelerde şube fiyatı geçerli kalır). Şube: o şubenin şube fiyatı." />
        <TextInput label="Plan adı (isteğe bağlı)" placeholder="Ör. Ocak zammı" maxLength={150} value={name}
          onChange={(e) => setName(e.currentTarget.value)} />
        <Group grow>
          <TextInput type="date" label="Geçerlilik tarihi" value={date} min={isoDate(new Date())}
            onChange={(e) => changed(setDate)(e.currentTarget.value)} />
          <TextInput type="time" label="Saat" value={time} onChange={(e) => changed(setTime)(e.currentTarget.value)}
            leftSection={<IconCalendarClock size={16} />} />
        </Group>
        <SegmentedControl value={target} onChange={(v) => changed(setTarget)(v as 'category' | 'products')}
          data={[{ value: 'category', label: 'Kategorinin tümü' }, { value: 'products', label: 'Seçili ürünler' }]} />
        {target === 'category' ? (
          <Select label="Kategori" placeholder="Kategori seçin" value={categoryId}
            onChange={changed(setCategoryId)}
            data={catalog.data?.categories.filter((c) => c.active).map((c) => ({ value: c.id, label: c.name })) ?? []} />
        ) : (
          <MultiSelect label="Ürünler" placeholder="Bir veya daha fazla ürün" searchable value={productIds}
            onChange={changed(setProductIds)}
            data={products.map((p) => ({ value: p.id, label: `${p.name} (${categoryName.get(p.categoryId) ?? ''})` }))} />
        )}
        <SegmentedControl value={ruleKind} onChange={(v) => changed(setRuleKind)(v as PricePlanRule)}
          data={[{ value: 'PERCENT', label: 'Yüzde' }, { value: 'AMOUNT', label: 'Tutar' }, { value: 'FIXED', label: 'Yeni fiyat' }]} />
        <Group grow align="flex-start">
          <NumberInput
            label={ruleKind === 'PERCENT' ? 'Değişim (%)' : ruleKind === 'AMOUNT' ? 'Değişim (TL)' : 'Yeni fiyat (TL)'}
            description={ruleKind === 'FIXED' ? 'Seçili ürünlerin hepsi bu fiyata geçer' : 'İndirim için eksi değer girin'}
            value={ruleValue} onChange={changed(setRuleValue)} decimalScale={2} decimalSeparator=","
            thousandSeparator="." allowNegative={ruleKind !== 'FIXED'} hideControls />
          {ruleKind !== 'FIXED' && (
            <Select label="Yuvarlama" description="En yakın kata" data={ROUNDING} value={rounding}
              allowDeselect={false} onChange={(v) => v && changed(setRounding)(v)} />
          )}
        </Group>

        <ErrorAlert error={previewError} />
        {preview && (
          <Stack gap="xs">
            <Alert variant="light" icon={<IconInfoCircle size={18} />}>
              {formatDateTime(preview.effectiveAt)} itibarıyla {preview.items.length} ürünün fiyatı değişecek
              {preview.unchanged > 0 && ` (${preview.unchanged} ürünün fiyatı aynı kaldığı için plana girmiyor)`}.
            </Alert>
            <PriceList items={preview.items} />
          </Stack>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Vazgeç
          </Button>
          <Button variant="light" disabled={!ready} loading={previewing} onClick={() => void runPreview()}>
            Önizle
          </Button>
          <Button disabled={!preview || preview.items.length === 0} loading={save.isPending}
            onClick={() => save.mutate(undefined)}>
            Planı kaydet
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
