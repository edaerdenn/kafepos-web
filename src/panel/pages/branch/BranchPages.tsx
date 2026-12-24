import { useEffect, useMemo, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  List,
  Modal,
  NumberInput,
  Select,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Text,
  Tooltip,
} from '@mantine/core';
import { IconCheck, IconDeviceDesktop, IconInfoCircle, IconTrash } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { formatDate, formatDateTime, formatMoney } from '@shared/format';
import { api, useSession } from '../../session';
import type { BranchProductView, SaleView, TerminalView } from '../../types';
import { ErrorAlert, LicenseBadge, LoadingBlock, PageHeader, StatusBadge, json, useSave } from '../../components/common';
import { useBranches } from './StaffPage';
import { UpdateStateBadge } from '../../components/UpdateStateBadge';

/** Rotadaki şube kimliği (firma yöneticisi) ya da kullanıcının kendi şubesi (şube yöneticisi). */
export function useBranchId(): string | null {
  const { branchId } = useParams();
  const me = useSession((s) => s.user)!;
  return branchId ?? me.branchId;
}

export function useBranchName(id: string | null) {
  const branches = useBranches();
  return branches.data?.find((b) => b.id === id)?.name;
}

// ---------------------------------------------------------------- şubeler (firma yöneticisi)

export function BranchesPage() {
  const branches = useBranches();
  return (
    <Stack gap="lg">
      <PageHeader title="Şubeler" description="Lisans süreleri ve kasa sınırları admin tarafından belirlenir." />
      <ErrorAlert error={branches.error} />
      {branches.isPending ? (
        <LoadingBlock />
      ) : (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
          {branches.data?.map((b) => (
            <Card key={b.id} withBorder padding="lg">
              <Group justify="space-between" mb={4}>
                <Text fw={600}>{b.name}</Text>
                {b.status === 'ACTIVE' ? <LicenseBadge daysLeft={b.licenseDaysLeft} /> : <Badge color="red">Askıda</Badge>}
              </Group>
              <Text size="sm" c="dimmed">
                Lisans: {formatDate(b.licenseEnd)} tarihine kadar
              </Text>
              <Text size="sm" c="dimmed" mb="md">
                Kasa: {b.activeTerminals} / {b.maxTerminals}
              </Text>
              <Group gap="xs">
                <Button size="xs" variant="light" component={Link} to={`/subeler/${b.id}/gun-sonu`}>
                  Gün sonu
                </Button>
                <Button size="xs" variant="light" component={Link} to={`/subeler/${b.id}/vardiya`}>
                  Vardiya
                </Button>
                <Button size="xs" variant="light" component={Link} to={`/subeler/${b.id}/tedarik`}>
                  Stok ve sipariş
                </Button>
                <Button size="xs" variant="subtle" component={Link} to={`/subeler/${b.id}/fiyatlar`}>
                  Şube fiyatları
                </Button>
                <Button size="xs" variant="subtle" component={Link} to={`/subeler/${b.id}/kasalar`}>
                  Kasalar
                </Button>
                <Button size="xs" variant="subtle" component={Link} to={`/personel?sube=${b.id}`}>
                  Personel
                </Button>
              </Group>
            </Card>
          ))}
        </SimpleGrid>
      )}
    </Stack>
  );
}

// ---------------------------------------------------------------- şube fiyatları

export function BranchPricesPage() {
  const branchId = useBranchId();
  const branchName = useBranchName(branchId);
  const key = ['branch-products', branchId];
  const products = useQuery({
    queryKey: key,
    queryFn: () => api<BranchProductView[]>(`/api/branches/${branchId}/products`),
    enabled: !!branchId,
  });
  const grouped = useMemo(() => {
    const map = new Map<string, BranchProductView[]>();
    products.data?.forEach((p) => map.set(p.categoryName, [...(map.get(p.categoryName) ?? []), p]));
    return [...map.entries()];
  }, [products.data]);

  return (
    <Stack gap="lg">
      <PageHeader
        title={`Şube fiyatları${branchName ? `: ${branchName}` : ''}`}
        description="Boş bırakılan ürünler firma fiyatıyla satılır. Satışa kapatılan ürün bu şubenin kasalarında görünmez."
      />
      <ErrorAlert error={products.error} />
      {products.isPending ? (
        <LoadingBlock />
      ) : (
        grouped.map(([category, items]) => (
          <Card key={category} withBorder padding={0}>
            <Text fw={600} px="md" pt="sm">
              {category}
            </Text>
            <Table verticalSpacing="xs">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Ürün</Table.Th>
                  <Table.Th ta="right">Firma fiyatı</Table.Th>
                  <Table.Th w={180}>Şube fiyatı</Table.Th>
                  <Table.Th>Satışta</Table.Th>
                  <Table.Th w={60} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {items.map((p) => (
                  <PriceRow key={p.productId} branchId={branchId!} product={p} invalidate={key} />
                ))}
              </Table.Tbody>
            </Table>
          </Card>
        ))
      )}
    </Stack>
  );
}

