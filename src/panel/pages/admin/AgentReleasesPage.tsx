import { useState } from 'react';
import {
  Alert, Badge, Button, Card, Code, FileInput, Group, Modal, Progress, Stack, Table, Text, TextInput, Textarea, Title,
  Tooltip,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconDeviceDesktop, IconFileZip, IconInfoCircle, IconUpload } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime } from '@shared/format';
import { ApiRequestError, NetworkError } from '@shared/http';
import { api, refreshSession, useSession } from '../../session';
import { ErrorAlert, LoadingBlock, PageHeader, json, useSave } from '../../components/common';
import { UpdateStateBadge } from '../../components/UpdateStateBadge';
import type { TerminalUpdateState } from '../../types';

/** server: AgentReleaseService.ReleaseView */
interface AgentRelease {
  id: string;
  version: string;
  sha256: string;
  sizeBytes: number;
  fileName: string;
  notes: string | null;
  status: 'ACTIVE' | 'WITHDRAWN';
  uploadedBy: string | null;
  uploadedAt: string;
  statusChangedAt: string | null;
  /** Bu sürümle çalışan aktif kasa sayısı */
  terminalCount: number;
}

/** server: AgentReleaseService.TerminalVersionView */
interface TerminalVersion extends TerminalUpdateState {
  id: string;
  companyName: string;
  branchName: string;
  code: number;
  name: string;
  appVersion: string | null;
  lastSyncAt: string | null;
}

const RELEASES = '/api/platform/agent-releases';
const MAX_BYTES = 300 * 1024 * 1024;
const KEY = ['platform', 'agent-releases'];

function formatSize(bytes: number): string {
  return `${(bytes / (1024 * 1024)).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MB`;
}

/** Sürüm karşılaştırma (sunucudaki AgentVersion ile aynı kural, ön sürüm eki basitçe metin olarak). */
function compareVersions(a: string, b: string): number {
  const [aMain, aPre] = a.split('-', 2);
  const [bMain, bPre] = b.split('-', 2);
  const an = aMain.split('.').map(Number);
  const bn = bMain.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((an[i] ?? 0) !== (bn[i] ?? 0)) return (an[i] ?? 0) - (bn[i] ?? 0);
  if (aPre === bPre) return 0;
  if (!aPre) return 1;
  if (!bPre) return -1;
  return aPre.localeCompare(bPre, 'en', { numeric: true });
}

/**
 * Paketi yükleme yüzdesiyle gönderir (fetch yükleme ilerlemesi veremediği için XMLHttpRequest).
 * Erişim anahtarının süresi dolmuşsa bir kez yenileyip tekrar dener.
 */
function uploadRelease(file: File, version: string, notes: string, onProgress: (percent: number) => void) {
  const send = () =>
    new Promise<{ status: number; body: string }>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', RELEASES);
      const token = useSession.getState().accessToken;
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) onProgress(Math.round((e.loaded * 100) / e.total));
      };
      xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText });
      xhr.onerror = () => reject(new NetworkError());
      const form = new FormData();
      form.append('file', file);
      if (version.trim()) form.append('version', version.trim());
      if (notes.trim()) form.append('notes', notes.trim());
      xhr.send(form);
    });

  return (async () => {
    let result = await send();
    if (result.status === 401 && (await refreshSession())) {
      onProgress(0);
      result = await send();
    }
    let body: unknown = undefined;
    try {
      body = result.body ? JSON.parse(result.body) : undefined;
    } catch {
      body = { message: result.body };
    }
    if (result.status >= 400) {
      throw new ApiRequestError(result.status, (body as { code?: string; message?: string }) ?? {});
    }
    return body as AgentRelease;
  })();
}

