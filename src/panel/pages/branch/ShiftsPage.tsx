import { useEffect, useMemo, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Modal,
  NumberInput,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import {
  IconAlertTriangle,
  IconChevronLeft,
  IconChevronRight,
  IconCopy,
  IconDeviceFloppy,
  IconPlus,
  IconSettings,
} from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { addDays, formatDate, mondayOf } from '@shared/format';
import { api, useSession } from '../../session';
import type { ShiftAssignment, ShiftTemplate, WeekPlan } from '../../types';
import { ErrorAlert, ExportButton, LoadingBlock, PageHeader, StatusBadge, json, useSave } from '../../components/common';
import { useBranchId, useBranchName } from './BranchPages';

const WEEK_LIMIT = 45;
const DAY_NAMES = ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'];

/** Düzenleme sırasında tutulan vardiya (kaydedilene kadar sadece tarayıcıda). */
interface Draft {
  key: string;
  userId: string;
  workDate: string;
  startTime: string;
  endTime: string;
  note: string;
}

/** "08:00:00" → "08:00" */
const hm = (t: string) => t.slice(0, 5);

function minutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

/** Gece yarısını geçen vardiyalar (16:00–00:00, 22:00–02:00) ertesi güne taşar. */
function shiftHours(start: string, end: string): number {
  let diff = minutes(end) - minutes(start);
  if (diff <= 0) diff += 24 * 60;
  return diff / 60;
}

function toDraft(a: ShiftAssignment): Draft {
  return { key: a.id, userId: a.userId, workDate: a.workDate, startTime: hm(a.startTime), endTime: hm(a.endTime), note: a.note ?? '' };
}

let draftSeq = 0;

export function ShiftsPage() {
  const branchId = useBranchId()!;
  const branchName = useBranchName(branchId);
  const queryClient = useQueryClient();
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date()));
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [dirty, setDirty] = useState(false);
  const [editing, setEditing] = useState<{ userId: string; workDate: string; draft: Draft | null } | null>(null);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [copyConfirm, setCopyConfirm] = useState(false);

  const key = ['shifts', branchId, weekStart];
  const plan = useQuery({
    queryKey: key,
    queryFn: () => api<WeekPlan>(`/api/branches/${branchId}/shifts?weekStart=${weekStart}`),
  });

  // Sunucudan gelen plan değişince (hafta değişti, kaydedildi) taslağı ona eşitle
  useEffect(() => {
    if (plan.data) {
      setDrafts(plan.data.assignments.map(toDraft));
      setDirty(false);
    }
  }, [plan.data]);

  const applyPlan = (result: WeekPlan) => queryClient.setQueryData(key, result);
  const save = useSave(
    () =>
      api<WeekPlan>(`/api/branches/${branchId}/shifts?weekStart=${weekStart}`, json('PUT', {
        assignments: drafts.map(({ userId, workDate, startTime, endTime, note }) => ({ userId, workDate, startTime, endTime, note })),
      })),
    { success: 'Vardiya planı kaydedildi.', invalidate: [], onDone: applyPlan },
  );
  const copy = useSave(
    () => api<WeekPlan>(`/api/branches/${branchId}/shifts/copy?from=${addDays(weekStart, -7)}&to=${weekStart}`, { method: 'POST' }),
    { success: 'Önceki haftanın planı kopyalandı.', invalidate: [], onDone: (r) => { applyPlan(r); setCopyConfirm(false); } },
  );

  const goToWeek = (target: string) => {
    if (dirty && !window.confirm('Kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?')) return;
    setWeekStart(target);
  };

  const hoursByUser = useMemo(() => {
    const m = new Map<string, number>();
    drafts.forEach((d) => m.set(d.userId, (m.get(d.userId) ?? 0) + shiftHours(d.startTime, d.endTime)));
    return m;
  }, [drafts]);

  const update = (next: Draft[]) => {
    setDrafts(next);
    setDirty(true);
  };

  const p = plan.data;
  const days = p?.days ?? [];
  const templates = p?.templates ?? [];
  const thisWeek = weekStart === mondayOf(new Date());

  return (
    <Stack gap="lg">
      <PageHeader
        title={`Vardiya planı${branchName ? `: ${branchName}` : ''}`}
        description="Hücreye tıklayarak vardiya ekleyin. Değişiklikler Kaydet'e basınca geçerli olur."
        actions={
          <>
            <Button variant="default" leftSection={<IconSettings size={16} />} onClick={() => setTemplatesOpen(true)}>
              Şablonlar
            </Button>
            <Button variant="default" leftSection={<IconCopy size={16} />} onClick={() => setCopyConfirm(true)}>
              Önceki haftayı kopyala
            </Button>
            <ExportButton label="PDF" disabled={dirty} title={dirty ? 'Önce kaydedin' : undefined}
              path={`/api/branches/${branchId}/shifts/pdf?weekStart=${weekStart}`} filename={`vardiya-${weekStart}.pdf`} />
            <Button leftSection={<IconDeviceFloppy size={16} />} disabled={!dirty} loading={save.isPending}
              onClick={() => save.mutate(undefined)}>
              Kaydet
            </Button>
          </>
        }
      />

      <Group gap="xs">
        <ActionIcon variant="default" size="lg" onClick={() => goToWeek(addDays(weekStart, -7))} aria-label="Önceki hafta">
          <IconChevronLeft size={18} />
        </ActionIcon>
        <Text fw={600} miw={220} ta="center">
          {formatDate(weekStart)} – {formatDate(addDays(weekStart, 6))}
        </Text>
        <ActionIcon variant="default" size="lg" onClick={() => goToWeek(addDays(weekStart, 7))} aria-label="Sonraki hafta">
          <IconChevronRight size={18} />
        </ActionIcon>
        {!thisWeek && (
          <Button variant="subtle" size="xs" onClick={() => goToWeek(mondayOf(new Date()))}>
            Bu hafta
          </Button>
        )}
        {dirty && (
          <Badge color="orange" variant="light">
            Kaydedilmedi
          </Badge>
        )}
      </Group>

      <ErrorAlert error={plan.error} />
      {[...hoursByUser].some(([, h]) => h > WEEK_LIMIT) && p && (
        <Alert color="orange" variant="light" icon={<IconAlertTriangle size={18} />}>
          {p.staff
            .filter((s) => (hoursByUser.get(s.id) ?? 0) > WEEK_LIMIT)
            .map((s) => `${s.fullName}: ${formatHours(hoursByUser.get(s.id) ?? 0)} saat`)
            .join(' · ')}{' '}
          — haftalık 45 saat sınırı aşılıyor.
        </Alert>
      )}

      <Card withBorder padding={0}>
        {plan.isPending || !p ? (
          <LoadingBlock />
        ) : p.staff.length === 0 ? (
          <Text c="dimmed" ta="center" p="xl">
            Bu şubede personel yok. Önce Personel sayfasından barista ekleyin.
          </Text>
        ) : (
          <Table.ScrollContainer minWidth={900}>
            <Table withColumnBorders verticalSpacing={6} layout="fixed">
              <Table.Thead>
                <Table.Tr>
                  <Table.Th w={190}>Personel</Table.Th>
                  {days.map((d, i) => (
                    <Table.Th key={d} ta="center">
                      <Text size="sm" fw={600}>
                        {DAY_NAMES[i]}
                      </Text>
                      <Text size="xs" c="dimmed">
                        {d.slice(8, 10)}.{d.slice(5, 7)}
                      </Text>
                    </Table.Th>
                  ))}
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {p.staff.map((s) => {
                  const hours = hoursByUser.get(s.id) ?? 0;
                  return (
                    <Table.Tr key={s.id}>
                      <Table.Td>
                        <Text size="sm" fw={500} truncate>
                          {s.fullName}
                        </Text>
                        <Group gap={4}>
                          <Text size="xs" c="dimmed">
                            {s.role === 'BRANCH_MANAGER' ? 'Yönetici' : 'Barista'}
                          </Text>
                          <Badge size="xs" variant="light" color={hours > WEEK_LIMIT ? 'red' : 'gray'}>
                            {formatHours(hours)} sa
                          </Badge>
                        </Group>
                      </Table.Td>
                      {days.map((d) => {
                        const cell = drafts
                          .filter((x) => x.userId === s.id && x.workDate === d)
                          .sort((a, b) => minutes(a.startTime) - minutes(b.startTime));
                        return (
                          <Table.Td key={d} p={4} style={{ verticalAlign: 'top' }}>
                            <Stack gap={4}>
                              {cell.map((x) => (
                                <ShiftChip key={x.key} draft={x} templates={templates}
                                  onClick={() => setEditing({ userId: s.id, workDate: d, draft: x })} />
                              ))}
                              <Tooltip label="Vardiya ekle" openDelay={400}>
                                <ActionIcon variant="subtle" color="gray" size="sm" style={{ alignSelf: 'center' }}
                                  onClick={() => setEditing({ userId: s.id, workDate: d, draft: null })}
                                  aria-label="Vardiya ekle">
                                  <IconPlus size={14} />
                                </ActionIcon>
                              </Tooltip>
                            </Stack>
                          </Table.Td>
                        );
                      })}
                    </Table.Tr>
                  );
                })}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        )}
      </Card>

      {p && editing && (
        <ShiftModal
          staffName={p.staff.find((s) => s.id === editing.userId)?.fullName ?? ''}
          workDate={editing.workDate}
          draft={editing.draft}
          templates={templates}
          onClose={() => setEditing(null)}
          onRemove={() => {
            update(drafts.filter((x) => x.key !== editing.draft?.key));
            setEditing(null);
          }}
          onApply={(startTime, endTime, note) => {
            const others = drafts.filter((x) => x.key !== editing.draft?.key);
            const clash = others.find((x) => x.userId === editing.userId && x.workDate === editing.workDate
              && overlaps(x.startTime, x.endTime, startTime, endTime));
            if (clash) return `Bu gün ${clash.startTime}–${clash.endTime} vardiyasıyla çakışıyor.`;
            const draft: Draft = editing.draft
              ? { ...editing.draft, startTime, endTime, note }
              : { key: `yeni-${++draftSeq}`, userId: editing.userId, workDate: editing.workDate, startTime, endTime, note };
            update([...others, draft]);
            setEditing(null);
            return null;
          }}
        />
      )}

      <TemplatesModal opened={templatesOpen} onClose={() => setTemplatesOpen(false)} branchId={branchId} />

      <Modal opened={copyConfirm} onClose={() => setCopyConfirm(false)} title="Önceki haftayı kopyala">
        <Stack>
          <Text size="sm">
            {formatDate(addDays(weekStart, -7))} haftasının vardiyaları bu haftaya kopyalanacak.
            {drafts.length > 0 && <b> Bu haftadaki {drafts.length} vardiya silinecek.</b>}
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setCopyConfirm(false)}>
              Vazgeç
            </Button>
            <Button loading={copy.isPending} onClick={() => copy.mutate(undefined)}>
              Kopyala
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}

