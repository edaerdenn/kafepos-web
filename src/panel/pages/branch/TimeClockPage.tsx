import { useMemo, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  Select,
  SimpleGrid,
  Stack,
  Table,
  Tabs,
  Text,
  TextInput,
  Textarea,
  Tooltip,
} from '@mantine/core';
import { IconAlertTriangle, IconPencil, IconPlus, IconTrash } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { useParams } from 'react-router';
import { addDays, formatDate, formatDateTime, isoDate, mondayOf } from '@shared/format';
import { api, useSession } from '../../session';
import type { UserView } from '../../types';
import { ErrorAlert, ExportButton, LoadingBlock, PageHeader, json, useSave } from '../../components/common';
import { useBranches } from './StaffPage';

// ---------------------------------------------------------------- sunucu tipleri (server: TimeClockViews)

interface BreakView {
  id: string;
  startAt: string;
  endAt: string | null;
}

interface EntryView {
  id: string;
  userId: string;
  fullName: string;
  businessDate: string;
  clockInAt: string;
  clockOutAt: string | null;
  breaks: BreakView[];
  open: boolean;
  workedMinutes: number | null;
  breakMinutes: number;
  source: 'KASA' | 'PANEL';
  terminalName: string | null;
  correctedAt: string | null;
  correctedBy: string | null;
  /** 16 saat açık kaldığı için çıkışı giriş + 16 saat olarak kendiliğinden yazıldı */
  autoClosed: boolean;
  /** Aynı kişinin zaman olarak çakışan başka bir kaydı var */
  overlapping: boolean;
}

interface DayRow {
  date: string;
  workedMinutes: number;
  breakMinutes: number;
  entries: number;
  openEntries: number;
}

interface WeekRow {
  weekStart: string;
  weekEnd: string;
  workedMinutes: number;
  overtimeMinutes: number;
  openEntries: number;
}

interface PersonSummary {
  userId: string;
  fullName: string;
  workedMinutes: number;
  breakMinutes: number;
  overtimeMinutes: number;
  openEntries: number;
  days: DayRow[];
  weeks: WeekRow[];
}

interface Report {
  branchName: string;
  from: string;
  to: string;
  weeklyLimitHours: number;
  people: PersonSummary[];
  openEntries: EntryView[];
  overlappingEntries: EntryView[];
  autoClosedEntries: EntryView[];
}

// ---------------------------------------------------------------- yardımcılar

/** 510 → "8:30" */
function hm(minutes: number | null): string {
  if (minutes === null) return '—';
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
}

const localFormat = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Istanbul',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

/** ISO an → Türkiye saatiyle "YYYY-AA-GGTSS:DD" (datetime-local kutusu ve API için). */
function toLocalInput(value: string | null): string {
  if (!value) return '';
  return localFormat.format(new Date(value)).replace(' ', 'T');
}

function timeOnly(value: string | null): string {
  return value ? toLocalInput(value).slice(11, 16) : 'açık';
}

/** Firma yöneticisi şube seçer; şube yöneticisi kendi şubesindedir. */
function useTimeClockBranch(): [string | null, (id: string) => void, { value: string; label: string }[] | null] {
  const me = useSession((s) => s.user)!;
  const { branchId: routeBranch } = useParams();
  const branches = useBranches();
  const [picked, setPicked] = useState<string | null>(routeBranch ?? null);
  if (me.role !== 'COMPANY_MANAGER') return [me.branchId, () => undefined, null];
  const options = (branches.data ?? []).map((b) => ({ value: b.id, label: b.name }));
  return [picked ?? options[0]?.value ?? null, setPicked, options];
}

// ---------------------------------------------------------------- sayfa

