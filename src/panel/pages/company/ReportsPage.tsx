import { useState } from 'react';
import { ActionIcon, Badge, Card, Group, Stack, Table, Text, TextInput, Tooltip } from '@mantine/core';
import { IconFileTypePdf } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { addDays, formatMoney, isoDate } from '@shared/format';
import { api } from '../../session';
import type { BranchDaySummary } from '../../types';
import { ErrorAlert, ExportButton, LoadingBlock, PageHeader, useExport } from '../../components/common';

/** Firma yöneticisi: seçilen günde tüm şubelerin özeti; satıra tıklayınca şubenin gün sonu raporu. */
export function ReportsPage() {
  const navigate = useNavigate();
  const exporter = useExport();
  const [date, setDate] = useState(() => addDays(isoDate(new Date()), new Date().getHours() < 5 ? -1 : 0));
  const summary = useQuery({
    queryKey: ['day-summary', date],
    queryFn: () => api<BranchDaySummary[]>(`/api/reports/day-summary?date=${date}`),
  });
  const total = (key: 'net' | 'cash' | 'card' | 'saleCount') =>
    summary.data?.reduce((s, b) => s + b[key], 0) ?? 0;

  return (
    <Stack gap="lg">
      <PageHeader title="Raporlar" description="Şubelerin günlük satış özeti. Ayrıntı için şubeye tıklayın."
        actions={
          <>
            <TextInput type="date" value={date} onChange={(e) => e.currentTarget.value && setDate(e.currentTarget.value)} />
            <ExportButton label="Özet PDF" disabled={!summary.data} path={`/api/reports/day-summary/pdf?date=${date}`}
              filename={`sube-ozeti-${date}.pdf`} />
          </>
        } />
      <ErrorAlert error={summary.error} />
      <Card withBorder padding={0}>
        {summary.isPending ? (
          <LoadingBlock />
        ) : (
          <Table highlightOnHover verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Şube</Table.Th>
                <Table.Th ta="right">Satış</Table.Th>
                <Table.Th ta="right">Nakit</Table.Th>
                <Table.Th ta="right">Kart</Table.Th>
                <Table.Th ta="right">Net ciro</Table.Th>
                <Table.Th>Gün</Table.Th>
                <Table.Th w={60} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {summary.data?.map((b) => {
                const pdfPath = `/api/branches/${b.branchId}/day-end/pdf?date=${date}`;
                return (
                  <Table.Tr key={b.branchId} style={{ cursor: 'pointer' }}
                    onClick={() => navigate(`/subeler/${b.branchId}/gun-sonu?tarih=${date}`)}>
                    <Table.Td fw={500}>{b.branchName}</Table.Td>
                    <Table.Td ta="right">{b.saleCount}</Table.Td>
                    <Table.Td ta="right">{formatMoney(b.cash)}</Table.Td>
                    <Table.Td ta="right">{formatMoney(b.card)}</Table.Td>
                    <Table.Td ta="right" fw={600}>
                      {formatMoney(b.net)}
                    </Table.Td>
                    <Table.Td>
                      <Badge variant="light" color={b.closed ? 'gray' : 'green'} style={{ minWidth: 'max-content' }}>
                        {b.closed ? 'Kapatıldı' : 'Açık'}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <Tooltip label="Gün sonu raporu (PDF)">
                        <ActionIcon variant="subtle" aria-label={`${b.branchName} gün sonu PDF`}
                          loading={exporter.isPending(pdfPath)}
                          onClick={(e) => {
                            e.stopPropagation(); // satıra tıklama sayfayı değiştirmesin
                            void exporter.run(pdfPath, `gun-sonu-${b.branchName}-${date}.pdf`);
                          }}>
                          <IconFileTypePdf size={18} />
                        </ActionIcon>
                      </Tooltip>
                    </Table.Td>
                  </Table.Tr>
                );
              })}
            </Table.Tbody>
            <Table.Tfoot>
              <Table.Tr>
                <Table.Th>Toplam</Table.Th>
                <Table.Th ta="right">{total('saleCount')}</Table.Th>
                <Table.Th ta="right">{formatMoney(total('cash'))}</Table.Th>
                <Table.Th ta="right">{formatMoney(total('card'))}</Table.Th>
                <Table.Th ta="right">{formatMoney(total('net'))}</Table.Th>
                <Table.Th />
                <Table.Th />
              </Table.Tr>
            </Table.Tfoot>
          </Table>
        )}
      </Card>
      <Group>
        <Text size="xs" c="dimmed">
          İş günü, şubenin gün dönümü saatine (varsayılan 05:00) göre hesaplanır.
        </Text>
      </Group>
    </Stack>
  );
}
