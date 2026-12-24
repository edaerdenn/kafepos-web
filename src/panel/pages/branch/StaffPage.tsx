import { useState } from 'react';
import {
  ActionIcon,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  PasswordInput,
  PinInput,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useForm } from '@mantine/form';
import { IconKey, IconLockPassword, IconPencil, IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router';
import { api, useSession, type Role } from '../../session';
import type { BranchView, UserView } from '../../types';
import { ErrorAlert, LoadingBlock, PageHeader, StatusBadge, json, useSave } from '../../components/common';
import { PasswordModal } from '../admin/CompanyDetailPage';

export function useBranches() {
  return useQuery({ queryKey: ['branches'], queryFn: () => api<BranchView[]>('/api/branches') });
}

const PIN_HINT = '6 haneli. 111111, 123456 gibi kolay PIN kabul edilmez.';

export function StaffPage() {
  const me = useSession((s) => s.user)!;
  const isCompany = me.role === 'COMPANY_MANAGER';
  const [params, setParams] = useSearchParams();
  const branchFilter = params.get('sube');
  const branches = useBranches();
  const key = ['users', branchFilter];
  const users = useQuery({
    queryKey: key,
    queryFn: () => api<UserView[]>(`/api/users${branchFilter ? `?branchId=${branchFilter}` : ''}`),
  });
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<UserView | null>(null);
  const [pinFor, setPinFor] = useState<UserView | null>(null);
  const [passwordFor, setPasswordFor] = useState<UserView | null>(null);

  const canManage = (u: UserView) =>
    isCompany ? u.role === 'BRANCH_MANAGER' || u.role === 'BARISTA' : u.role === 'BARISTA' || u.id === me.id;

  return (
    <Stack gap="lg">
      <PageHeader
        title="Personel ve PIN"
        description="Kasada satış yapan herkesin bir PIN'i olmalı. PIN değişiklikleri kasalara bir dakika içinde iner."
        actions={
          <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>
            Yeni personel
          </Button>
        }
      />
      {isCompany && (
        <Select
          w={260}
          placeholder="Tüm şubeler"
          clearable
          data={branches.data?.map((b) => ({ value: b.id, label: b.name })) ?? []}
          value={branchFilter}
          onChange={(v) => setParams(v ? { sube: v } : {})}
        />
      )}
      <ErrorAlert error={users.error} />
      <Card withBorder padding={0}>
        {users.isPending ? (
          <LoadingBlock />
        ) : (
          <Table verticalSpacing="sm" highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Ad soyad</Table.Th>
                <Table.Th>Rol</Table.Th>
                {isCompany && <Table.Th>Şube</Table.Th>}
                <Table.Th>Giriş</Table.Th>
                <Table.Th>Durum</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {users.data?.map((u) => (
                <Table.Tr key={u.id} opacity={u.active ? 1 : 0.55}>
                  <Table.Td>
                    <Text fw={500}>{u.fullName}</Text>
                    <Text size="xs" c="dimmed">
                      {u.username}
                    </Text>
                  </Table.Td>
                  <Table.Td>{u.roleLabel}</Table.Td>
                  {isCompany && <Table.Td>{u.branchName ?? 'Tüm firma'}</Table.Td>}
                  <Table.Td>
                    <Group gap={4}>
                      {u.hasPin && <Badge size="sm" variant="light">Kasa PIN</Badge>}
                      {u.hasPassword && <Badge size="sm" variant="light" color="gray">Panel</Badge>}
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <StatusBadge active={u.active} />
                  </Table.Td>
                  <Table.Td>
                    {canManage(u) && (
                      <Group gap={4} justify="flex-end" wrap="nowrap">
                        <Tooltip label="PIN belirle">
                          <ActionIcon variant="subtle" onClick={() => setPinFor(u)} aria-label="PIN belirle">
                            <IconLockPassword size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label="Panel parolası belirle">
                          <ActionIcon variant="subtle" onClick={() => setPasswordFor(u)} aria-label="Parola belirle">
                            <IconKey size={16} />
                          </ActionIcon>
                        </Tooltip>
                        <Tooltip label="Düzenle">
                          <ActionIcon variant="subtle" onClick={() => setEditing(u)} aria-label="Düzenle">
                            <IconPencil size={16} />
                          </ActionIcon>
                        </Tooltip>
                      </Group>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>

      <NewStaffModal opened={creating} onClose={() => setCreating(false)} branches={branches.data ?? []}
        isCompany={isCompany} defaultBranch={branchFilter ?? me.branchId} />
      <EditStaffModal key={editing?.id ?? 'kapali'} user={editing} onClose={() => setEditing(null)} />
      <PinModal user={pinFor} onClose={() => setPinFor(null)} />
      <PasswordModal user={passwordFor} onClose={() => setPasswordFor(null)} path={(u) => `/api/users/${u.id}/password`} />
    </Stack>
  );
}

function NewStaffModal({ opened, onClose, branches, isCompany, defaultBranch }: {
  opened: boolean;
  onClose: () => void;
  branches: BranchView[];
  isCompany: boolean;
  defaultBranch: string | null;
}) {
  const form = useForm({
    initialValues: {
      fullName: '',
      username: '',
      role: 'BARISTA' as Role,
      branchId: defaultBranch ?? branches[0]?.id ?? '',
      pin: '',
      password: '',
    },
    validate: {
      fullName: (v) => (v.trim() ? null : 'Ad soyad gerekli.'),
      username: (v) => (v.trim().length >= 3 ? null : 'En az 3 karakter.'),
      branchId: (v) => (v ? null : 'Şube seçin.'),
      pin: (v) => (/^\d{6}$/.test(v) ? null : 'PIN 6 haneli olmalı.'),
      password: (v, values) =>
        values.role === 'BRANCH_MANAGER' && v.length < 8
          ? 'Şube yöneticisi için en az 8 karakterlik parola gerekli.'
          : v && v.length < 8
            ? 'Parola en az 8 karakter olmalı.'
            : null,
    },
  });
  const save = useSave(
    (v: typeof form.values) => api('/api/users', json('POST', { ...v, password: v.password || null })),
    {
      success: 'Personel eklendi.',
      invalidate: [['users']],
      onDone: () => {
        form.reset();
        onClose();
      },
    },
  );
  return (
    <Modal opened={opened} onClose={onClose} title="Yeni personel" size="md">
      <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
        <Stack>
          <TextInput label="Ad soyad" data-autofocus {...form.getInputProps('fullName')} />
          <TextInput label="Kullanıcı adı" description="Örn. kadikoy.ali" {...form.getInputProps('username')} />
          {isCompany && (
            <>
              <Select label="Şube" allowDeselect={false} data={branches.map((b) => ({ value: b.id, label: b.name }))}
                {...form.getInputProps('branchId')} />
              <Select label="Rol" allowDeselect={false}
                data={[{ value: 'BARISTA', label: 'Barista' }, { value: 'BRANCH_MANAGER', label: 'Şube Yöneticisi' }]}
                {...form.getInputProps('role')} />
            </>
          )}
          <Stack gap={4}>
            <Text size="sm" fw={500}>
              Kasa PIN'i
            </Text>
            <PinInput length={6} type="number" mask {...form.getInputProps('pin')} />
            <Text size="xs" c={form.errors.pin ? 'red' : 'dimmed'}>
              {form.errors.pin ?? PIN_HINT}
            </Text>
          </Stack>
          <PasswordInput
            label="Panel parolası"
            description={form.values.role === 'BRANCH_MANAGER' ? 'Zorunlu' : 'İsteğe bağlı: barista panele girip vardiyasını görebilir'}
            {...form.getInputProps('password')}
          />
          <Button type="submit" loading={save.isPending}>
            Ekle
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}

function EditStaffModal({ user, onClose }: { user: UserView | null; onClose: () => void }) {
  const form = useForm({
    initialValues: { fullName: user?.fullName ?? '', active: user?.active ?? true },
    validate: { fullName: (v) => (v.trim() ? null : 'Ad soyad gerekli.') },
  });
  const save = useSave((v: typeof form.values) => api(`/api/users/${user!.id}`, json('PUT', v)), {
    success: 'Personel güncellendi.',
    invalidate: [['users']],
    onDone: onClose,
  });
  return (
    <Modal opened={user !== null} onClose={onClose} title="Personeli düzenle">
      <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
        <Stack>
          <TextInput label="Ad soyad" {...form.getInputProps('fullName')} />
          <Switch label="Aktif" description="Pasif personel kasaya ve panele giremez"
            {...form.getInputProps('active', { type: 'checkbox' })} />
          <Button type="submit" loading={save.isPending}>
            Kaydet
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}

function PinModal({ user, onClose }: { user: UserView | null; onClose: () => void }) {
  const form = useForm({
    initialValues: { pin: '' },
    validate: { pin: (v) => (/^\d{6}$/.test(v) ? null : 'PIN 6 haneli olmalı.') },
  });
  const save = useSave((v: typeof form.values) => api(`/api/users/${user!.id}/pin`, json('PUT', v)), {
    success: 'PIN güncellendi. Kasalara bir dakika içinde iner.',
    invalidate: [['users']],
    onDone: () => {
      form.reset();
      onClose();
    },
  });
  return (
    <Modal opened={user !== null} onClose={onClose} title={`PIN belirle: ${user?.fullName ?? ''}`}>
      <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
        <Stack>
          <PinInput length={6} type="number" mask autoFocus {...form.getInputProps('pin')} />
          <Text size="xs" c={form.errors.pin ? 'red' : 'dimmed'}>
            {form.errors.pin ?? PIN_HINT}
          </Text>
          <Button type="submit" loading={save.isPending}>
            Kaydet
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}
