import { useMemo, useState } from 'react';
import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  MultiSelect,
  NumberInput,
  Select,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Switch,
  Table,
  Tabs,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { IconPencil, IconPlus, IconStarFilled, IconTrash } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { formatMoney } from '@shared/format';
import { api } from '../../session';
import type { CatalogView, CategoryView, OptionGroupView, ProductView } from '../../types';
import { ErrorAlert, LoadingBlock, PageHeader, StatusBadge, json, useSave } from '../../components/common';

const CATALOG_KEY = ['catalog'];

const moneyProps = {
  decimalScale: 2,
  fixedDecimalScale: true,
  decimalSeparator: ',',
  thousandSeparator: '.',
  suffix: ' ₺',
  min: 0,
  hideControls: true,
} as const;

export function MenuPage() {
  const catalog = useQuery({ queryKey: CATALOG_KEY, queryFn: () => api<CatalogView>('/api/catalog') });

  return (
    <Stack gap="lg">
      <PageHeader
        title="Menü ve ürünler"
        description="Firmanın tüm şubelerinde geçerli merkezi menü. Değişiklikler kasalara bir dakika içinde iner."
      />
      <ErrorAlert error={catalog.error} />
      {catalog.isPending ? (
        <LoadingBlock />
      ) : catalog.data ? (
        <Tabs defaultValue="products" keepMounted={false}>
          <Tabs.List>
            <Tabs.Tab value="products">Ürünler ({catalog.data.products.length})</Tabs.Tab>
            <Tabs.Tab value="options">Seçenek grupları ({catalog.data.optionGroups.length})</Tabs.Tab>
            <Tabs.Tab value="categories">Kategoriler ({catalog.data.categories.length})</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="products" pt="md">
            <ProductsTab catalog={catalog.data} />
          </Tabs.Panel>
          <Tabs.Panel value="options" pt="md">
            <OptionGroupsTab groups={catalog.data.optionGroups} />
          </Tabs.Panel>
          <Tabs.Panel value="categories" pt="md">
            <CategoriesTab categories={catalog.data.categories} />
          </Tabs.Panel>
        </Tabs>
      ) : null}
    </Stack>
  );
}

// ---------------------------------------------------------------- ürünler