function formatHours(h: number): string {
  return h.toLocaleString('tr-TR', { maximumFractionDigits: 1 });
}

function overlaps(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  const a0 = minutes(aStart);
  const a1 = a0 + shiftHours(aStart, aEnd) * 60;
  const b0 = minutes(bStart);
  const b1 = b0 + shiftHours(bStart, bEnd) * 60;
  return a0 < b1 && b0 < a1;
}

function templateFor(d: { startTime: string; endTime: string }, templates: ShiftTemplate[]) {
  return templates.find((t) => hm(t.startTime) === d.startTime && hm(t.endTime) === d.endTime);
}

const TEMPLATE_COLORS = ['blue', 'grape', 'teal', 'orange', 'pink', 'cyan'];

function ShiftChip({ draft, templates, onClick }: { draft: Draft; templates: ShiftTemplate[]; onClick: () => void }) {
  const t = templateFor(draft, templates);
  const color = t ? TEMPLATE_COLORS[templates.indexOf(t) % TEMPLATE_COLORS.length] : 'gray';
  return (
    <UnstyledButton onClick={onClick}
      style={{
        borderRadius: 6,
        padding: '4px 6px',
        background: `var(--mantine-color-${color}-light)`,
        color: `var(--mantine-color-${color}-light-color)`,
      }}>
      <Text size="xs" fw={600} lh={1.2}>
        {draft.startTime}–{draft.endTime}
      </Text>
      <Text size="10px" lh={1.2} truncate>
        {t?.name ?? (draft.note || 'Özel')}
      </Text>
    </UnstyledButton>
  );
}

