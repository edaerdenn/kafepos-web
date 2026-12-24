import { useState } from 'react';
import { Button, Card, Modal, Stack, Table, Text, TextInput } from '@mantine/core';
import { useForm } from '@mantine/form';
import { IconPlus } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { formatDate } from '@shared/format';
import { api } from '../../session';
import type { CompanyDetail, CompanySummary } from '../../types';
import { ErrorAlert, LoadingBlock, PageHeader, StatusBadge, json, useSave } from '../../components/common';

export function CompaniesPage() {
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const companies = useQuery({
    queryKey: ['platform', 'companies'],
    queryFn: () => api<CompanySummary[]>('/api/platform/companies'),
  });

  return (
    <Stack gap="lg">
      <PageHeader
        title="Firmalar"
        description="Sistemi kullanan müşteriler. Her firmanın şubeleri ve lisansları firma sayfasından yönetilir."
        actions={
          <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>
            Yeni firma
          </Button>
        }
      />
      <ErrorAlert error={companies.error} />
      <Card withBorder padding={0}>
        {companies.isPending ? (
          <LoadingBlock />
        ) : (
          <Table highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Firma</Table.Th>
                <Table.Th>Vergi no</Table.Th>
                <Table.Th>Şube sayısı</Table.Th>
                <Table.Th>Durum</Table.Th>
                <Table.Th>Kayıt tarihi</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {companies.data?.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={5}>
                    <Text c="dimmed" ta="center" py="md">
                      Henüz firma yok.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {companies.data?.map((c) => (
                <Table.Tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/firmalar/${c.id}`)}>
                  <Table.Td fw={600}>{c.name}</Table.Td>
                  <Table.Td>{c.taxNo ?? '—'}</Table.Td>
                  <Table.Td>{c.branchCount}</Table.Td>
                  <Table.Td>
                    <StatusBadge active={c.status === 'ACTIVE'} inactiveLabel="Askıda" />
                  </Table.Td>
                  <Table.Td>{formatDate(c.createdAt)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>
      <NewCompanyModal opened={creating} onClose={() => setCreating(false)} onCreated={(id) => navigate(`/firmalar/${id}`)} />
    </Stack>
  );
}

function NewCompanyModal({ opened, onClose, onCreated }: { opened: boolean; onClose: () => void; onCreated: (id: string) => void }) {
  const form = useForm({
    initialValues: { name: '', taxNo: '' },
    validate: { name: (v) => (v.trim() ? null : 'Firma adı gerekli.') },
  });
  const save = useSave((values: typeof form.values) => api<CompanyDetail>('/api/platform/companies', json('POST', values)), {
    success: 'Firma oluşturuldu.',
    invalidate: [['platform', 'companies']],
    onDone: (company) => {
      form.reset();
      onClose();
      onCreated(company.id);
    },
  });

  return (
    <Modal opened={opened} onClose={onClose} title="Yeni firma">
      <form onSubmit={form.onSubmit((v) => save.mutate(v))}>
        <Stack>
          <TextInput label="Firma adı" placeholder="Örn. Kahve Durağı A.Ş." data-autofocus {...form.getInputProps('name')} />
          <TextInput label="Vergi numarası" description="İsteğe bağlı" {...form.getInputProps('taxNo')} />
          <Button type="submit" loading={save.isPending}>
            Oluştur
          </Button>
        </Stack>
      </form>
    </Modal>
  );
}