export function AgentReleasesPage() {
  const releases = useQuery({ queryKey: KEY, queryFn: () => api<AgentRelease[]>(RELEASES) });
  const terminals = useQuery({
    queryKey: [...KEY, 'terminals'],
    queryFn: () => api<TerminalVersion[]>(`${RELEASES}/terminals`),
    refetchInterval: 60_000,
  });
  const [withdrawing, setWithdrawing] = useState<AgentRelease | null>(null);
  const changeStatus = useSave(
    ({ release, action }: { release: AgentRelease; action: 'withdraw' | 'reactivate' }) =>
      api<AgentRelease>(`${RELEASES}/${release.id}/${action}`, json('POST', {})),
    {
      success: 'Sürüm durumu güncellendi.',
      invalidate: [KEY],
      onDone: () => setWithdrawing(null),
    },
  );

  const latest = releases.data
    ?.filter((r) => r.status === 'ACTIVE')
    .map((r) => r.version)
    .sort(compareVersions)
    .at(-1);

  return (
    <Stack gap="lg">
      <PageHeader
        title="Kasa Sürümleri"
        description="Kasa Servisi güncellemeleri. Yayındaki en yeni sürüm, kasalara saatlik kontrolde iner ve kasa kapalıyken kurulur."
      />
      <UploadCard />
      <ErrorAlert error={releases.error} />
      <Card withBorder padding={0}>
        {releases.isPending ? (
          <LoadingBlock />
        ) : (
          <Table verticalSpacing="sm" highlightOnHover>
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Sürüm</Table.Th>
                <Table.Th>Boyut</Table.Th>
                <Table.Th>Yüklenme</Table.Th>
                <Table.Th>Kasa</Table.Th>
                <Table.Th>Durum</Table.Th>
                <Table.Th>SHA-256</Table.Th>
                <Table.Th />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {releases.data?.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={7}>
                    <Text c="dimmed" ta="center" py="md">
                      Henüz sürüm yüklenmedi.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {releases.data?.map((r) => (
                <Table.Tr key={r.id} opacity={r.status === 'ACTIVE' ? 1 : 0.6}>
                  <Table.Td>
                    <Text fw={600}>{r.version}</Text>
                    {r.notes && (
                      <Text size="xs" c="dimmed" maw={320} lineClamp={2}>
                        {r.notes}
                      </Text>
                    )}
                  </Table.Td>
                  <Table.Td>{formatSize(r.sizeBytes)}</Table.Td>
                  <Table.Td>
                    <Text size="sm">{formatDateTime(r.uploadedAt)}</Text>
                    <Text size="xs" c="dimmed">
                      {r.uploadedBy ?? '—'}
                    </Text>
                  </Table.Td>
                  <Table.Td>{r.terminalCount}</Table.Td>
                  <Table.Td>
                    {r.status === 'ACTIVE' ? (
                      <Badge color="green" variant="light">
                        {r.version === latest ? 'Yayında (en yeni)' : 'Yayında'}
                      </Badge>
                    ) : (
                      <Badge color="gray" variant="light">
                        Geri çekildi
                      </Badge>
                    )}
                  </Table.Td>
                  <Table.Td>
                    <Tooltip label={r.sha256}>
                      <Code>{r.sha256.slice(0, 12)}…</Code>
                    </Tooltip>
                  </Table.Td>
                  <Table.Td>
                    {r.status === 'ACTIVE' ? (
                      <Button size="xs" variant="light" color="red" onClick={() => setWithdrawing(r)}>
                        Geri çek
                      </Button>
                    ) : (
                      <Button size="xs" variant="light" loading={changeStatus.isPending}
                        onClick={() => changeStatus.mutate({ release: r, action: 'reactivate' })}>
                        Yeniden yayınla
                      </Button>
                    )}
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>

      <Title order={3}>Kasaların sürümleri</Title>
      <Text c="dimmed" size="sm" mt={-12}>
        Her kasanın son bağlantısında bildirdiği Kasa Servisi sürümü ve güncellemesinin durumu. Ayrıntı için
        güncelleme durumunun üzerine gelin.
      </Text>
      <ErrorAlert error={terminals.error} />
      <Card withBorder padding={0}>
        {terminals.isPending ? (
          <LoadingBlock />
        ) : (
          <Table verticalSpacing="xs">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Firma</Table.Th>
                <Table.Th>Şube</Table.Th>
                <Table.Th>Kasa</Table.Th>
                <Table.Th>Sürüm</Table.Th>
                <Table.Th>Güncelleme</Table.Th>
                <Table.Th>Son bağlantı</Table.Th>
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {terminals.data?.length === 0 && (
                <Table.Tr>
                  <Table.Td colSpan={6}>
                    <Text c="dimmed" ta="center" py="md">
                      Eşlenmiş kasa yok.
                    </Text>
                  </Table.Td>
                </Table.Tr>
              )}
              {terminals.data?.map((t) => (
                <Table.Tr key={t.id}>
                  <Table.Td>{t.companyName}</Table.Td>
                  <Table.Td>{t.branchName}</Table.Td>
                  <Table.Td>
                    <Group gap="xs" wrap="nowrap">
                      <IconDeviceDesktop size={16} />
                      <Text size="sm">
                        K{t.code} · {t.name}
                      </Text>
                    </Group>
                  </Table.Td>
                  <Table.Td>
                    <VersionBadge version={t.appVersion} latest={latest} />
                  </Table.Td>
                  <Table.Td>
                    <UpdateStateBadge state={t} />
                  </Table.Td>
                  <Table.Td>{formatDateTime(t.lastSyncAt)}</Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        )}
      </Card>

      <Modal opened={!!withdrawing} onClose={() => setWithdrawing(null)} title={`${withdrawing?.version} geri çekilsin mi?`}>
        <Stack>
          <Text size="sm">
            Geri çekilen sürüm hiçbir kasaya önerilmez ve indirilemez. Bu sürümü zaten kurmuş kasalar onu kullanmaya devam
            eder; sorunlu bir sürümü düzeltmek için daha yüksek numaralı yeni bir sürüm yükleyin.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setWithdrawing(null)}>
              Vazgeç
            </Button>
            <Button color="red" loading={changeStatus.isPending}
              onClick={() => withdrawing && changeStatus.mutate({ release: withdrawing, action: 'withdraw' })}>
              Geri çek
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}

function VersionBadge({ version, latest }: { version: string | null; latest?: string }) {
  if (!version) {
    return (
      <Badge color="gray" variant="light" miw="max-content">
        Bilinmiyor
      </Badge>
    );
  }
  const valid = /^\d+\.\d+\.\d+(-[0-9A-Za-z.]+)?$/.test(version);
  const color = !valid || !latest ? 'gray' : compareVersions(version, latest) >= 0 ? 'green' : 'orange';
  return (
    <Badge color={color} variant="light" miw="max-content" style={{ textTransform: 'none' }}>
      {version}
    </Badge>
  );
}

function UploadCard() {
  const queryClient = useQueryClient();
  const [file, setFile] = useState<File | null>(null);
  const [version, setVersion] = useState('');
  const [notes, setNotes] = useState('');
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const choose = (f: File | null) => {
    setFile(f);
    setError(null);
    const match = f?.name.match(/^KafePosKasa-(.+)\.zip$/i);
    if (match) setVersion(match[1]);
  };

  const upload = async () => {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError(`Paket en fazla ${formatSize(MAX_BYTES)} olabilir.`);
      return;
    }
    setError(null);
    setProgress(0);
    try {
      const release = await uploadRelease(file, version, notes, setProgress);
      notifications.show({ color: 'green', message: `${release.version} yüklendi ve yayında.` });
      setFile(null);
      setVersion('');
      setNotes('');
      void queryClient.invalidateQueries({ queryKey: KEY });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Yükleme başarısız.');
    } finally {
      setProgress(null);
    }
  };

  const uploading = progress !== null;
  return (
    <Card withBorder>
      <Stack gap="sm">
        <Group gap="xs">
          <IconUpload size={18} />
          <Text fw={600}>Yeni sürüm yükle</Text>
        </Group>
        <Alert variant="light" icon={<IconInfoCircle size={18} />}>
          Paket <Code>scripts\build-kasa-paket.ps1 -Surum 1.2.0</Code> ile üretilen{' '}
          <Code>dist\kasa\KafePosKasa-1.2.0.zip</Code> dosyasıdır. SHA-256 özeti sunucuda hesaplanır; kasalar indirdikleri
          dosyayı bununla doğrular. Yüklenen sürüm hemen yayına girer.
        </Alert>
        <Group align="flex-end" grow>
          <FileInput label="Paket (zip)" placeholder="KafePosKasa-x.y.z.zip" accept=".zip,application/zip"
            leftSection={<IconFileZip size={16} />} value={file} onChange={choose} clearable disabled={uploading} />
          <TextInput label="Sürüm" description="Boş bırakılırsa paketten okunur" placeholder="1.2.0" value={version}
            onChange={(e) => setVersion(e.currentTarget.value)} disabled={uploading} />
        </Group>
        <Textarea label="Sürüm notu" description="İsteğe bağlı" autosize minRows={2} maxLength={2000} value={notes}
          onChange={(e) => setNotes(e.currentTarget.value)} disabled={uploading} />
        {uploading && <Progress value={progress} animated striped size="lg" />}
        {error && (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button leftSection={<IconUpload size={16} />} disabled={!file} loading={uploading} onClick={() => void upload()}>
            {uploading ? `Yükleniyor %${progress}` : 'Yükle ve yayınla'}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}