function PriceRow({ branchId, product, invalidate }: { branchId: string; product: BranchProductView; invalidate: unknown[] }) {
  const [price, setPrice] = useState<number | string>(product.priceOverride ?? '');
  const [available, setAvailable] = useState(product.available);
  useEffect(() => {
    setPrice(product.priceOverride ?? '');
    setAvailable(product.available);
  }, [product.priceOverride, product.available]);

  const dirty = String(price) !== String(product.priceOverride ?? '') || available !== product.available;
  const save = useSave(
    () =>
      api(`/api/branches/${branchId}/products/${product.productId}`, json('PUT', {
        priceOverride: price === '' ? null : Number(price),
        available,
      })),
    { success: `${product.productName} güncellendi.`, invalidate: [invalidate] },
  );

  return (
    <Table.Tr opacity={available ? 1 : 0.55}>
      <Table.Td fw={500}>{product.productName}</Table.Td>
      <Table.Td ta="right" c="dimmed">
        {formatMoney(product.basePrice)}
      </Table.Td>
      <Table.Td>
        <NumberInput size="xs" placeholder="Firma fiyatı" value={price} onChange={setPrice} decimalScale={2}
          fixedDecimalScale decimalSeparator="," thousandSeparator="." suffix=" ₺" min={0} hideControls />
      </Table.Td>
      <Table.Td>
        <Switch checked={available} onChange={(e) => setAvailable(e.currentTarget.checked)} aria-label="Satışta" />
      </Table.Td>
      <Table.Td>
        {dirty && (
          <Tooltip label="Kaydet">
            <ActionIcon onClick={() => save.mutate(undefined)} loading={save.isPending} aria-label="Kaydet">
              <IconCheck size={16} />
            </ActionIcon>
          </Tooltip>
        )}
      </Table.Td>
    </Table.Tr>
  );
}

// ---------------------------------------------------------------- kasalar