export function TimeClockPage() {
  const [branchId, setBranchId, branchOptions] = useTimeClockBranch();
  const [from, setFrom] = useState(() => mondayOf(new Date()));
  const [to, setTo] = useState(() => isoDate(new Date()));
  const [userId, setUserId] = useState<string | null>(null);

  const staff = useQuery({
    queryKey: ['users', branchId],
    queryFn: () => api<UserView[]>(`/api/users?branchId=${branchId}`),
    enabled: !!branchId,
  });
  const staffOptions = (staff.data ?? [])
    .filter((u) => u.role === 'BRANCH_MANAGER' || u.role === 'BARISTA')
    .map((u) => ({ value: u.id, label: u.fullName }));

  const query = `from=${from}&to=${to}${userId ? `&userId=${userId}` : ''}`;

  return (
    <Stack gap="lg">
      <PageHeader title="Puantaj"
        description="Personelin kasada PIN ile yaptığı mesai giriş/çıkışları. Unutulan çıkışı buradan düzeltebilirsiniz; her değişiklik işlem loguna sebebiyle yazılır." />
      <Group align="flex-end" wrap="wrap">
        {branchOptions && (
          <Select label="Şube" data={branchOptions} value={branchId} allowDeselect={false}
            onChange={(v) => { if (v) { setBranchId(v); setUserId(null); } }} w={220} />
        )}
        <TextInput type="date" label="Başlangıç (iş günü)" value={from} onChange={(e) => setFrom(e.currentTarget.value)} />
        <TextInput type="date" label="Bitiş (iş günü)" value={to} onChange={(e) => setTo(e.currentTarget.value)} />
        <Select label="Personel" placeholder="Tümü" data={staffOptions} value={userId} onChange={setUserId} clearable w={220} />
        <Button variant="subtle" onClick={() => { const m = mondayOf(new Date()); setFrom(addDays(m, -7)); setTo(addDays(m, -1)); }}>
          Geçen hafta
        </Button>
      </Group>
      {!branchId ? (
        <LoadingBlock />
      ) : (
        <Tabs defaultValue="entries" keepMounted={false}>
          <Tabs.List>
            <Tabs.Tab value="entries">Kayıtlar</Tabs.Tab>
            <Tabs.Tab value="report">Rapor</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="entries" pt="md">
            <EntriesTab branchId={branchId} query={query} staffOptions={staffOptions} />
          </Tabs.Panel>
          <Tabs.Panel value="report" pt="md">
            <ReportTab branchId={branchId} query={query} from={from} to={to} />
          </Tabs.Panel>
        </Tabs>
      )}
    </Stack>
  );
}

// ---------------------------------------------------------------- kayıtlar