function ShiftModal({ staffName, workDate, draft, templates, onClose, onApply, onRemove }: {
  staffName: string;
  workDate: string;
  draft: Draft | null;
  templates: ShiftTemplate[];
  onClose: () => void;
  /** Hata mesajı döndürürse pencere açık kalır. */
  onApply: (start: string, end: string, note: string) => string | null;
  onRemove: () => void;
}) {
  const [start, setStart] = useState(draft?.startTime ?? hm(templates[0]?.startTime ?? '08:00'));
  const [end, setEnd] = useState(draft?.endTime ?? hm(templates[0]?.endTime ?? '16:00'));
  const [note, setNote] = useState(draft?.note ?? '');
  const [error, setError] = useState<string | null>(null);
  const valid = /^\d{2}:\d{2}$/.test(start) && /^\d{2}:\d{2}$/.test(end) && start !== end;

  return (
    <Modal opened onClose={onClose} title={`${staffName} · ${formatDate(workDate)}`}>
      <Stack>
        {templates.length > 0 && (
          <Group gap="xs">
            {templates.map((t) => {
              const selected = hm(t.startTime) === start && hm(t.endTime) === end;
              return (
                <Button key={t.id} size="xs" variant={selected ? 'filled' : 'light'}
                  onClick={() => {
                    setStart(hm(t.startTime));
                    setEnd(hm(t.endTime));
                  }}>
                  {t.name} {hm(t.startTime)}–{hm(t.endTime)}
                </Button>
              );
            })}
          </Group>
        )}
        <Group grow>
          <TextInput type="time" label="Başlangıç" value={start} onChange={(e) => setStart(e.currentTarget.value)} />
          <TextInput type="time" label="Bitiş" value={end} onChange={(e) => setEnd(e.currentTarget.value)} />
        </Group>
        {valid && (
          <Text size="xs" c="dimmed">
            {formatHours(shiftHours(start, end))} saat
            {minutes(end) !== 0 && minutes(end) < minutes(start) ? ' (ertesi güne taşar)' : ''}
          </Text>
        )}
        <TextInput label="Not" placeholder="İsteğe bağlı (ör. açılış, depo sayımı)" value={note}
          onChange={(e) => setNote(e.currentTarget.value)} />
        {error && (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        )}
        <Group justify="space-between">
          {draft ? (
            <Button color="red" variant="subtle" onClick={onRemove}>
              Vardiyayı kaldır
            </Button>
          ) : (
            <span />
          )}
          <Group gap="xs">
            <Button variant="default" onClick={onClose}>
              Vazgeç
            </Button>
            <Button disabled={!valid} onClick={() => setError(onApply(start, end, note.trim()))}>
              {draft ? 'Güncelle' : 'Ekle'}
            </Button>
          </Group>
        </Group>
      </Stack>
    </Modal>
  );
}

