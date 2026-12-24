import { useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Chip,
  Group,
  Modal,
  MultiSelect,
  NumberInput,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { IconBuildingStore, IconChartBar, IconKey, IconPencil, IconPlayerPause, IconPlayerPlay, IconPlus, IconTrash } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { formatDate, formatDateTime, formatMoney } from '@shared/format';
import { api, useSession } from '../../session';
import type { CampaignStats, CampaignType, CampaignView, CatalogView } from '../../types';
import { ErrorAlert, ExportButton, LoadingBlock, PageHeader, StatusBadge, json, useSave } from '../../components/common';
import { useBranches } from '../branch/StaffPage';

const KEY = ['campaigns'];

export const CAMPAIGN_TYPE_LABEL: Record<CampaignType, string> = {
  TIME_DISCOUNT: 'Saat/gün indirimi',
  COMBO: 'Kombo menü',
  COUPON: 'Kupon',
};

const DAY_LABELS = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

const FLAG_LABELS: Record<string, string> = {
  SINIR_ASILDI: 'Kullanım sınırı aşıldı',
  KOD_TEKRAR: 'Kod daha önce kullanılmıştı',
  KOD_BILINMIYOR: 'Kod tanınmıyor',
  SURESI_DISINDA: 'Geçerlilik süresi dışında',
  KAMPANYA_KAPALI: 'Kampanya kapalıydı',
  SUBE_DISI: 'Şubede geçerli değildi',
  SUBEDE_DURDURULDU: 'Şubede durdurulmuştu',
};

function minuteText(m: number | null) {
  if (m === null) return '';
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

function parseMinute(text: string, allow1440 = false): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!m) return null;
  const value = Number(m[1]) * 60 + Number(m[2]);
  return Number(m[2]) < 60 && (value < 1440 || (allow1440 && value === 1440)) ? value : null;
}

/** Kampanyanın tek satırlık özeti: indirim, gün ve saat. */
export function describeCampaign(c: CampaignView): string {
  const value = c.discountKind === 'PERCENT' ? `%${c.discountValue}` : formatMoney(c.discountValue);
  const what = c.type === 'COMBO'
    ? `${c.slots.map((s) => s.name).join(' + ')} = ${formatMoney(c.comboPrice)}`
    : c.type === 'COUPON'
      ? `${value} sepet indirimi · ${c.couponMode === 'GENERAL' ? `kod ${c.couponCode}` : 'tek kullanımlık kodlar'}`
      : `${value} (${c.discountKind === 'AMOUNT' ? 'ürün başına' : 'seçenekler dahil'})`;
  const days = c.days.length === 7 ? 'her gün' : c.days.map((d) => DAY_LABELS[d - 1]).join(', ');
  const hours = c.startMinute !== null ? ` ${minuteText(c.startMinute)}–${minuteText(c.endMinute)}` : '';
  const dates = c.startDate || c.endDate
    ? ` · ${c.startDate ? formatDate(c.startDate) : '…'} – ${c.endDate ? formatDate(c.endDate) : '…'}`
    : '';
  return `${what} · ${days}${hours}${dates}`;
}

