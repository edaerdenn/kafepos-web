import { useState } from 'react';
import {
  ActionIcon,
  Anchor,
  Breadcrumbs,
  Button,
  Card,
  Group,
  Modal,
  NumberInput,
  PasswordInput,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Title,
  Tooltip,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { IconKey, IconPencil, IconPlus, IconUserOff, IconUserCheck } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { formatDate } from '@shared/format';
import { api } from '../../session';
import type { AccountStatus, BranchView, CompanyDetail, UserView } from '../../types';
import { ErrorAlert, LicenseBadge, LoadingBlock, StatusBadge, json, useSave } from '../../components/common';

export function CompanyDetailPage() {
  const { id } = useParams();
  const key = ['platform', 'company', id];
  const company = useQuery({ queryKey: key, queryFn: () => api<CompanyDetail>(`/api/platform/companies/${id}`) });
  const [editingBranch, setEditingBranch] = useState<BranchView | 'new' | null>(null);
  const [addingManager, setAddingManager] = useState(false);
  const [passwordFor, setPasswordFor] = useState<UserView | null>(null);

  const setStatus = useSave(
    (status: AccountStatus) =>
      api(`/api/platform/companies/${id}`, json('PUT', { name: company.data!.name, taxNo: company.data!.taxNo, status })),
    { success: 'Firma durumu güncellendi.', invalidate: [key, ['platform', 'companies']] },
  );
  const toggleManager = useSave(
    (u: UserView) => api(`/api/platform/managers/${u.id}`, json('PUT', { fullName: u.fullName, active: !u.active })),
    { success: 'Yönetici güncellendi.', invalidate: [key] },
  );

  if (company.isPending) return <LoadingBlock />;
  if (company.isError) return <ErrorAlert error={company.error} />;
  const c = company.data;

  return (
    <Stack gap="lg">
      <Breadcrumbs>
        <Anchor component={Link} to="/firmalar">
          Firmalar
        </Anchor>
        <Text>{c.name}</Text>
      </Breadcrumbs>

      <Group justify="space-between" align="flex-end">
        <Stack gap={2}>
          <Title order={2}>{c.name}</Title>
          <Text c="dimmed" size="sm">
            Vergi no: {c.taxNo ?? '—'} · Kayıt: {formatDate(c.createdAt)}
          </Text>
        </Stack>
        <SegmentedControl
          value={c.status}
          onChange={(v) => setStatus.mutate(v as AccountStatus)}
          data={[
            { value: 'ACTIVE', label: 'Aktif' },
            { value: 'SUSPENDED', label: 'Askıya al' },
          ]}
          color={c.status === 'ACTIVE' ? 'green' : 'red'}
        />
      </Group>

      <Card withBorder padding="lg">
        <Group justify="space-between" mb="sm">
          <Text fw={600}>Şubeler ve lisanslar</Text>
          <Button size="xs" leftSection={<IconPlus size={14} />} onClick={() => setEditingBranch('new')}>
            Yeni şube
          </Button>
        </Group>
        <Table verticalSpacing="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Şube</Table.Th>
              <Table.Th>Lisans</Table.Th>
              <Table.Th>Kalan</Table.Th>
              <Table.Th>Kasa</Table.Th>
              <Table.Th>Durum</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {c.branches.length === 0 && (
              <Table.Tr>
                <Table.Td colSpan={6}>
                  <Text c="dimmed" ta="center" py="sm">
                    Henüz şube yok. Firmanın sisteme girebilmesi için en az bir şube ve lisans tanımlayın.
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
            {c.branches.map((b) => (
              <Table.Tr key={b.id}>
                <Table.Td>
                  <Text fw={500}>{b.name}</Text>
                  {b.address && (
                    <Text size="xs" c="dimmed">
                      {b.address}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>
                  <Text size="sm">
                    {formatDate(b.licenseStart)} – {formatDate(b.licenseEnd)}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <LicenseBadge daysLeft={b.licenseDaysLeft} />
                </Table.Td>
                <Table.Td>
                  {b.activeTerminals} / {b.maxTerminals}
                </Table.Td>
                <Table.Td>
                  <StatusBadge active={b.status === 'ACTIVE'} inactiveLabel="Askıda" />
                </Table.Td>
                <Table.Td>
                  <Tooltip label="Şubeyi ve lisansı düzenle">
                    <ActionIcon variant="subtle" onClick={() => setEditingBranch(b)} aria-label="Düzenle">
                      <IconPencil size={16} />
                    </ActionIcon>
                  </Tooltip>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>

      <Card withBorder padding="lg">
        <Group justify="space-between" mb="sm">
          <Stack gap={0}>
            <Text fw={600}>Firma yöneticileri</Text>
            <Text size="xs" c="dimmed">
              Firma yöneticisi menüyü, şube yöneticilerini ve personeli kendisi yönetir.
            </Text>
          </Stack>
          <Button size="xs" leftSection={<IconPlus size={14} />} onClick={() => setAddingManager(true)}>
            Yeni yönetici
          </Button>
        </Group>
        <Table verticalSpacing="sm">
          <Table.Tbody>
            {c.managers.length === 0 && (
              <Table.Tr>
                <Table.Td>
                  <Text c="dimmed" ta="center" py="sm">
                    Henüz firma yöneticisi yok.
                  </Text>
                </Table.Td>
              </Table.Tr>
            )}
            {c.managers.map((m) => (
              <Table.Tr key={m.id}>
                <Table.Td>
                  <Text fw={500}>{m.fullName}</Text>
                  <Text size="xs" c="dimmed">
                    {m.username}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <StatusBadge active={m.active} />
                </Table.Td>
                <Table.Td>
                  <Group gap={4} justify="flex-end">
                    <Tooltip label="Parola belirle">
                      <ActionIcon variant="subtle" onClick={() => setPasswordFor(m)} aria-label="Parola belirle">
                        <IconKey size={16} />
                      </ActionIcon>
                    </Tooltip>
                    <Tooltip label={m.active ? 'Pasif yap' : 'Aktif yap'}>
                      <ActionIcon variant="subtle" color={m.active ? 'red' : 'green'} onClick={() => toggleManager.mutate(m)}
                        aria-label={m.active ? 'Pasif yap' : 'Aktif yap'}>
                        {m.active ? <IconUserOff size={16} /> : <IconUserCheck size={16} />}
                      </ActionIcon>
                    </Tooltip>
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Card>

      <BranchModal
        key={editingBranch === 'new' ? 'new' : (editingBranch?.id ?? 'kapali')}
        companyId={c.id}
        branch={editingBranch}
        onClose={() => setEditingBranch(null)}
        invalidate={key}
      />
      <ManagerModal companyId={c.id} opened={addingManager} onClose={() => setAddingManager(false)} invalidate={key} />
      <PasswordModal user={passwordFor} onClose={() => setPasswordFor(null)}
        path={(u) => `/api/platform/managers/${u.id}/password`} />
    </Stack>
  );
}

/** Yerel saate göre YYYY-AA-GG (tarih kutusu için). */
function today(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toLocaleDateString('sv-SE');
}

function BranchModal({ companyId, branch, onClose, invalidate }: {
  companyId: string;
  branch: BranchView | 'new' | null;
  onClose: () => void;
  invalidate: unknown[];
}) {
  const isNew = branch === 'new';
  const existing = branch && branch !== 'new' ? branch : null;
  const form = useForm({
    initialValues: {
      name: existing?.name ?? '',
      address: existing?.address ?? '',
      licenseStart: existing?.licenseStart ?? today(),
      licenseEnd: existing?.licenseEnd ?? today(365),
      maxTerminals: existing?.maxTerminals ?? 1,
      status: existing?.status ?? ('ACTIVE' as AccountStatus),
    },
    validate: {
      name: (v) => (v.trim() ? null : 'Şube adı gerekli.'),
      licenseEnd: (v, values) => (v < values.licenseStart ? 'Bitiş, başlangıçtan önce olamaz.' : null),
    },
  });

  const save = useSave(
    (values: typeof form.values) =>
      isNew
        ? api<BranchView>(`/api/platform/companies/${companyId}/branches`, json('POST', values))
        : api<BranchView>(`/api/platform/branches/${existing!.id}`, json('PUT', values)),
    { success: isNew ? 'Şube oluşturuldu.' : 'Şube güncellendi.', invalidate: [invalidate], onDone: onClose },
  );

  return (
    <Modal opened={branch !== null} onClose={onClose} title={isNew ? 'Yeni şube' : 'Şubeyi düzenle'} size="lg">
      <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
        <Stack>
          <TextInput label="Şube adı" placeholder="Örn. Kadıköy Şubesi" {...form.getInputProps('name')} />
          <TextInput label="Adres" {...form.getInputProps('address')} />
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <TextInput type="date" label="Lisans başlangıcı" {...form.getInputProps('licenseStart')} />
            <TextInput type="date" label="Lisans bitişi" {...form.getInputProps('licenseEnd')} />
            <NumberInput label="Kasa sınırı" min={1} max={50} {...form.getInputProps('maxTerminals')} />
          </SimpleGrid>
          {!isNew && (
            <SegmentedControl
              data={[
                { value: 'ACTIVE', label: 'Aktif' },
                { value: 'SUSPENDED', label: 'Askıya al' },
              ]}
              {...form.getInputProps('status')}
            />
          )}
          <Text size="xs" c="dimmed">
            Askıya alınan veya lisansı biten şubede personel giriş yapamaz; kasalar en geç bir dakika içinde satışı
            durdurur.
          </Text>
          <Button type="submit" loading={save.isPending}>
            Kaydet
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}

function ManagerModal({ companyId, opened, onClose, invalidate }: {
  companyId: string;
  opened: boolean;
  onClose: () => void;
  invalidate: unknown[];
}) {
  const form = useForm({
    initialValues: { username: '', fullName: '', password: '' },
    validate: {
      username: (v) => (v.trim().length >= 3 ? null : 'En az 3 karakter.'),
      fullName: (v) => (v.trim() ? null : 'Ad soyad gerekli.'),
      password: (v) => (v.length >= 8 ? null : 'Parola en az 8 karakter olmalı.'),
    },
  });
  const save = useSave(
    (values: typeof form.values) => api(`/api/platform/companies/${companyId}/managers`, json('POST', values)),
    {
      success: 'Firma yöneticisi oluşturuldu.',
      invalidate: [invalidate],
      onDone: () => {
        form.reset();
        onClose();
      },
    },
  );
  return (
    <Modal opened={opened} onClose={onClose} title="Yeni firma yöneticisi">
      <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
        <Stack>
          <TextInput label="Ad soyad" {...form.getInputProps('fullName')} />
          <TextInput label="Kullanıcı adı" description="Küçük harf, rakam, nokta" {...form.getInputProps('username')} />
          <PasswordInput label="İlk parola" description="Yönetici ilk girişten sonra değiştirebilir"
            {...form.getInputProps('password')} />
          <Button type="submit" loading={save.isPending}>
            Oluştur
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}

/** Parola belirleme penceresi (admin ve personel ekranlarında ortak). */
export function PasswordModal({ user, onClose, path }: {
  user: UserView | null;
  onClose: () => void;
  path: (u: UserView) => string;
}) {
  const form = useForm({
    initialValues: { password: '' },
    validate: { password: (v) => (v.length >= 8 ? null : 'Parola en az 8 karakter olmalı.') },
  });
  const save = useSave((values: typeof form.values) => api(path(user!), json('PUT', values)), {
    success: 'Parola güncellendi. Kullanıcının açık oturumları kapatıldı.',
    invalidate: [],
    onDone: () => {
      form.reset();
      onClose();
    },
  });
  return (
    <Modal opened={user !== null} onClose={onClose} title={`Parola belirle: ${user?.fullName ?? ''}`}>
      <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
        <Stack>
          <PasswordInput label="Yeni parola" data-autofocus {...form.getInputProps('password')} />
          <Button type="submit" loading={save.isPending}>
            Kaydet
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}