function ProductsTab({ catalog }: { catalog: CatalogView }) {
  const [categoryFilter, setCategoryFilter] = useState<string | null>(null);
  const [editing, setEditing] = useState<ProductView | 'new' | null>(null);
  const categoryName = useMemo(() => new Map(catalog.categories.map((c) => [c.id, c.name])), [catalog.categories]);
  const groupName = useMemo(() => new Map(catalog.optionGroups.map((g) => [g.id, g.name])), [catalog.optionGroups]);
  const products = catalog.products.filter((p) => !categoryFilter || p.categoryId === categoryFilter);

  return (
    <Stack>
      <Group justify="space-between">
        <Select
          placeholder="Tüm kategoriler"
          clearable
          w={240}
          data={catalog.categories.map((c) => ({ value: c.id, label: c.name }))}
          value={categoryFilter}
          onChange={setCategoryFilter}
        />
        <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}
          disabled={catalog.categories.length === 0}>
          Yeni ürün
        </Button>
      </Group>
      {catalog.categories.length === 0 && (
        <Text c="dimmed" size="sm">
          Ürün eklemeden önce "Kategoriler" sekmesinden en az bir kategori oluşturun.
        </Text>
      )}
      <Card withBorder padding={0}>
        <Table highlightOnHover verticalSpacing="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Ürün</Table.Th>
              <Table.Th>Kategori</Table.Th>
              <Table.Th ta="right">Fiyat</Table.Th>
              <Table.Th>KDV</Table.Th>
              <Table.Th>Seçenekler</Table.Th>
              <Table.Th>Durum</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {products.map((p) => (
              <Table.Tr key={p.id} opacity={p.active ? 1 : 0.55}>
                <Table.Td>
                  <Group gap={6} wrap="nowrap">
                    <Text fw={500}>{p.name}</Text>
                    {p.featured && (
                      <Tooltip label="Öne çıkan: satış verisi yokken çok satanlarda gösterilir">
                        <IconStarFilled size={14} color="var(--mantine-color-yellow-6)" />
                      </Tooltip>
                    )}
                  </Group>
                </Table.Td>
                <Table.Td>{categoryName.get(p.categoryId)}</Table.Td>
                <Table.Td ta="right" fw={600}>
                  {formatMoney(p.basePrice)}
                </Table.Td>
                <Table.Td>%{p.vatRate}</Table.Td>
                <Table.Td>
                  <Group gap={4}>
                    {p.optionGroupIds.map((id) => (
                      <Badge key={id} variant="light" color="gray" size="sm">
                        {groupName.get(id)}
                      </Badge>
                    ))}
                  </Group>
                </Table.Td>
                <Table.Td>
                  <StatusBadge active={p.active} activeLabel="Satışta" inactiveLabel="Kapalı" />
                </Table.Td>
                <Table.Td>
                  <ActionIcon variant="subtle" onClick={() => setEditing(p)} aria-label="Düzenle">
                    <IconPencil size={16} />
                  </ActionIcon>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
      <ProductModal key={editing === 'new' ? 'new' : (editing?.id ?? 'kapali')} product={editing} catalog={catalog}
        onClose={() => setEditing(null)} />
    </Stack>
  );
}

function ProductModal({ product, catalog, onClose }: {
  product: ProductView | 'new' | null;
  catalog: CatalogView;
  onClose: () => void;
}) {
  const existing = product && product !== 'new' ? product : null;
  const form = useForm({
    initialValues: {
      name: existing?.name ?? '',
      categoryId: existing?.categoryId ?? catalog.categories[0]?.id ?? '',
      basePrice: existing?.basePrice ?? (0 as number | string),
      vatRate: String(existing?.vatRate ?? 10),
      featured: existing?.featured ?? false,
      sortOrder: existing?.sortOrder ?? catalog.products.length,
      active: existing?.active ?? true,
      optionGroupIds: existing?.optionGroupIds ?? [],
    },
    validate: {
      name: (v) => (v.trim() ? null : 'Ürün adı gerekli.'),
      categoryId: (v) => (v ? null : 'Kategori seçin.'),
      basePrice: (v) => (Number(v) >= 0 ? null : 'Geçerli bir fiyat girin.'),
    },
  });
  const save = useSave(
    (v: typeof form.values) => {
      const body = { ...v, basePrice: Number(v.basePrice), vatRate: Number(v.vatRate) };
      return existing
        ? api(`/api/catalog/products/${existing.id}`, json('PUT', body))
        : api('/api/catalog/products', json('POST', body));
    },
    { success: 'Ürün kaydedildi.', invalidate: [CATALOG_KEY], onDone: onClose },
  );

  return (
    <Modal opened={product !== null} onClose={onClose} title={existing ? 'Ürünü düzenle' : 'Yeni ürün'} size="lg">
      <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
        <Stack>
          <TextInput label="Ürün adı" data-autofocus {...form.getInputProps('name')} />
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <Select label="Kategori" data={catalog.categories.map((c) => ({ value: c.id, label: c.name }))}
              allowDeselect={false} {...form.getInputProps('categoryId')} />
            <NumberInput label="Fiyat (KDV dahil)" {...moneyProps} {...form.getInputProps('basePrice')} />
            <Select label="KDV oranı" allowDeselect={false}
              data={[{ value: '0', label: '%0' }, { value: '1', label: '%1' }, { value: '10', label: '%10' },
                { value: '20', label: '%20' }]}
              {...form.getInputProps('vatRate')} />
          </SimpleGrid>
          <MultiSelect
            label="Seçenek grupları"
            description="Örn. Boy, Süt, Ekstra. Satışta bu ürüne dokununca seçenek penceresi açılır."
            data={catalog.optionGroups.filter((g) => g.active).map((g) => ({ value: g.id, label: g.name }))}
            {...form.getInputProps('optionGroupIds')}
          />
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <NumberInput label="Sıra" min={0} {...form.getInputProps('sortOrder')} />
            <Switch mt="xl" label="Öne çıkan" {...form.getInputProps('featured', { type: 'checkbox' })} />
            <Switch mt="xl" label="Satışta" {...form.getInputProps('active', { type: 'checkbox' })} />
          </SimpleGrid>
          <Button type="submit" loading={save.isPending}>
            Kaydet
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- seçenek grupları

type SelectionMode = 'required' | 'optional' | 'multi';

function modeOf(g: OptionGroupView): SelectionMode {
  if (g.maxSelect > 1) return 'multi';
  return g.minSelect >= 1 ? 'required' : 'optional';
}

function describe(g: OptionGroupView): string {
  const mode = modeOf(g);
  if (mode === 'required') return 'Zorunlu, tek seçim';
  if (mode === 'optional') return 'İsteğe bağlı, tek seçim';
  return `İsteğe bağlı, en fazla ${g.maxSelect} seçim`;
}

function OptionGroupsTab({ groups }: { groups: OptionGroupView[] }) {
  const [editing, setEditing] = useState<OptionGroupView | 'new' | null>(null);
  return (
    <Stack>
      <Group justify="flex-end">
        <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>
          Yeni seçenek grubu
        </Button>
      </Group>
      <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
        {groups.map((g) => (
          <Card key={g.id} withBorder padding="md" opacity={g.active ? 1 : 0.55}>
            <Group justify="space-between" mb={4}>
              <Text fw={600}>{g.name}</Text>
              <ActionIcon variant="subtle" onClick={() => setEditing(g)} aria-label="Düzenle">
                <IconPencil size={16} />
              </ActionIcon>
            </Group>
            <Text size="xs" c="dimmed" mb="xs">
              {describe(g)}
            </Text>
            <Stack gap={4}>
              {g.items.map((i) => (
                <Group key={i.id} justify="space-between">
                  <Text size="sm">{i.name}</Text>
                  <Text size="sm" c="dimmed">
                    {i.priceDelta > 0 ? `+${formatMoney(i.priceDelta)}` : 'Ücretsiz'}
                  </Text>
                </Group>
              ))}
            </Stack>
          </Card>
        ))}
      </SimpleGrid>
      {groups.length === 0 && (
        <Text c="dimmed" size="sm">
          Henüz seçenek grubu yok. Örneğin "Boy" (Küçük / Orta / Büyük) veya "Süt" (Yulaf / Badem) ekleyebilirsiniz.
        </Text>
      )}
      <OptionGroupModal key={editing === 'new' ? 'new' : (editing?.id ?? 'kapali')} group={editing}
        onClose={() => setEditing(null)} />
    </Stack>
  );
}

function OptionGroupModal({ group, onClose }: { group: OptionGroupView | 'new' | null; onClose: () => void }) {
  const existing = group && group !== 'new' ? group : null;
  const form = useForm({
    initialValues: {
      name: existing?.name ?? '',
      mode: existing ? modeOf(existing) : ('required' as SelectionMode),
      maxSelect: existing?.maxSelect && existing.maxSelect > 1 ? existing.maxSelect : 2,
      active: existing?.active ?? true,
      sortOrder: existing?.sortOrder ?? 0,
      items: existing?.items.map((i) => ({ id: i.id as string | null, name: i.name, priceDelta: i.priceDelta as number | string })) ??
        [{ id: null, name: '', priceDelta: 0 }],
    },
    validate: {
      name: (v) => (v.trim() ? null : 'Grup adı gerekli.'),
      items: { name: (v) => (v.trim() ? null : 'Seçenek adı gerekli.') },
    },
  });
  const save = useSave(
    (v: typeof form.values) => {
      const minSelect = v.mode === 'required' ? 1 : 0;
      const maxSelect = v.mode === 'multi' ? Math.min(v.maxSelect, v.items.length) : 1;
      const body = {
        name: v.name,
        minSelect,
        maxSelect,
        sortOrder: v.sortOrder,
        active: v.active,
        items: v.items.map((i, index) => ({ id: i.id, name: i.name, priceDelta: Number(i.priceDelta), sortOrder: index })),
      };
      return existing
        ? api(`/api/catalog/option-groups/${existing.id}`, json('PUT', body))
        : api('/api/catalog/option-groups', json('POST', body));
    },
    { success: 'Seçenek grubu kaydedildi.', invalidate: [CATALOG_KEY], onDone: onClose },
  );

  return (
    <Modal opened={group !== null} onClose={onClose} title={existing ? 'Seçenek grubunu düzenle' : 'Yeni seçenek grubu'}
      size="lg">
      <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
        <Stack>
          <TextInput label="Grup adı" placeholder="Örn. Boy" data-autofocus {...form.getInputProps('name')} />
          <SegmentedControl
            data={[
              { value: 'required', label: 'Zorunlu tek seçim' },
              { value: 'optional', label: 'İsteğe bağlı tek seçim' },
              { value: 'multi', label: 'Çoklu seçim' },
            ]}
            {...form.getInputProps('mode')}
          />
          {form.values.mode === 'multi' && (
            <NumberInput label="En fazla kaç seçim yapılabilir" min={2} max={Math.max(2, form.values.items.length)}
              {...form.getInputProps('maxSelect')} />
          )}
          <Stack gap="xs">
            <Text size="sm" fw={500}>
              Seçenekler
            </Text>
            {form.values.items.map((_, index) => (
              <Group key={index} wrap="nowrap" align="flex-start">
                <TextInput placeholder="Örn. Büyük" style={{ flex: 1 }} {...form.getInputProps(`items.${index}.name`)} />
                <NumberInput w={140} placeholder="Fiyat farkı" {...moneyProps}
                  {...form.getInputProps(`items.${index}.priceDelta`)} />
                <ActionIcon variant="subtle" color="red" mt={6} disabled={form.values.items.length === 1}
                  onClick={() => form.removeListItem('items', index)} aria-label="Seçeneği kaldır">
                  <IconTrash size={16} />
                </ActionIcon>
              </Group>
            ))}
            <Button variant="light" size="xs" leftSection={<IconPlus size={14} />} w="fit-content"
              onClick={() => form.insertListItem('items', { id: null, name: '', priceDelta: 0 })}>
              Seçenek ekle
            </Button>
          </Stack>
          <Switch label="Aktif" {...form.getInputProps('active', { type: 'checkbox' })} />
          <Text size="xs" c="dimmed">
            Kaldırılan seçenekler geçmiş satışlarda görünmeye devam eder, sadece yeni satışlarda çıkmaz.
          </Text>
          <Button type="submit" loading={save.isPending}>
            Kaydet
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------- kategoriler

function CategoriesTab({ categories }: { categories: CategoryView[] }) {
  const [editing, setEditing] = useState<CategoryView | 'new' | null>(null);
  return (
    <Stack>
      <Group justify="flex-end">
        <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>
          Yeni kategori
        </Button>
      </Group>
      <Card withBorder padding={0}>
        <Table verticalSpacing="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Sıra</Table.Th>
              <Table.Th>Kategori</Table.Th>
              <Table.Th>Durum</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {categories.map((c) => (
              <Table.Tr key={c.id}>
                <Table.Td w={80}>{c.sortOrder}</Table.Td>
                <Table.Td fw={500}>{c.name}</Table.Td>
                <Table.Td>
                  <StatusBadge active={c.active} />
                </Table.Td>
                <Table.Td>
                  <ActionIcon variant="subtle" onClick={() => setEditing(c)} aria-label="Düzenle">
                    <IconPencil size={16} />
                  </ActionIcon>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>
      <CategoryModal key={editing === 'new' ? 'new' : (editing?.id ?? 'kapali')} category={editing}
        nextOrder={categories.length} onClose={() => setEditing(null)} />
    </Stack>
  );
}

function CategoryModal({ category, nextOrder, onClose }: {
  category: CategoryView | 'new' | null;
  nextOrder: number;
  onClose: () => void;
}) {
  const existing = category && category !== 'new' ? category : null;
  const form = useForm({
    initialValues: { name: existing?.name ?? '', sortOrder: existing?.sortOrder ?? nextOrder, active: existing?.active ?? true },
    validate: { name: (v) => (v.trim() ? null : 'Kategori adı gerekli.') },
  });
  const save = useSave(
    (v: typeof form.values) =>
      existing
        ? api(`/api/catalog/categories/${existing.id}`, json('PUT', v))
        : api('/api/catalog/categories', json('POST', v)),
    { success: 'Kategori kaydedildi.', invalidate: [CATALOG_KEY], onDone: onClose },
  );
  return (
    <Modal opened={category !== null} onClose={onClose} title={existing ? 'Kategoriyi düzenle' : 'Yeni kategori'}>
      <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
        <Stack>
          <TextInput label="Kategori adı" placeholder="Örn. Soğuk Kahveler" data-autofocus {...form.getInputProps('name')} />
          <NumberInput label="Sıra" description="Satış ekranında soldan sağa sıralama" min={0}
            {...form.getInputProps('sortOrder')} />
          <Switch label="Aktif" description="Pasif kategorinin ürünleri satış ekranında görünmez"
            {...form.getInputProps('active', { type: 'checkbox' })} />
          <Button type="submit" loading={save.isPending}>
            Kaydet
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}
