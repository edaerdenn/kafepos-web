import { useEffect, useState } from 'react';
import { Autocomplete, Button, Card, Group, Modal, NumberInput, Select, Stack, Switch, Table, Tabs, Text, TextInput } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../session';
import type { StockItem, Supplier } from '../../types';
import { ErrorAlert, LoadingBlock, PageHeader, StatusBadge, json, useSave } from '../../components/common';
import { RecipesTab } from './RecipesTab';

const UNITS = ['kg', 'gr', 'lt', 'ml', 'adet', 'paket', 'koli', 'şişe', 'kutu'];

/** Firma yöneticisi: tedarikçiler ve şubelerin sayacağı stok kalemleri (tüm şubeler için ortak liste). */
export function SuppliersPage() {
  const [tab, setTab] = useState<string | null>('kalemler');
  return (
    <Stack gap="lg">
      <PageHeader title="Tedarikçiler ve stok"
        description="Stok kalemleri ve reçeteler tüm şubeler için ortaktır; satışlar reçeteye göre şube stoğundan düşer, şubeler sayım ve par seviyesini kendileri girer." />
      <Tabs value={tab} onChange={setTab}>
        <Tabs.List>
          <Tabs.Tab value="kalemler">Stok kalemleri</Tabs.Tab>
          <Tabs.Tab value="receteler">Reçeteler</Tabs.Tab>
          <Tabs.Tab value="tedarikciler">Tedarikçiler</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="kalemler" pt="md">
          <StockItemsTab />
        </Tabs.Panel>
        <Tabs.Panel value="receteler" pt="md">
          <RecipesTab />
        </Tabs.Panel>
        <Tabs.Panel value="tedarikciler" pt="md">
          <SuppliersTab />
        </Tabs.Panel>
      </Tabs>
    </Stack>
  );
}

function useSuppliers() {
  return useQuery({ queryKey: ['suppliers'], queryFn: () => api<Supplier[]>('/api/suppliers') });
}

// ---------------------------------------------------------------- tedarikçiler