export function CampaignsPage() {
  const role = useSession((s) => s.user!.role);
  const ownBranch = useSession((s) => s.user!.branchId);
  const canEdit = role === 'COMPANY_MANAGER';
  const [pausesFor, setPausesFor] = useState<CampaignView | null>(null);
  const pauseHere = useSave(
    (c: CampaignView) => api(`/api/campaigns/${c.id}/branches/${ownBranch}/paused`,
      json('POST', { paused: !c.pausedBranchIds.includes(ownBranch!) })),
    { success: 'Kampanyanın bu şubedeki durumu değişti; kasalara bir dakika içinde iner.', invalidate: [KEY] },
  );
  const campaigns = useQuery({ queryKey: KEY, queryFn: () => api<CampaignView[]>('/api/campaigns') });
  const catalog = useQuery({ queryKey: ['catalog'], queryFn: () => api<CatalogView>('/api/catalog') });
  const branches = useBranches();
  const [editing, setEditing] = useState<CampaignView | 'new' | null>(null);
  const [codesFor, setCodesFor] = useState<CampaignView | null>(null);
  const [statsFor, setStatsFor] = useState<CampaignView | null>(null);
  const branchName = new Map((branches.data ?? []).map((b) => [b.id, b.name]));
  const toggle = useSave(
    (c: CampaignView) => api(`/api/campaigns/${c.id}/active`, json('POST', { active: !c.active })),
    { success: 'Kampanya durumu değişti.', invalidate: [KEY] },
  );

  return (
    <Stack gap="lg">
      <PageHeader
        title="Kampanyalar"
        description={canEdit
          ? 'Saat/gün indirimi, kombo menü ve kupon. Kasalar internetsizken de uygular; değişiklik kasalara bir dakika içinde iner.'
          : 'Şubenizde geçerli kampanyalar ve şubenizdeki kullanımları. Kampanyaları firma yöneticisi düzenler.'}
        actions={canEdit && (
          <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')} disabled={!catalog.data}>
            Yeni kampanya
          </Button>
        )}
      />
      <ErrorAlert error={campaigns.error} />
      {campaigns.isPending ? (
        <LoadingBlock />
      ) : (
        <Card withBorder padding={0}>
          <Table.ScrollContainer minWidth={900} type="native">
            <Table verticalSpacing="sm" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Kampanya</Table.Th>
                  <Table.Th>Şubeler</Table.Th>
                  <Table.Th ta="right">Kullanım</Table.Th>
                  <Table.Th ta="right">İndirim</Table.Th>
                  <Table.Th>Durum</Table.Th>
                  <Table.Th />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {campaigns.data?.map((c) => (
                  <Table.Tr key={c.id} opacity={c.active ? 1 : 0.55}>
                    <Table.Td>
                      <Group gap={6}>
                        <Text fw={600}>{c.name}</Text>
                        <Badge variant="light" size="sm" miw="max-content">{CAMPAIGN_TYPE_LABEL[c.type]}</Badge>
                        {c.limitReached && <Badge color="orange" size="sm" miw="max-content">Sınır doldu</Badge>}
                      </Group>
                      <Text size="xs" c="dimmed">{describeCampaign(c)}</Text>
                      {c.couponMode === 'SINGLE_USE' && (
                        <Text size="xs" c="dimmed">{c.codeCount} kod · {c.usedCodeCount} kullanıldı</Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">
                        {c.allBranches ? 'Tüm şubeler' : c.branchIds.map((id) => branchName.get(id) ?? '—').join(', ')}
                      </Text>
                      {canEdit && c.pausedBranchIds.length > 0 && (
                        <Text size="xs" c="orange.8">
                          Durduruldu: {c.pausedBranchIds.map((id) => branchName.get(id) ?? '—').join(', ')}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td ta="right">
                      {c.useCount}
                      {c.couponMode === 'GENERAL' && c.usageLimit !== null ? ` / ${c.usageLimit}` : ''}
                      {c.flaggedCount > 0 && (
                        <Text size="xs" c="red">{c.flaggedCount} kural dışı</Text>
                      )}
                    </Table.Td>
                    <Table.Td ta="right">{formatMoney(c.discountTotal)}</Table.Td>
                    <Table.Td>
                      {canEdit ? (
                        <Switch checked={c.active} onChange={() => toggle.mutate(c)} label={c.active ? 'Açık' : 'Kapalı'} />
                      ) : (
                        <Stack gap={4}>
                          <StatusBadge active={c.active} activeLabel="Açık" inactiveLabel="Kapalı" />
                          {c.pausedBranchIds.includes(ownBranch!) && (
                            <Badge color="orange" variant="light" size="sm" miw="max-content">Bu şubede durduruldu</Badge>
                          )}
                        </Stack>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Group gap={4} wrap="nowrap">
                        <Tooltip label="Kullanım istatistiği">
                          <ActionIcon variant="subtle" onClick={() => setStatsFor(c)} aria-label="İstatistik">
                            <IconChartBar size={16} />
                          </ActionIcon>
                        </Tooltip>
                        {!canEdit && ownBranch && (
                          <Button size="xs" variant="light"
                            color={c.pausedBranchIds.includes(ownBranch) ? 'teal' : 'orange'}
                            leftSection={c.pausedBranchIds.includes(ownBranch) ? <IconPlayerPlay size={14} /> : <IconPlayerPause size={14} />}
                            loading={pauseHere.isPending} onClick={() => pauseHere.mutate(c)}>
                            {c.pausedBranchIds.includes(ownBranch) ? 'Bu şubede aç' : 'Bu şubede durdur'}
                          </Button>
                        )}
                        {canEdit && (
                          <Tooltip label="Şube bazında durdur / aç">
                            <ActionIcon variant="subtle" onClick={() => setPausesFor(c)} aria-label="Şubeler">
                              <IconBuildingStore size={16} />
                            </ActionIcon>
                          </Tooltip>
                        )}
                        {canEdit && c.couponMode === 'SINGLE_USE' && (
                          <Tooltip label="Tek kullanımlık kodlar">
                            <ActionIcon variant="subtle" onClick={() => setCodesFor(c)} aria-label="Kodlar">
                              <IconKey size={16} />
                            </ActionIcon>
                          </Tooltip>
                        )}
                        {canEdit && (
                          <ActionIcon variant="subtle" onClick={() => setEditing(c)} aria-label="Düzenle">
                            <IconPencil size={16} />
                          </ActionIcon>
                        )}
                      </Group>
                    </Table.Td>
                  </Table.Tr>
                ))}
                {campaigns.data?.length === 0 && (
                  <Table.Tr>
                    <Table.Td colSpan={6}>
                      <Text c="dimmed" ta="center" py="md">Henüz kampanya yok.</Text>
                    </Table.Td>
                  </Table.Tr>
                )}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Card>
      )}
      {catalog.data && editing && (
        <CampaignModal key={editing === 'new' ? 'new' : editing.id} campaign={editing} catalog={catalog.data}
          branches={(branches.data ?? []).map((b) => ({ value: b.id, label: b.name }))}
          onClose={() => setEditing(null)} />
      )}
      <CodesModal campaign={codesFor} onClose={() => setCodesFor(null)} />
      <StatsModal campaign={statsFor} onClose={() => setStatsFor(null)} />
      <BranchPauseModal campaign={campaigns.data?.find((c) => c.id === pausesFor?.id) ?? null}
        branches={branches.data ?? []} onClose={() => setPausesFor(null)} />
    </Stack>
  );
}

// ---------------------------------------------------------------- oluşturma / düzenleme

interface SlotForm {
  name: string;
  productIds: string[];
  categoryIds: string[];
}

function CampaignModal({ campaign, catalog, branches, onClose }: {
  campaign: CampaignView | 'new';
  catalog: CatalogView;
  branches: { value: string; label: string }[];
  onClose: () => void;
}) {
  const existing = campaign === 'new' ? null : campaign;
  const [name, setName] = useState(existing?.name ?? '');
  const [type, setType] = useState<CampaignType>(existing?.type ?? 'TIME_DISCOUNT');
  const [allBranches, setAllBranches] = useState(existing?.allBranches ?? true);
  const [branchIds, setBranchIds] = useState<string[]>(existing?.branchIds ?? []);
  const [kind, setKind] = useState<'PERCENT' | 'AMOUNT'>(existing?.discountKind ?? 'PERCENT');
  const [value, setValue] = useState<number | string>(existing?.discountValue ?? 10);
  const [comboPrice, setComboPrice] = useState<number | string>(existing?.comboPrice ?? 0);
  const [slots, setSlots] = useState<SlotForm[]>(existing?.slots.length
    ? existing.slots.map((s) => ({ ...s }))
    : [{ name: '', productIds: [], categoryIds: [] }, { name: '', productIds: [], categoryIds: [] }]);
  const [days, setDays] = useState<string[]>((existing?.days ?? [1, 2, 3, 4, 5, 6, 7]).map(String));
  const [start, setStart] = useState(minuteText(existing?.startMinute ?? null));
  const [end, setEnd] = useState(minuteText(existing?.endMinute ?? null));
  const [startDate, setStartDate] = useState(existing?.startDate ?? '');
  const [endDate, setEndDate] = useState(existing?.endDate ?? '');
  const [couponMode, setCouponMode] = useState<'GENERAL' | 'SINGLE_USE'>(existing?.couponMode ?? 'GENERAL');
  const [couponCode, setCouponCode] = useState(existing?.couponCode ?? '');
  const [usageLimit, setUsageLimit] = useState<number | string>(existing?.usageLimit ?? '');
  const [active, setActive] = useState(existing?.active ?? true);

  const products = catalog.products.filter((p) => p.active).map((p) => ({ value: p.id, label: p.name }));
  const categories = catalog.categories.filter((c) => c.active).map((c) => ({ value: c.id, label: c.name }));
  const hoursProblem = (start || end) && (parseMinute(start) === null || parseMinute(end, true) === null)
    ? 'Saatleri SS:DD biçiminde girin (ör. 14:00 ve 17:00).' : null;

  const save = useSave(
    () => {
      const body = {
        name,
        type,
        active,
        allBranches,
        branchIds: allBranches ? [] : branchIds,
        discountKind: type === 'COMBO' ? null : kind,
        discountValue: type === 'COMBO' ? null : Number(value),
        comboPrice: type === 'COMBO' ? Number(comboPrice) : null,
        slots: type === 'COUPON' ? [] : type === 'TIME_DISCOUNT' ? [{ ...slots[0], name: slots[0].name || 'Ürünler' }] : slots,
        days: days.map(Number).sort(),
        startMinute: start ? parseMinute(start) : null,
        endMinute: end ? parseMinute(end, true) : null,
        startDate: startDate || null,
        endDate: endDate || null,
        couponMode: type === 'COUPON' ? couponMode : null,
        couponCode: type === 'COUPON' && couponMode === 'GENERAL' ? couponCode : null,
        usageLimit: type === 'COUPON' && couponMode === 'GENERAL' && usageLimit !== '' ? Number(usageLimit) : null,
      };
      return existing
        ? api(`/api/campaigns/${existing.id}`, json('PUT', body))
        : api('/api/campaigns', json('POST', body));
    },
    { success: 'Kampanya kaydedildi.', invalidate: [KEY], onDone: onClose },
  );

  const slotEditor = (slot: SlotForm, i: number, single: boolean) => (
    <Card key={i} withBorder padding="sm">
      <Stack gap="xs">
        {!single && (
          <Group justify="space-between">
            <TextInput size="xs" label={`${i + 1}. yuva adı`} placeholder="Ör. Herhangi bir kahve" value={slot.name}
              onChange={(e) => setSlots(slots.map((s, k) => (k === i ? { ...s, name: e.currentTarget.value } : s)))} />
            {slots.length > 2 && (
              <ActionIcon variant="subtle" color="red" onClick={() => setSlots(slots.filter((_, k) => k !== i))}
                aria-label="Yuvayı sil">
                <IconTrash size={16} />
              </ActionIcon>
            )}
          </Group>
        )}
        <MultiSelect label="Kategoriler" data={categories} value={slot.categoryIds} searchable
          onChange={(v) => setSlots(slots.map((s, k) => (k === i ? { ...s, categoryIds: v } : s)))} />
        <MultiSelect label="Ürünler" data={products} value={slot.productIds} searchable
          onChange={(v) => setSlots(slots.map((s, k) => (k === i ? { ...s, productIds: v } : s)))} />
      </Stack>
    </Card>
  );

  return (
    <Modal opened onClose={onClose} size="xl" title={existing ? 'Kampanyayı düzenle' : 'Yeni kampanya'}>
      <Stack>
        <SimpleGrid cols={{ base: 1, sm: 2 }}>
          <TextInput label="Kampanya adı" value={name} onChange={(e) => setName(e.currentTarget.value)} data-autofocus />
          <Stack gap={4}>
            <Text size="sm" fw={500}>Tür</Text>
            <SegmentedControl value={type} onChange={(v) => setType(v as CampaignType)} disabled={!!existing}
              data={Object.entries(CAMPAIGN_TYPE_LABEL).map(([value, label]) => ({ value, label }))} />
          </Stack>
        </SimpleGrid>

        {type === 'TIME_DISCOUNT' && (
          <>
            <Text size="sm" c="dimmed">
              Seçili ürün/kategorilerde, belirlenen gün ve saatlerde otomatik indirim. Bir ürüne birden çok indirim
              uyarsa müşteriye en avantajlısı uygulanır.
            </Text>
            <DiscountFields kind={kind} setKind={setKind} value={value} setValue={setValue} perUnit />
            {slotEditor(slots[0], 0, true)}
          </>
        )}
        {type === 'COMBO' && (
          <>
            <Text size="sm" c="dimmed">
              Her yuvadan bir ürün sepette olunca paket sabit fiyata satılır. Kombo fiyatı ürünlerin taban fiyatını
              kapsar; boy/süt/şurup gibi seçenek farkları ayrıca eklenir.
            </Text>
            <NumberInput label="Kombo fiyatı (KDV dahil)" decimalScale={2} min={0} suffix=" ₺" decimalSeparator=","
              value={comboPrice} onChange={setComboPrice} w={220} />
            {slots.map((s, i) => slotEditor(s, i, false))}
            {slots.length < 6 && (
              <Button variant="light" size="xs" leftSection={<IconPlus size={14} />} w="fit-content"
                onClick={() => setSlots([...slots, { name: '', productIds: [], categoryIds: [] }])}>
                Yuva ekle
              </Button>
            )}
          </>
        )}
        {type === 'COUPON' && (
          <>
            <Stack gap={4}>
              <Text size="sm" fw={500}>Kupon türü</Text>
              <SegmentedControl value={couponMode} onChange={(v) => setCouponMode(v as 'GENERAL' | 'SINGLE_USE')}
                disabled={!!existing}
                data={[{ value: 'GENERAL', label: 'Genel kod' }, { value: 'SINGLE_USE', label: 'Tek kullanımlık kodlar' }]} />
            </Stack>
            {couponMode === 'GENERAL' ? (
              <SimpleGrid cols={{ base: 1, sm: 2 }}>
                <TextInput label="Kod" placeholder="Ör. HOSGELDIN10" value={couponCode}
                  onChange={(e) => setCouponCode(e.currentTarget.value.toUpperCase())} />
                <NumberInput label="Toplam kullanım sınırı" description="Boş: sınırsız. İnternetsiz kasada geçici aşılabilir."
                  min={1} allowDecimal={false} value={usageLimit} onChange={setUsageLimit} />
              </SimpleGrid>
            ) : (
              <Text size="sm" c="dimmed">
                Kaydettikten sonra listedeki anahtar düğmesiyle kod üretip Excel/CSV olarak indirebilirsiniz. Her kod
                bir kez kullanılır; internetsizken aynı kodun iki şubede kullanılması engellenemez, raporda görünür.
              </Text>
            )}
            <DiscountFields kind={kind} setKind={setKind} value={value} setValue={setValue} />
            <Text size="sm" c="dimmed">Kupon, kampanyası olmayan ürünlere uygulanır ve elle indirimle birlikte kullanılamaz.</Text>
          </>
        )}

        <Text fw={600} mt="sm">Geçerlilik</Text>
        <Chip.Group multiple value={days} onChange={setDays}>
          <Group gap="xs">
            {DAY_LABELS.map((d, i) => (
              <Chip key={d} value={String(i + 1)}>{d}</Chip>
            ))}
          </Group>
        </Chip.Group>
        <SimpleGrid cols={{ base: 2, sm: 4 }}>
          <TextInput label="Başlangıç saati" placeholder="14:00" value={start} onChange={(e) => setStart(e.currentTarget.value)} />
          <TextInput label="Bitiş saati (hariç)" placeholder="17:00" value={end} onChange={(e) => setEnd(e.currentTarget.value)} />
          <TextInput type="date" label="İlk gün" value={startDate} onChange={(e) => setStartDate(e.currentTarget.value)} />
          <TextInput type="date" label="Son gün (dahil)" value={endDate} onChange={(e) => setEndDate(e.currentTarget.value)} />
        </SimpleGrid>
        {hoursProblem && <Alert color="yellow" variant="light">{hoursProblem}</Alert>}

        <Text fw={600} mt="sm">Şubeler</Text>
        <Switch label="Tüm şubeler" checked={allBranches} onChange={(e) => setAllBranches(e.currentTarget.checked)} />
        {!allBranches && <MultiSelect data={branches} value={branchIds} onChange={setBranchIds} placeholder="Şube seçin" />}
        <Switch label="Kampanya açık" checked={active} onChange={(e) => setActive(e.currentTarget.checked)} />
        <Button onClick={() => save.mutate(undefined)} loading={save.isPending} disabled={!name.trim() || !!hoursProblem || days.length === 0}>
          Kaydet
        </Button>
      </Stack>
    </Modal>
  );
}

function DiscountFields({ kind, setKind, value, setValue, perUnit }: {
  kind: 'PERCENT' | 'AMOUNT';
  setKind: (k: 'PERCENT' | 'AMOUNT') => void;
  value: number | string;
  setValue: (v: number | string) => void;
  perUnit?: boolean;
}) {
  return (
    <Group align="flex-end">
      <SegmentedControl value={kind} onChange={(v) => setKind(v as 'PERCENT' | 'AMOUNT')}
        data={[{ value: 'PERCENT', label: 'Yüzde' }, { value: 'AMOUNT', label: 'Tutar' }]} />
      <NumberInput label={kind === 'PERCENT' ? 'İndirim yüzdesi' : perUnit ? 'Ürün başına indirim' : 'İndirim tutarı'}
        w={200} min={kind === 'PERCENT' ? 1 : 0.01} max={kind === 'PERCENT' ? 100 : undefined}
        allowDecimal={kind === 'AMOUNT'} decimalScale={2} decimalSeparator=","
        prefix={kind === 'PERCENT' ? '%' : undefined} suffix={kind === 'AMOUNT' ? ' ₺' : undefined}
        value={value} onChange={setValue} />
    </Group>
  );
}

// ---------------------------------------------------------------- tek kullanımlık kodlar

function CodesModal({ campaign, onClose }: { campaign: CampaignView | null; onClose: () => void }) {
  const [count, setCount] = useState<number | string>(100);
  const [prefix, setPrefix] = useState('');
  const generate = useSave(
    () => api<CampaignView>(`/api/campaigns/${campaign!.id}/codes`, json('POST', { count: Number(count), prefix })),
    { success: 'Kodlar üretildi; kasalara bir dakika içinde iner.', invalidate: [KEY], onDone: onClose },
  );
  return (
    <Modal opened={!!campaign} onClose={onClose} title={campaign ? `${campaign.name} · kodlar` : ''}>
      {campaign && (
        <Stack>
          <Text size="sm">
            {campaign.codeCount} kod üretildi, {campaign.usedCodeCount} tanesi kullanıldı.
          </Text>
          <Group>
            <ExportButton path={`/api/campaigns/${campaign.id}/codes/export?format=xlsx`} filename="kupon-kodlari.xlsx"
              label="Excel" disabled={campaign.codeCount === 0} />
            <ExportButton path={`/api/campaigns/${campaign.id}/codes/export?format=csv`} filename="kupon-kodlari.csv"
              label="CSV" disabled={campaign.codeCount === 0} />
          </Group>
          <SimpleGrid cols={2}>
            <NumberInput label="Yeni kod sayısı" min={1} max={5000} allowDecimal={false} value={count} onChange={setCount} />
            <TextInput label="Ön ek (isteğe bağlı)" placeholder="YAZ" maxLength={10} value={prefix}
              onChange={(e) => setPrefix(e.currentTarget.value.toUpperCase())} />
          </SimpleGrid>
          <Button onClick={() => generate.mutate(undefined)} loading={generate.isPending}>
            Kod üret
          </Button>
        </Stack>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- istatistik

function StatsModal({ campaign, onClose }: { campaign: CampaignView | null; onClose: () => void }) {
  const stats = useQuery({
    queryKey: ['campaign-stats', campaign?.id],
    queryFn: () => api<CampaignStats>(`/api/campaigns/${campaign!.id}/stats`),
    enabled: !!campaign,
  });
  return (
    <Modal opened={!!campaign} onClose={onClose} size="xl" title={campaign ? `${campaign.name} · kullanım` : ''}>
      <ErrorAlert error={stats.error} />
      {stats.isPending ? (
        <LoadingBlock />
      ) : stats.data && (
        <Stack>
          <Group>
            <Text>Kullanım: <b>{stats.data.useCount}</b></Text>
            <Text>Toplam indirim: <b>{formatMoney(stats.data.discount)}</b></Text>
          </Group>
          <Table>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Şube</Table.Th>
                <Table.Th ta="right">Kullanım</Table.Th>
                <Table.Th ta="right">İndirim</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {stats.data.branches.map((b) => (
                <Table.Tr key={b.branchId}>
                  <Table.Td>{b.branchName}</Table.Td>
                  <Table.Td ta="right">{b.useCount}</Table.Td>
                  <Table.Td ta="right">{formatMoney(b.discount)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
          {stats.data.flagged.length > 0 && (
            <>
              <Text fw={600} c="red">Kural dışı kullanımlar (satış kabul edildi)</Text>
              <Table>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>Fiş</Table.Th>
                    <Table.Th>Şube</Table.Th>
                    <Table.Th>Zaman</Table.Th>
                    <Table.Th>Kod</Table.Th>
                    <Table.Th>Sebep</Table.Th>
                    <Table.Th ta="right">İndirim</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {stats.data.flagged.map((f) => (
                    <Table.Tr key={f.saleId}>
                      <Table.Td>{f.receiptNo}</Table.Td>
                      <Table.Td>{f.branchName}</Table.Td>
                      <Table.Td>{formatDateTime(f.occurredAt)}</Table.Td>
                      <Table.Td>{f.couponCode ?? '—'}</Table.Td>
                      <Table.Td>{f.flags.map((x) => FLAG_LABELS[x] ?? x).join(', ')}</Table.Td>
                      <Table.Td ta="right">{formatMoney(f.discount)}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </>
          )}
        </Stack>
      )}
    </Modal>
  );
}

// ---------------------------------------------------------------- şube bazında durdurma (firma yöneticisi)

/** Kampanyayı tek tek şubelerde durdurur / açar; tanım ve diğer şubeler değişmez. */
function BranchPauseModal({ campaign, branches, onClose }: {
  campaign: CampaignView | null;
  branches: { id: string; name: string }[];
  onClose: () => void;
}) {
  const toggle = useSave(
    ({ branchId, paused }: { branchId: string; paused: boolean }) =>
      api(`/api/campaigns/${campaign!.id}/branches/${branchId}/paused`, json('POST', { paused })),
    { success: 'Şubedeki durum değişti.', invalidate: [KEY] },
  );
  const applicable = campaign
    ? branches.filter((b) => campaign.allBranches || campaign.branchIds.includes(b.id))
    : [];
  return (
    <Modal opened={!!campaign} onClose={onClose} title={campaign ? `${campaign.name} · şubeler` : ''}>
      <Stack>
        <Text size="sm" c="dimmed">
          Durdurulan şubenin kasasına kampanya inmez; diğer şubeler ve kampanya tanımı değişmez. Şube yöneticisi de kendi
          şubesinde durdurup açabilir.
        </Text>
        {applicable.map((b) => (
          <Switch key={b.id} label={b.name} checked={!campaign!.pausedBranchIds.includes(b.id)}
            disabled={toggle.isPending}
            onChange={(e) => toggle.mutate({ branchId: b.id, paused: !e.currentTarget.checked })} />
        ))}
      </Stack>
    </Modal>
  );
}