function EntriesTab({ branchId, query, staffOptions }: {
  branchId: string;
  query: string;
  staffOptions: { value: string; label: string }[];
}) {
  const key = ['time-entries', branchId, query];
  const entries = useQuery({ queryKey: key, queryFn: () => api<EntryView[]>(`/api/branches/${branchId}/time-entries?${query}`) });
  const [editing, setEditing] = useState<EntryView | 'new' | null>(null);
  const [deleting, setDeleting] = useState<EntryView | null>(null);

  return (
    <Stack>
      <Group justify="flex-end">
        <Button leftSection={<IconPlus size={16} />} onClick={() => setEditing('new')}>
          Elle kayıt ekle
        </Button>
      </Group>
      <ErrorAlert error={entries.error} />
      {entries.isPending ? (
        <LoadingBlock />
      ) : entries.data?.length === 0 ? (
        <Text c="dimmed">Bu aralıkta mesai kaydı yok.</Text>
      ) : (
        <Table.ScrollContainer minWidth={900} type="native">
          <Table striped highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Personel</Table.Th>
                <Table.Th>İş günü</Table.Th>
                <Table.Th>Giriş</Table.Th>
                <Table.Th>Çıkış</Table.Th>
                <Table.Th>Molalar</Table.Th>
                <Table.Th ta="right">Çalışma</Table.Th>
                <Table.Th>Kaynak</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {entries.data?.map((e) => (
                <Table.Tr key={e.id}>
                  <Table.Td>{e.fullName}</Table.Td>
                  <Table.Td>{formatDate(e.businessDate)}</Table.Td>
                  <Table.Td>{formatDateTime(e.clockInAt)}</Table.Td>
                  <Table.Td>
                    {e.open ? <Badge color="red" variant="light" miw="max-content">Açık (çıkış yok)</Badge> : formatDateTime(e.clockOutAt)}
                    {e.autoClosed && (
                      <Tooltip label="16 saat açık kaldığı için çıkış giriş + 16 saat olarak yazıldı. Düzeltebilirsiniz.">
                        <Badge ml={6} size="sm" miw="max-content" color="orange" variant="light">Otomatik kapatıldı</Badge>
                      </Tooltip>
                    )}
                    {e.overlapping && (
                      <Tooltip label="Bu kişinin aynı saatlere düşen başka bir kaydı var. Rapor süreyi bir kez sayar; birini silin veya düzeltin.">
                        <Badge ml={6} size="sm" miw="max-content" color="red" variant="filled">Çakışma</Badge>
                      </Tooltip>
                    )}
                  </Table.Td>
                  <Table.Td>
                    {e.breaks.length === 0 ? '—' : e.breaks.map((b) => `${timeOnly(b.startAt)}–${timeOnly(b.endAt)}`).join(', ')}
                  </Table.Td>
                  <Table.Td ta="right">{hm(e.workedMinutes)}</Table.Td>
                  <Table.Td>
                    <Group gap={4}>
                      <Text size="sm">{e.source === 'PANEL' ? 'Panel' : `Kasa${e.terminalName ? ` · ${e.terminalName}` : ''}`}</Text>
                      {e.correctedAt && (
                        <Tooltip label={`${formatDateTime(e.correctedAt)} · ${e.correctedBy ?? ''}`}>
                          <Badge size="sm" miw="max-content" color="blue" variant="light">Düzeltildi</Badge>
                        </Tooltip>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <Group gap={4} justify="flex-end" wrap="nowrap">
                      <ActionIcon variant="subtle" aria-label="Düzelt" onClick={() => setEditing(e)}>
                        <IconPencil size={16} />
                      </ActionIcon>
                      <ActionIcon variant="subtle" color="red" aria-label="Sil" onClick={() => setDeleting(e)}>
                        <IconTrash size={16} />
                      </ActionIcon>
                    </Group>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      )}
      {editing && (
        <EntryForm branchId={branchId} entry={editing === 'new' ? null : editing} staffOptions={staffOptions}
          onClose={() => setEditing(null)} />
      )}
      {deleting && <DeleteEntry entry={deleting} onClose={() => setDeleting(null)} />}
    </Stack>
  );
}

interface BreakDraft {
  key: string;
  id: string | null;
  startAt: string;
  endAt: string;
}

let breakSeq = 0;

function EntryForm({ branchId, entry, staffOptions, onClose }: {
  branchId: string;
  entry: EntryView | null;
  staffOptions: { value: string; label: string }[];
  onClose: () => void;
}) {
  const [userId, setUserId] = useState<string | null>(entry?.userId ?? null);
  const [clockIn, setClockIn] = useState(toLocalInput(entry?.clockInAt ?? null));
  const [clockOut, setClockOut] = useState(toLocalInput(entry?.clockOutAt ?? null));
  const [breaks, setBreaks] = useState<BreakDraft[]>(() =>
    (entry?.breaks ?? []).map((b) => ({ key: b.id, id: b.id, startAt: toLocalInput(b.startAt), endAt: toLocalInput(b.endAt) })),
  );
  const [reason, setReason] = useState('');

  const save = useSave(
    () => {
      const body = {
        userId,
        clockIn,
        clockOut: clockOut || null,
        breaks: breaks.map((b) => ({ id: b.id, startAt: b.startAt, endAt: b.endAt || null })),
        reason,
      };
      return entry
        ? api<EntryView>(`/api/time-entries/${entry.id}`, json('PUT', body))
        : api<EntryView>(`/api/branches/${branchId}/time-entries`, json('POST', body));
    },
    { success: entry ? 'Kayıt düzeltildi.' : 'Kayıt eklendi.', invalidate: [['time-entries'], ['time-report']], onDone: onClose },
  );

  const update = (key: string, patch: Partial<BreakDraft>) =>
    setBreaks((list) => list.map((b) => (b.key === key ? { ...b, ...patch } : b)));

  return (
    <Modal opened onClose={onClose} title={entry ? `Kaydı düzelt: ${entry.fullName}` : 'Elle mesai kaydı ekle'} size="lg">
      <Stack>
        {entry?.autoClosed && (
          <Alert color="orange" variant="light">
            Bu kayıt 16 saat açık kaldığı için otomatik kapatıldı. Gerçek çıkış saatini girip kaydedin.
          </Alert>
        )}
        {entry?.source === 'KASA' && (
          <Alert color="blue" variant="light">
            Bu kayıt kasadan geldi. Düzelttiğiniz değerler, kasa aynı kaydı tekrar gönderse de korunur.
          </Alert>
        )}
        {!entry && (
          <Select label="Personel" data={staffOptions} value={userId} onChange={setUserId} required searchable />
        )}
        <SimpleGrid cols={2}>
          <TextInput type="datetime-local" label="Giriş" value={clockIn} onChange={(e) => setClockIn(e.currentTarget.value)} required />
          <TextInput type="datetime-local" label="Çıkış" description="Boş bırakılırsa kayıt açık kalır"
            value={clockOut} onChange={(e) => setClockOut(e.currentTarget.value)} />
        </SimpleGrid>
        <Stack gap="xs">
          <Group justify="space-between">
            <Text fw={600} size="sm">Molalar</Text>
            <Button size="xs" variant="light" leftSection={<IconPlus size={14} />}
              onClick={() => setBreaks((list) => [...list, { key: `yeni-${++breakSeq}`, id: null, startAt: '', endAt: '' }])}>
              Mola ekle
            </Button>
          </Group>
          {breaks.length === 0 && <Text size="sm" c="dimmed">Mola yok.</Text>}
          {breaks.map((b) => (
            <Group key={b.key} align="flex-end" wrap="nowrap">
              <TextInput type="datetime-local" label="Başlangıç" value={b.startAt} style={{ flex: 1 }}
                onChange={(e) => update(b.key, { startAt: e.currentTarget.value })} />
              <TextInput type="datetime-local" label="Bitiş" value={b.endAt} style={{ flex: 1 }}
                onChange={(e) => update(b.key, { endAt: e.currentTarget.value })} />
              <ActionIcon variant="subtle" color="red" size="lg" aria-label="Molayı kaldır"
                onClick={() => setBreaks((list) => list.filter((x) => x.key !== b.key))}>
                <IconTrash size={16} />
              </ActionIcon>
            </Group>
          ))}
        </Stack>
        <Textarea label="Sebep" description="Zorunlu; işlem loguna eski ve yeni değerle birlikte yazılır."
          placeholder="Ör. çıkış yapmayı unutmuş" value={reason} onChange={(e) => setReason(e.currentTarget.value)}
          required autosize minRows={2} maxLength={300} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Vazgeç</Button>
          <Button loading={save.isPending} disabled={!clockIn || !reason.trim() || (!entry && !userId)}
            onClick={() => save.mutate(undefined)}>
            Kaydet
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function DeleteEntry({ entry, onClose }: { entry: EntryView; onClose: () => void }) {
  const [reason, setReason] = useState('');
  const remove = useSave(
    () => api<void>(`/api/time-entries/${entry.id}/delete`, json('POST', { reason })),
    { success: 'Kayıt silindi.', invalidate: [['time-entries'], ['time-report']], onDone: onClose },
  );
  return (
    <Modal opened onClose={onClose} title="Mesai kaydını sil">
      <Stack>
        <Text>
          {entry.fullName} · {formatDateTime(entry.clockInAt)} kaydı silinecek. Kayıt işlem logunda kalır.
        </Text>
        <Textarea label="Sebep" required value={reason} onChange={(e) => setReason(e.currentTarget.value)} maxLength={300} />
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>Vazgeç</Button>
          <Button color="red" loading={remove.isPending} disabled={!reason.trim()} onClick={() => remove.mutate(undefined)}>
            Sil
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

// ---------------------------------------------------------------- rapor

function ReportTab({ branchId, query, from, to }: { branchId: string; query: string; from: string; to: string }) {
  const report = useQuery({
    queryKey: ['time-report', branchId, query],
    queryFn: () => api<Report>(`/api/branches/${branchId}/time-report?${query}`),
  });
  const r = report.data;
  const totals = useMemo(() => {
    const people = r?.people ?? [];
    return {
      worked: people.reduce((s, p) => s + p.workedMinutes, 0),
      overtime: people.reduce((s, p) => s + p.overtimeMinutes, 0),
    };
  }, [r]);
  const exportPath = `/api/branches/${branchId}/time-report/export?${query}`;

  return (
    <Stack>
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          Fazla mesai: bir haftada (pazartesi–pazar) {r?.weeklyLimitHours ?? 45} saati aşan çalışma; aralığa denk gelen
          haftaların tamamı üzerinden hesaplanır. Gece yarısını geçen mesai başladığı iş gününe sayılır.
        </Text>
        <Group gap="sm">
          <ExportButton label="Excel" path={`${exportPath}&format=xlsx`} filename={`puantaj-${from}_${to}.xlsx`} />
          <ExportButton label="PDF" path={`${exportPath}&format=pdf`} filename={`puantaj-${from}_${to}.pdf`} />
        </Group>
      </Group>
      <ErrorAlert error={report.error} />
      {report.isPending || !r ? (
        <LoadingBlock />
      ) : (
        <>
          {r.openEntries.length > 0 && (
            <Alert color="orange" icon={<IconAlertTriangle size={18} />} title="Açık kalmış kayıtlar">
              {r.openEntries.map((e) => `${e.fullName} (${formatDateTime(e.clockInAt)})`).join(', ')}: çıkış yapılmamış;
              çalışma süresine katılmadı. Kayıtlar sekmesinden çıkış saatini girebilirsiniz.
            </Alert>
          )}
          {r.overlappingEntries.length > 0 && (
            <Alert color="red" icon={<IconAlertTriangle size={18} />} title="Çakışan kayıtlar">
              {r.overlappingEntries.map((e) => `${e.fullName} (${formatDateTime(e.clockInAt)})`).join(', ')}: aynı
              kişinin aynı saatlere düşen kayıtları. Çakışan süre raporda bir kez sayıldı; Kayıtlar sekmesinden birini
              silin veya düzeltin.
            </Alert>
          )}
          {r.autoClosedEntries.length > 0 && (
            <Alert color="orange" variant="light" title="Otomatik kapatılan kayıtlar">
              {r.autoClosedEntries.map((e) => `${e.fullName} (${formatDateTime(e.clockInAt)})`).join(', ')}: 16 saat
              açık kaldığı için çıkış giriş + 16 saat olarak yazıldı. Gerçek çıkış saatini Kayıtlar sekmesinden girin.
            </Alert>
          )}
          <SimpleGrid cols={{ base: 1, sm: 3 }}>
            <Card withBorder><Text size="sm" c="dimmed">Toplam çalışma</Text><Text fw={700} size="xl">{hm(totals.worked)}</Text></Card>
            <Card withBorder><Text size="sm" c="dimmed">Toplam fazla mesai</Text><Text fw={700} size="xl" c={totals.overtime > 0 ? 'red' : undefined}>{hm(totals.overtime)}</Text></Card>
            <Card withBorder><Text size="sm" c="dimmed">Açık kayıt</Text><Text fw={700} size="xl">{r.openEntries.length}</Text></Card>
          </SimpleGrid>
          {r.people.length === 0 ? (
            <Text c="dimmed">Bu aralıkta mesai kaydı yok.</Text>
          ) : (
            r.people.map((p) => (
              <Card key={p.userId} withBorder>
                <Group justify="space-between" mb="sm">
                  <Text fw={600}>{p.fullName}</Text>
                  <Group gap="xs">
                    <Badge variant="light">Çalışma {hm(p.workedMinutes)}</Badge>
                    <Badge variant="light" color="gray">Mola {hm(p.breakMinutes)}</Badge>
                    {p.overtimeMinutes > 0 && <Badge color="red">Fazla mesai {hm(p.overtimeMinutes)}</Badge>}
                    {p.openEntries > 0 && <Badge color="orange">{p.openEntries} açık kayıt</Badge>}
                  </Group>
                </Group>
                <SimpleGrid cols={{ base: 1, md: 2 }}>
                  <Table striped>
                    <Table.Thead>
                      <Table.Tr><Table.Th>İş günü</Table.Th><Table.Th ta="right">Çalışma</Table.Th><Table.Th ta="right">Mola</Table.Th><Table.Th ta="right">Kayıt</Table.Th></Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {p.days.map((d) => (
                        <Table.Tr key={d.date}>
                          <Table.Td>{formatDate(d.date)}</Table.Td>
                          <Table.Td ta="right">{hm(d.workedMinutes)}</Table.Td>
                          <Table.Td ta="right">{hm(d.breakMinutes)}</Table.Td>
                          <Table.Td ta="right">{d.entries}{d.openEntries > 0 && <Badge ml={6} size="xs" color="orange">açık</Badge>}</Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                  <Table striped>
                    <Table.Thead>
                      <Table.Tr><Table.Th>Hafta</Table.Th><Table.Th ta="right">Çalışma</Table.Th><Table.Th ta="right">Fazla mesai</Table.Th></Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {p.weeks.map((w) => (
                        <Table.Tr key={w.weekStart}>
                          <Table.Td>{formatDate(w.weekStart)} – {formatDate(w.weekEnd)}</Table.Td>
                          <Table.Td ta="right">{hm(w.workedMinutes)}</Table.Td>
                          <Table.Td ta="right" c={w.overtimeMinutes > 0 ? 'red' : undefined}>
                            {w.overtimeMinutes > 0 ? hm(w.overtimeMinutes) : '—'}
                          </Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                </SimpleGrid>
              </Card>
            ))
          )}
        </>
      )}
    </Stack>
  );
}