function SuppliersTab() {
  const suppliers = useSuppliers();
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null);
  return (
    <Stack>
      <ErrorAlert error={suppliers.error} />
      <Group justify="flex-end">
        <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>
          Tedarikçi ekle
        </Button>
      </Group>
      <Card withBorder padding={0}>
        {suppliers.isPending ? (
          <LoadingBlock />
        ) : (
          <Table highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Ad</Table.Th>
                <Table.Th>Telefon</Table.Th>
                <Table.Th>E-posta</Table.Th>
                <Table.Th>Not</Table.Th>
                <Table.Th>Durum</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {suppliers.data?.length === 0 && <EmptyRow colSpan={5} text="Henüz tedarikçi yok." />}
              {suppliers.data?.map((s) => (
                <Table.Tr key={s.id} style={{ cursor: 'pointer' }} onClick={() => setEditing(s)}>
                  <Table.Td fw={500}>{s.name}</Table.Td>
                  <Table.Td>{s.phone ?? '—'}</Table.Td>
                  <Table.Td>{s.email ?? '—'}</Table.Td>
                  <Table.Td c="dimmed">{s.note ?? ''}</Table.Td>
                  <Table.Td>
                    <StatusBadge active={s.active} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>
      <SupplierModal supplier={editing} onClose={() => setEditing(null)} />
    </Stack>
  );
}

function SupplierModal({ supplier, onClose }: { supplier: Supplier | 'new' | null; onClose: () => void }) {
  const existing = supplier && supplier !== 'new' ? supplier : null;
  const [form, setForm] = useState({ name: '', phone: '', email: '', note: '', active: true });
  useEffect(() => {
    if (supplier) {
      setForm({
        name: existing?.name ?? '',
        phone: existing?.phone ?? '',
        email: existing?.email ?? '',
        note: existing?.note ?? '',
        active: existing?.active ?? true,
      });
    }
  }, [supplier]);
  const save = useSave(
    () => (existing ? api(`/api/suppliers/${existing.id}`, json('PUT', form)) : api('/api/suppliers', json('POST', form))),
    { success: 'Tedarikçi kaydedildi.', invalidate: [['suppliers'], ['stock-items']], onDone: onClose },
  );
  return (
    <Modal opened={!!supplier} onClose={onClose} title={existing ? existing.name : 'Yeni tedarikçi'}>
      <Stack>
        <TextInput label="Ad" required value={form.name} onChange={(e) => setForm({ ...form, name: e.currentTarget.value })} />
        <Group grow>
          <TextInput label="Telefon" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.currentTarget.value })} />
          <TextInput label="E-posta" value={form.email} onChange={(e) => setForm({ ...form, email: e.currentTarget.value })} />
        </Group>
        <TextInput label="Not" placeholder="Teslim günleri, sipariş saati vb." value={form.note}
          onChange={(e) => setForm({ ...form, note: e.currentTarget.value })} />
        {existing && (
          <Switch label="Aktif" checked={form.active} onChange={(e) => setForm({ ...form, active: e.currentTarget.checked })} />
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Vazgeç
          </Button>
          <Button loading={save.isPending} disabled={!form.name.trim()} onClick={() => save.mutate(undefined)}>
            Kaydet
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

// ---------------------------------------------------------------- stok kalemleri

function StockItemsTab() {
  const items = useQuery({ queryKey: ['stock-items'], queryFn: () => api<StockItem[]>('/api/stock-items') });
  const [editing, setEditing] = useState<StockItem | 'new' | null>(null);
  return (
    <Stack>
      <ErrorAlert error={items.error} />
      <Group justify="flex-end">
        <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>
          Stok kalemi ekle
        </Button>
      </Group>
      <Card withBorder padding={0}>
        {items.isPending ? (
          <LoadingBlock />
        ) : (
          <Table highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Kalem</Table.Th>
                <Table.Th>Birim</Table.Th>
                <Table.Th>Tedarikçi</Table.Th>
                <Table.Th ta="right">Sıra</Table.Th>
                <Table.Th>Durum</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {items.data?.length === 0 && <EmptyRow colSpan={5} text="Henüz stok kalemi yok (ör. Espresso çekirdeği, Süt, Bardak 12oz)." />}
              {items.data?.map((i) => (
                <Table.Tr key={i.id} style={{ cursor: 'pointer' }} onClick={() => setEditing(i)}>
                  <Table.Td fw={500}>{i.name}</Table.Td>
                  <Table.Td>{i.unit}</Table.Td>
                  <Table.Td>{i.supplierName ?? '—'}</Table.Td>
                  <Table.Td ta="right">{i.sortOrder}</Table.Td>
                  <Table.Td>
                    <StatusBadge active={i.active} />
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>
      <StockItemModal item={editing} nextSort={(items.data?.length ?? 0) + 1} onClose={() => setEditing(null)} />
    </Stack>
  );
}

function StockItemModal({ item, nextSort, onClose }: { item: StockItem | 'new' | null; nextSort: number; onClose: () => void }) {
  const suppliers = useSuppliers();
  const existing = item && item !== 'new' ? item : null;
  const [form, setForm] = useState({ name: '', unit: 'kg', supplierId: null as string | null, sortOrder: 1, active: true });
  useEffect(() => {
    if (item) {
      setForm({
        name: existing?.name ?? '',
        unit: existing?.unit ?? 'kg',
        supplierId: existing?.supplierId ?? null,
        sortOrder: existing?.sortOrder ?? nextSort,
        active: existing?.active ?? true,
      });
    }
  }, [item]);
  const save = useSave(
    () => (existing ? api(`/api/stock-items/${existing.id}`, json('PUT', form)) : api('/api/stock-items', json('POST', form))),
    { success: 'Stok kalemi kaydedildi.', invalidate: [['stock-items'], ['branch-stock'], ['recipes']], onDone: onClose },
  );
  return (
    <Modal opened={!!item} onClose={onClose} title={existing ? existing.name : 'Yeni stok kalemi'}>
      <Stack>
        <TextInput label="Ad" required value={form.name} onChange={(e) => setForm({ ...form, name: e.currentTarget.value })} />
        <Group grow>
          <Autocomplete label="Birim" data={UNITS} value={form.unit} onChange={(v) => setForm({ ...form, unit: v })}
            description={existing && form.unit !== existing.unit ? 'Reçetelerdeki miktarları da yeni birime göre düzeltin.' : undefined} />
          <NumberInput label="Sıra" min={0} value={form.sortOrder} onChange={(v) => setForm({ ...form, sortOrder: Number(v) || 0 })} />
        </Group>
        <Select label="Tedarikçi" placeholder="Seçilmedi" clearable value={form.supplierId}
          onChange={(v) => setForm({ ...form, supplierId: v })}
          data={(suppliers.data ?? []).filter((s) => s.active || s.id === form.supplierId).map((s) => ({ value: s.id, label: s.name }))} />
        <Text size="xs" c="dimmed">
          Öneriden sipariş oluşturulurken kalemler tedarikçisine göre ayrı siparişlere bölünür.
        </Text>
        {existing && (
          <Switch label="Aktif" checked={form.active} onChange={(e) => setForm({ ...form, active: e.currentTarget.checked })} />
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Vazgeç
          </Button>
          <Button loading={save.isPending} disabled={!form.name.trim() || !form.unit.trim()} onClick={() => save.mutate(undefined)}>
            Kaydet
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function EmptyRow({ colSpan, text }: { colSpan: number; text: string }) {
  return (
    <Table.Tr>
      <Table.Td colSpan={colSpan}>
        <Text c="dimmed" ta="center" size="sm" py="md">
          {text}
        </Text>
      </Table.Td>
    </Table.Tr>
  );
}