export function TerminalsPage() {
  const branchId = useBranchId();
  const branchName = useBranchName(branchId);
  const key = ['terminals', branchId];
  const terminals = useQuery({
    queryKey: key,
    queryFn: () => api<TerminalView[]>(`/api/branches/${branchId}/terminals`),
    enabled: !!branchId,
    refetchInterval: 30_000,
  });
  const [removing, setRemoving] = useState<TerminalView | null>(null);
  const remove = useSave((t: TerminalView) => api(`/api/terminals/${t.id}/deactivate`, json('POST', {})), {
    success: 'Kasa kaldırıldı.',
    invalidate: [key, ['branches']],
    onDone: () => setRemoving(null),
  });

  return (
    <Stack gap="lg">
      <PageHeader title={`Kasalar${branchName ? `: ${branchName}` : ''}`}
        description="Şubeye eşlenmiş kasa bilgisayarları ve son bağlantı zamanları." />
      <Alert variant="light" icon={<IconInfoCircle size={18} />} title="Yeni kasa nasıl eşlenir?">
        <List size="sm" spacing={2}>
          <List.Item>Kasa bilgisayarında Kasa Servisi'ni çalıştırın ve satış ekranını açın.</List.Item>
          <List.Item>"Bu kasa henüz eşlenmedi" ekranında şube yöneticisi kullanıcı adı ve parolasını girin.</List.Item>
          <List.Item>Menü ve personel kasaya iner; bundan sonra kasa internetsiz de çalışır.</List.Item>
        </List>
      </Alert>
      <ErrorAlert error={terminals.error} />
      <Card withBorder padding={0}>
        {terminals.isPending ? (
          <LoadingBlock />
        ) : (
          <Table verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>No</Table.Th>
                <Table.Th>Kasa</Table.Th>
                <Table.Th>Son bağlantı</Table.Th>
                <Table.Th>Sürüm</Table.Th>
                <Table.Th>Güncelleme</Table.Th>
                <Table.Th>Durum</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {terminals.data?.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={7}>
                    <Text c="dimmed" ta="center" py="md">
                      Henüz eşlenmiş kasa yok.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {terminals.data?.map((t) => (
                <Table.Tr key={t.id} opacity={t.active ? 1 : 0.55}>
                  <Table.Td>K{t.code}</Table.Td>
                  <Table.Td>
                    <Group gap="xs">
                      <IconDeviceDesktop size={16} />
                      <Text fw={500}>{t.name}</Text>
                    </Group>
                  </Table.Td>
                  <Table.Td>{formatDateTime(t.lastSyncAt)}</Table.Td>
                  <Table.Td c="dimmed">{t.appVersion ?? '—'}</Table.Td>
                  <Table.Td>{t.active ? <UpdateStateBadge state={t} /> : '—'}</Table.Td>
                  <Table.Td>
                    <StatusBadge active={t.active} inactiveLabel="Kaldırıldı" />
                  </Table.Td>
                  <Table.Td>
                    {t.active && (
                      <Tooltip label="Kasayı kaldır">
                        <ActionIcon variant="subtle" color="red" onClick={() => setRemoving(t)} aria-label="Kasayı kaldır">
                          <IconTrash size={16} />
                        </ActionIcon>
                      </Tooltip>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>
      <Modal opened={removing !== null} onClose={() => setRemoving(null)} title="Kasayı kaldır">
        <Stack>
          <Text size="sm">
            <b>{removing?.name}</b> kasası kaldırılacak. O bilgisayar bir sonraki bağlantısında satışı durdurur ve
            yeniden eşlenmesi gerekir. Kasada gönderilmemiş satış varsa önce gönderilmesini bekleyin.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setRemoving(null)}>
              Vazgeç
            </Button>
            <Button color="red" loading={remove.isPending} onClick={() => removing && remove.mutate(removing)}>
              Kaldır
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}

// ---------------------------------------------------------------- satışlar

const METHOD_LABEL: Record<string, string> = { CASH: 'Nakit', CARD: 'Kart' };

export function SalesPage() {
  const me = useSession((s) => s.user)!;
  const isCompany = me.role === 'COMPANY_MANAGER';
  const branches = useBranches();
  const [branch, setBranch] = useState<string | null>(null);
  const sales = useQuery({
    queryKey: ['sales', branch],
    queryFn: () => api<SaleView[]>(`/api/sales${branch ? `?branchId=${branch}` : ''}`),
    refetchInterval: 15_000,
  });

  return (
    <Stack gap="lg">
      <PageHeader title="Son satışlar"
        description="Kasalardan merkeze ulaşmış son 50 satış. İnternetsiz yapılan satışlar bağlantı gelince burada görünür."
        actions={isCompany && (
          <Select w={240} placeholder="Tüm şubeler" clearable value={branch} onChange={setBranch}
            data={branches.data?.map((b) => ({ value: b.id, label: b.name })) ?? []} />
        )} />
      <ErrorAlert error={sales.error} />
      <Card withBorder padding={0}>
        {sales.isPending ? (
          <LoadingBlock />
        ) : (
          <Table verticalSpacing="sm" striped>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Zaman</Table.Th>
                <Table.Th>Fiş</Table.Th>
                {isCompany && <Table.Th>Şube</Table.Th>}
                <Table.Th>Barista</Table.Th>
                <Table.Th>Ürünler</Table.Th>
                <Table.Th>Ödeme</Table.Th>
                <Table.Th ta="right">Tutar</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {sales.data?.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={7}>
                    <Text c="dimmed" ta="center" py="md">
                      Henüz satış yok.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {sales.data?.map((s) => (
                <Table.Tr key={s.id}>
                  <Table.Td>
                    <Text size="sm" style={{ whiteSpace: 'nowrap' }}>
                      {formatDateTime(s.occurredAt)}
                    </Text>
                    {new Date(s.receivedAt).getTime() - new Date(s.occurredAt).getTime() > 120_000 && (
                      <Tooltip label={`Merkeze ulaştı: ${formatDateTime(s.receivedAt)}`}>
                        <Badge size="xs" color="orange" variant="light">
                          Çevrimdışı satış
                        </Badge>
                      </Tooltip>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Text size="sm">{s.receiptNo}</Text>
                    <Text size="xs" c="dimmed">
                      {s.terminalName}
                    </Text>
                    {s.fiscalReceiptNo && (
                      <Text size="xs" c="dimmed">
                        ÖKC: {s.fiscalReceiptNo}
                      </Text>
                    )}
                  </Table.Td>
                  {isCompany && <Table.Td>{s.branchName}</Table.Td>}
                  <Table.Td>{s.userName}</Table.Td>
                  <Table.Td>
                    {s.lines.map((l, i) => (
                      <Text key={i} size="sm">
                        {l.quantity} × {l.productName}
                        {l.options.length > 0 && (
                          <Text span size="xs" c="dimmed">
                            {' '}({l.options.join(', ')})
                          </Text>
                        )}
                      </Text>
                    ))}
                  </Table.Td>
                  <Table.Td>{s.paymentMethods.map((m) => METHOD_LABEL[m] ?? m).join(' + ')}</Table.Td>
                  <Table.Td ta="right" fw={600}>
                    {formatMoney(s.total)}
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