// ---------------------------------------------------------------- şablonlar

function TemplatesModal({ opened, onClose, branchId }: { opened: boolean; onClose: () => void; branchId: string }) {
  const key = ['shift-templates', branchId];
  const templates = useQuery({
    queryKey: key,
    queryFn: () => api<ShiftTemplate[]>(`/api/branches/${branchId}/shift-templates`),
    enabled: opened,
  });
  const [form, setForm] = useState<{ id: string | null; name: string; start: string; end: string; sortOrder: number; active: boolean } | null>(null);
  const saveTemplate = useSave(
    () => {
      const body = { name: form!.name, startTime: form!.start, endTime: form!.end, sortOrder: form!.sortOrder, active: form!.active };
      return form!.id
        ? api(`/api/shift-templates/${form!.id}`, json('PUT', body))
        : api(`/api/branches/${branchId}/shift-templates`, json('POST', body));
    },
    { success: 'Şablon kaydedildi.', invalidate: [key, ['shifts', branchId]], onDone: () => setForm(null) },
  );

  return (
    <Modal opened={opened} onClose={onClose} title="Vardiya şablonları" size="lg">
      <Stack>
        <Text size="sm" c="dimmed">
          Şablonlar vardiya eklerken tek tıkla saat seçmeyi sağlar. Pasif şablonlar listede görünmez.
        </Text>
        <ErrorAlert error={templates.error} />
        <Table verticalSpacing="xs">
          <Table.Tbody>
            {templates.data?.map((t) => (
              <Table.Tr key={t.id}>
                <Table.Td fw={500}>{t.name}</Table.Td>
                <Table.Td>
                  {hm(t.startTime)}–{hm(t.endTime)}
                </Table.Td>
                <Table.Td>
                  <StatusBadge active={t.active} />
                </Table.Td>
                <Table.Td ta="right">
                  <Button size="xs" variant="subtle"
                    onClick={() => setForm({ id: t.id, name: t.name, start: hm(t.startTime), end: hm(t.endTime), sortOrder: t.sortOrder, active: t.active })}>
                    Düzenle
                  </Button>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
        {form ? (
          <Card withBorder>
            <Stack gap="sm">
              <Group grow>
                <TextInput label="Ad" value={form.name} onChange={(e) => setForm({ ...form, name: e.currentTarget.value })} />
                <NumberInput label="Sıra" value={form.sortOrder} min={0}
                  onChange={(v) => setForm({ ...form, sortOrder: Number(v) || 0 })} />
              </Group>
              <Group grow>
                <TextInput type="time" label="Başlangıç" value={form.start} onChange={(e) => setForm({ ...form, start: e.currentTarget.value })} />
                <TextInput type="time" label="Bitiş" value={form.end} onChange={(e) => setForm({ ...form, end: e.currentTarget.value })} />
              </Group>
              <Switch label="Aktif" checked={form.active} onChange={(e) => setForm({ ...form, active: e.currentTarget.checked })} />
              <Group justify="flex-end">
                <Button variant="default" onClick={() => setForm(null)}>
                  Vazgeç
                </Button>
                <Button loading={saveTemplate.isPending} disabled={!form.name.trim() || form.start === form.end}
                  onClick={() => saveTemplate.mutate(undefined)}>
                  Kaydet
                </Button>
              </Group>
            </Stack>
          </Card>
        ) : (
          <Button variant="light" leftSection={<IconPlus size={16} />}
            onClick={() => setForm({ id: null, name: '', start: '09:00', end: '17:00', sortOrder: (templates.data?.length ?? 0) + 1, active: true })}>
            Yeni şablon
          </Button>
        )}
      </Stack>
    </Modal>
  );
}

// ---------------------------------------------------------------- vardiyalarım (personel)

export function MyShiftsPage() {
  const me = useSession((s) => s.user)!;
  const [weekStart, setWeekStart] = useState(() => mondayOf(new Date()));
  const shifts = useQuery({
    queryKey: ['my-shifts', weekStart],
    queryFn: () => api<ShiftAssignment[]>(`/api/me/shifts?weekStart=${weekStart}`),
  });
  const total = shifts.data?.reduce((s, a) => s + a.hours, 0) ?? 0;
  const today = new Date().toLocaleDateString('sv-SE');

  return (
    <Stack gap="lg">
      <PageHeader title="Vardiyalarım" description={`${me.fullName} · ${me.branchName ?? ''}`} />
      <Group gap="xs">
        <ActionIcon variant="default" size="lg" onClick={() => setWeekStart(addDays(weekStart, -7))} aria-label="Önceki hafta">
          <IconChevronLeft size={18} />
        </ActionIcon>
        <Text fw={600} miw={220} ta="center">
          {formatDate(weekStart)} – {formatDate(addDays(weekStart, 6))}
        </Text>
        <ActionIcon variant="default" size="lg" onClick={() => setWeekStart(addDays(weekStart, 7))} aria-label="Sonraki hafta">
          <IconChevronRight size={18} />
        </ActionIcon>
        <Badge variant="light" size="lg">
          Toplam {formatHours(total)} saat
        </Badge>
      </Group>
      <ErrorAlert error={shifts.error} />
      {shifts.isPending ? (
        <LoadingBlock />
      ) : (
        <Stack gap="xs">
          {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((d, i) => {
            const list = shifts.data?.filter((a) => a.workDate === d) ?? [];
            return (
              <Card key={d} withBorder padding="sm" bg={d === today ? 'var(--mantine-color-kahve-light)' : undefined}>
                <Group justify="space-between">
                  <Group gap="sm">
                    <Text fw={600} w={36}>
                      {DAY_NAMES[i]}
                    </Text>
                    <Text size="sm" c="dimmed">
                      {formatDate(d)}
                    </Text>
                  </Group>
                  {list.length === 0 ? (
                    <Text size="sm" c="dimmed">
                      İzin
                    </Text>
                  ) : (
                    <Group gap="xs">
                      {list.map((a) => (
                        <Badge key={a.id} size="lg" variant="light">
                          {hm(a.startTime)}–{hm(a.endTime)}
                          {a.note ? ` · ${a.note}` : ''}
                        </Badge>
                      ))}
                    </Group>
                  )}
                </Group>
              </Card>
            );
          })}
        </Stack>
      )}
    </Stack>
  );
}
