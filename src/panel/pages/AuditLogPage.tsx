import { useState } from 'react';
import {
  Badge,
  Card,
  Group,
  Pagination,
  ScrollArea,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { addDays, formatDateTime, isoDate, istanbulDayStart } from '@shared/format';
import { api, useSession } from '../session';
import { ErrorAlert, ExportButton, LoadingBlock, PageHeader } from '../components/common';

/** server: AuditLogView */
interface AuditLog {
  id: number;
  occurredAt: string;
  receivedAt: string;
  action: string;
  actionLabel: string;
  success: boolean;
  companyName: string | null;
  branchName: string | null;
  terminalName: string | null;
  username: string | null;
  userRole: string | null;
  entityType: string | null;
  entityId: string | null;
  details: string | null;
  ip: string | null;
}

interface AuditLogPage {
  items: AuditLog[];
  page: number;
  size: number;
  total: number;
}

interface Option {
  id: string;
  name: string;
}

/** server: AuditLogQueryService.FilterOptions (olay tipleri ve Türkçe adları sunucudan gelir) */
interface FilterOptions {
  companies: Option[];
  branches: Option[];
  terminals: (Option & { branchId: string })[];
  users: Option[];
  actions: { value: string; label: string }[];
}

interface Filters {
  companyId: string | null;
  branchId: string | null;
  terminalId: string | null;
  userId: string | null;
  action: string | null;
  /** YYYY-AA-GG, boşsa sınır yok */
  from: string;
  to: string;
}

const NO_FILTER: Filters = {
  companyId: null,
  branchId: null,
  terminalId: null,
  userId: null,
  action: null,
  from: '',
  to: '',
};

const ROLE_LABELS: Record<string, string> = {
  PLATFORM_ADMIN: 'Admin',
  COMPANY_MANAGER: 'Firma yön.',
  BRANCH_MANAGER: 'Şube yön.',
  BARISTA: 'Barista',
};

const REASON_LABELS: Record<string, string> = {
  PAROLA_HATALI: 'Parola hatalı',
  KULLANICI_YOK: 'Kullanıcı yok',
  KULLANICI_PASIF: 'Kullanıcı pasif',
  COK_FAZLA_DENEME: 'Çok fazla deneme',
  LISANS_SURESI_DOLDU: 'Lisans süresi dolmuş',
  LISANS_BASLAMADI: 'Lisans başlamamış',
  SUBE_ASKIDA: 'Şube askıda',
  FIRMA_ASKIDA: 'Firma askıda',
  KULLANILMIS_ANAHTAR: 'Kullanılmış anahtar',
};

const PAGE_SIZE = 25;

/** Liste ve CSV aynı filtrelerle istenir. Günler Türkiye saatine göredir, bitiş günü dahildir. */
function filterParams(f: Filters): string {
  const params = new URLSearchParams();
  if (f.companyId) params.set('companyId', f.companyId);
  if (f.branchId) params.set('branchId', f.branchId);
  if (f.terminalId) params.set('terminalId', f.terminalId);
  if (f.userId) params.set('userId', f.userId);
  if (f.action) params.set('action', f.action);
  if (f.from) params.set('from', istanbulDayStart(f.from));
  if (f.to) params.set('to', istanbulDayStart(addDays(f.to, 1)));
  return params.toString();
}

function toSelect(options: Option[] | undefined) {
  return options?.map((o) => ({ value: o.id, label: o.name })) ?? [];
}

export function AuditLogPage() {
  const isAdmin = useSession((s) => s.user?.role === 'PLATFORM_ADMIN');
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState<Filters>(NO_FILTER);
  const change = (patch: Partial<Filters>) => {
    setFilters((current) => ({ ...current, ...patch }));
    setPage(1);
  };

  const options = useQuery({
    queryKey: ['audit-log-filters', filters.companyId],
    queryFn: () =>
      api<FilterOptions>(`/api/audit-logs/filters${filters.companyId ? `?companyId=${filters.companyId}` : ''}`),
  });

  const params = filterParams(filters);
  const query = useQuery({
    queryKey: ['audit-logs', params, page],
    queryFn: () => {
      const pageParams = new URLSearchParams(params);
      pageParams.set('page', String(page - 1));
      pageParams.set('size', String(PAGE_SIZE));
      return api<AuditLogPage>(`/api/audit-logs?${pageParams}`);
    },
    placeholderData: keepPreviousData,
  });

  const totalPages = query.data ? Math.max(1, Math.ceil(query.data.total / PAGE_SIZE)) : 1;
  // Admin, şube ve kasa seçmeden önce firmayı seçer
  const noCompany = isAdmin && !filters.companyId;
  const terminals = options.data?.terminals.filter((t) => !filters.branchId || t.branchId === filters.branchId);

  return (
    <Stack gap="lg">
      <PageHeader title="İşlem Logları" description="Sistemde yapılan tüm işlemler. Kayıtlar silinemez ve değiştirilemez."
        actions={
          <ExportButton label="CSV indir" path={`/api/audit-logs/csv?${params}`}
            filename={`islem-loglari-${isoDate(new Date())}.csv`} disabled={!query.data?.total}
            title="Filtreye uyan tüm kayıtları (bütün sayfalar) Excel'de açılan CSV dosyası olarak indirir" />
        } />

      <Card withBorder>
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 4 }}>
          {isAdmin && (
            <Select label="Firma" placeholder="Tüm firmalar" clearable searchable
              data={toSelect(options.data?.companies)} value={filters.companyId}
              onChange={(companyId) => change({ companyId, branchId: null, terminalId: null, userId: null })} />
          )}
          <Select label="Şube" placeholder={noCompany ? 'Önce firma seçin' : 'Tüm şubeler'} clearable
            disabled={noCompany} data={toSelect(options.data?.branches)} value={filters.branchId}
            onChange={(branchId) => change({ branchId, terminalId: null })} />
          <Select label="Kasa" placeholder={noCompany ? 'Önce firma seçin' : 'Tüm kasalar'} clearable
            disabled={noCompany} data={toSelect(terminals)} value={filters.terminalId}
            onChange={(terminalId) => change({ terminalId })} />
          <Select label="Kullanıcı" placeholder="Tüm kullanıcılar" clearable searchable
            data={toSelect(options.data?.users)} value={filters.userId} onChange={(userId) => change({ userId })} />
          <Select label="Olay tipi" placeholder="Tümü" clearable searchable data={options.data?.actions ?? []}
            value={filters.action} onChange={(action) => change({ action })} />
          <TextInput type="date" label="Başlangıç" value={filters.from} max={filters.to || undefined}
            onChange={(e) => change({ from: e.currentTarget.value })} />
          <TextInput type="date" label="Bitiş" value={filters.to} min={filters.from || undefined}
            onChange={(e) => change({ to: e.currentTarget.value })} />
        </SimpleGrid>
      </Card>

      <ErrorAlert error={query.error ?? options.error} />

      <Card withBorder padding={0}>
        {query.isPending ? (
          <LoadingBlock />
        ) : (
          <ScrollArea>
            <Table striped highlightOnHover verticalSpacing="sm" miw={900}>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Zaman</Table.Th>
                  <Table.Th>Olay</Table.Th>
                  <Table.Th>Kullanıcı</Table.Th>
                  <Table.Th>Firma / Şube / Kasa</Table.Th>
                  <Table.Th>Ayrıntı</Table.Th>
                  <Table.Th>IP</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {query.data?.items.length === 0 && (
                  <Table.Tr>
                    <Table.Td colSpan={6}>
                      <Text c="dimmed" ta="center" py="md">
                        Kayıt bulunamadı.
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                )}
                {query.data?.items.map((log) => (
                  <Table.Tr key={log.id}>
                    <Table.Td>
                      <Text size="sm" style={{ whiteSpace: 'nowrap' }}>
                        {formatDateTime(log.occurredAt)}
                      </Text>
                    </Table.Td>
                    <Table.Td>
                      <Badge color={log.success ? 'green' : 'red'} variant="light">
                        {log.actionLabel}
                      </Badge>
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{log.username ?? '—'}</Text>
                      {log.userRole && (
                        <Text size="xs" c="dimmed">
                          {ROLE_LABELS[log.userRole] ?? log.userRole}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{log.companyName ?? 'Platform'}</Text>
                      {(log.branchName || log.terminalName) && (
                        <Text size="xs" c="dimmed">
                          {[log.branchName, log.terminalName].filter(Boolean).join(' · ')}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <Details json={log.details} />
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm" c="dimmed">
                        {log.ip ?? '—'}
                      </Text>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </ScrollArea>
        )}
      </Card>

      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          Toplam {query.data?.total ?? 0} kayıt
        </Text>
        <Pagination total={totalPages} value={page} onChange={setPage} />
      </Group>
    </Stack>
  );
}

function Details({ json }: { json: string | null }) {
  if (!json) return <Text size="sm">—</Text>;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(json) as Record<string, unknown>;
  } catch {
    return <Text size="sm">{json}</Text>;
  }
  const reason = typeof parsed.sebep === 'string' ? (REASON_LABELS[parsed.sebep] ?? parsed.sebep) : null;
  return (
    <Tooltip label={json} multiline maw={360} withArrow>
      <Text size="sm">{reason ?? 'Ayrıntı'}</Text>
    </Tooltip>
  );
}
