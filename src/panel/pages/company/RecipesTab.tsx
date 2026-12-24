import { useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  NumberInput,
  SegmentedControl,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { formatQuantity, formatSignedQuantity } from '@shared/format';
import { api } from '../../session';
import type { CatalogView, RecipeLine, RecipesView, StockItem } from '../../types';
import { ErrorAlert, LoadingBlock, json, useSave } from '../../components/common';

/** Düzenlenen reçete: ürün (miktar pozitif) veya seçenek (eksi olabilir). */
interface Target {
  kind: 'products' | 'options';
  id: string;
  title: string;
  lines: RecipeLine[];
}

const EMPTY: RecipeLine[] = [];

/** Firma yöneticisi: ürün reçeteleri ve seçeneklerin stok etkisi. */
export function RecipesTab() {
  const catalog = useQuery({ queryKey: ['catalog'], queryFn: () => api<CatalogView>('/api/catalog') });
  const items = useQuery({ queryKey: ['stock-items'], queryFn: () => api<StockItem[]>('/api/stock-items') });
  const recipes = useQuery({ queryKey: ['recipes'], queryFn: () => api<RecipesView>('/api/recipes') });
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState<Target | null>(null);

  if (catalog.isPending || items.isPending || recipes.isPending) return <LoadingBlock />;
  const error = catalog.error ?? items.error ?? recipes.error;
  if (error || !catalog.data || !items.data || !recipes.data) return <ErrorAlert error={error} />;

  const productLines = new Map(recipes.data.products.map((r) => [r.productId, r.lines]));
  const optionLines = new Map(recipes.data.options.map((r) => [r.optionItemId, r.lines]));
  const onSale = catalog.data.products.filter((p) => p.active);
  const missing = onSale.filter((p) => !productLines.has(p.id)).length;
  const categories = catalog.data.categories
    .map((c) => ({
      ...c,
      products: catalog.data.products.filter((p) => p.categoryId === c.id && (filter === 'all' || (p.active && !productLines.has(p.id)))),
    }))
    .filter((c) => c.products.length > 0);

  return (
    <Stack>
      <Text size="sm" c="dimmed">
        Satış merkeze ulaştığında ürünün reçetesindeki miktarlar şubenin stoğundan düşer (ikram ve indirimli satışlar
        dahil). Miktarlar 1 adet ürün için, stok kaleminin biriminde girilir: ör. 18 gram çekirdek için 0,018 kg.
      </Text>
      {items.data.length === 0 && (
        <Alert variant="light">Reçete girmeden önce "Stok kalemleri" sekmesinden kalem ekleyin (ör. Süt, Espresso çekirdeği).</Alert>
      )}
      <Group justify="space-between">
        <Text size="sm">
          Satıştaki {onSale.length} üründen <b>{onSale.length - missing}</b> tanesinin reçetesi var.
          {missing > 0 && <Text span c="orange.8"> {missing} üründe reçete yok; bu ürünler satılınca stok düşmez.</Text>}
        </Text>
        <SegmentedControl size="xs" value={filter} onChange={setFilter}
          data={[{ value: 'all', label: 'Tüm ürünler' }, { value: 'missing', label: `Reçetesiz (${missing})` }]} />
      </Group>

      {categories.length === 0 && (
        <Text c="dimmed" size="sm" ta="center" py="md">
          {filter === 'missing' ? 'Satıştaki tüm ürünlerin reçetesi var.' : 'Menüde henüz ürün yok.'}
        </Text>
      )}
      {categories.map((c) => (
        <Card key={c.id} withBorder padding={0}>
          <Text fw={600} px="md" pt="sm" pb={4}>
            {c.name}
          </Text>
          <Table highlightOnHover verticalSpacing={6}>
            <Table.Tbody>
              {c.products.map((p) => {
                const lines = productLines.get(p.id) ?? EMPTY;
                return (
                  <Table.Tr key={p.id} style={{ cursor: 'pointer' }} opacity={p.active ? 1 : 0.55}
                    onClick={() => setEditing({ kind: 'products', id: p.id, title: p.name, lines })}>
                    <Table.Td w="30%" fw={500}>
                      {p.name}
                    </Table.Td>
                    <Table.Td>
                      {lines.length > 0 ? (
                        <Text size="sm">{lines.map((l) => `${l.name} ${formatQuantity(l.quantity)} ${l.unit}`).join(' · ')}</Text>
                      ) : (
                        <Badge variant="light" color={p.active ? 'orange' : 'gray'}>
                          Reçete yok
                        </Badge>
                      )}
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
          </Table>
        </Card>
      ))}

      <Title order={4} mt="md">
        Seçeneklerin stok etkisi
      </Title>
      <Text size="sm" c="dimmed">
        Seçenek seçildiğinde ürün başına eklenen (+) veya düşülen (−) miktar. Ör. Yulaf sütü: Süt −0,2 lt, Yulaf sütü
        +0,2 lt. Etki, seçeneğin bağlı olduğu tüm ürünlerde aynıdır; bir kalem bir satırda sıfırın altına düşmez.
      </Text>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
        {catalog.data.optionGroups.map((g) => (
          <Card key={g.id} withBorder padding="sm" opacity={g.active ? 1 : 0.55}>
            <Text fw={600} mb={4}>
              {g.name}
            </Text>
            <Stack gap={2}>
              {g.items.map((i) => {
                const lines = optionLines.get(i.id) ?? EMPTY;
                return (
                  <Group key={i.id} justify="space-between" wrap="nowrap" gap="xs" style={{ cursor: 'pointer' }}
                    onClick={() => setEditing({ kind: 'options', id: i.id, title: `${g.name}: ${i.name}`, lines })}>
                    <Text size="sm">{i.name}</Text>
                    <Text size="xs" c={lines.length ? undefined : 'dimmed'} ta="right">
                      {lines.length
                        ? lines.map((l) => `${l.name} ${formatSignedQuantity(l.quantity)} ${l.unit}`).join(' · ')
                        : 'Etkisi yok'}
                    </Text>
                  </Group>
                );
              })}
            </Stack>
          </Card>
        ))}
      </SimpleGrid>
      {catalog.data.optionGroups.length === 0 && (
        <Text c="dimmed" size="sm">
          Menüde seçenek grubu yok.
        </Text>
      )}

      <RecipeModal key={editing ? `${editing.kind}-${editing.id}` : 'kapali'} target={editing} stockItems={items.data}
        onClose={() => setEditing(null)} />
    </Stack>
  );
}

interface Row {
  key: number;
  stockItemId: string | null;
  quantity: number | string;
}

function RecipeModal({ target, stockItems, onClose }: { target: Target | null; stockItems: StockItem[]; onClose: () => void }) {
  const [rows, setRows] = useState<Row[]>(() =>
    target?.lines.length
      ? target.lines.map((l, i) => ({ key: i, stockItemId: l.stockItemId, quantity: l.quantity }))
      : [{ key: 0, stockItemId: null, quantity: '' }],
  );
  const option = target?.kind === 'options';
  const save = useSave(
    () => api(`/api/recipes/${target!.kind}/${target!.id}`, json('PUT', {
      lines: rows.filter((r) => r.stockItemId).map((r) => ({ stockItemId: r.stockItemId, quantity: Number(r.quantity) })),
    })),
    { success: 'Reçete kaydedildi.', invalidate: [['recipes']], onDone: onClose },
  );
  const filled = rows.filter((r) => r.stockItemId);
  // Yarım yazılmış sayı ("0,", "-") da eksik sayılır
  const incomplete = filled.some((r) => r.quantity === '' || !Number(r.quantity));
  const unitOf = (id: string | null) => stockItems.find((i) => i.id === id)?.unit ?? '';
  const update = (key: number, patch: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  return (
    <Modal opened={target !== null} onClose={onClose} size="lg"
      title={target ? `${option ? 'Seçenek etkisi' : 'Reçete'}: ${target.title}` : ''}>
      <Stack>
        <Text size="sm" c="dimmed">
          {option
            ? 'Ürün başına eklenen miktar (+) veya düşülen miktar (−). Yerine geçme için iki satır girin: biri eksi, biri artı.'
            : '1 adet ürün satıldığında harcanan miktar.'}
        </Text>
        {rows.map((r) => (
          <Group key={r.key} gap="xs" wrap="nowrap" align="flex-end">
            <Select placeholder="Stok kalemi" searchable style={{ flex: 1 }} value={r.stockItemId}
              onChange={(v) => update(r.key, { stockItemId: v })} nothingFoundMessage="Kalem bulunamadı"
              data={stockItems
                .filter((i) => (i.active || i.id === r.stockItemId) && !rows.some((o) => o.key !== r.key && o.stockItemId === i.id))
                .map((i) => ({ value: i.id, label: `${i.name} (${i.unit})` }))} />
            <NumberInput w={130} placeholder="Miktar" decimalScale={3} decimalSeparator="," thousandSeparator="."
              allowNegative={option} hideControls value={r.quantity} rightSection={<Text size="xs" c="dimmed">{unitOf(r.stockItemId)}</Text>}
              rightSectionWidth={44} onChange={(v) => update(r.key, { quantity: v })} />
            <ActionIcon variant="subtle" color="red" mb={4} aria-label="Satırı sil"
              onClick={() => setRows(rows.filter((o) => o.key !== r.key))}>
              <IconTrash size={16} />
            </ActionIcon>
          </Group>
        ))}
        <Group justify="space-between">
          <Button variant="light" size="xs" leftSection={<IconPlus size={14} />}
            onClick={() => setRows([...rows, { key: Math.max(-1, ...rows.map((o) => o.key)) + 1, stockItemId: null, quantity: '' }])}>
            Kalem ekle
          </Button>
          {filled.length === 0 && (
            <Text size="xs" c="orange.8">
              {option ? 'Kaydedilirse seçeneğin stok etkisi kalkar.' : 'Kaydedilirse ürünün reçetesi kalkar; satışta stok düşmez.'}
            </Text>
          )}
        </Group>
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Vazgeç
          </Button>
          <Button loading={save.isPending} disabled={incomplete} title={incomplete ? 'Her kalem için sıfırdan farklı miktar girin' : undefined}
            onClick={() => save.mutate(undefined)}>
            Kaydet
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
