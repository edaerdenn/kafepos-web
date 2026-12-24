import { useState } from 'react';
import { Alert, Badge, Button, Group, Loader, Modal, Stack, Table, Text, UnstyledButton } from '@mantine/core';
import { IconAlertTriangle, IconRefresh } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { formatDateTime } from '@shared/format';
import { agent, type AgentStatus, type SyncProblem } from '../agent';
import { usePos } from '../store';

const TYPE_LABEL: Record<SyncProblem['type'], string> = {
  SALE: 'Satış',
  CANCEL: 'İptal',
  CASH_SESSION: 'Kasa çekmecesi',
  EVENT: 'İşlem kaydı',
  TIME_ENTRY: 'Mesai kaydı',
};

/** Merkezin red ve bekletme kodlarının kasiyerin anlayacağı karşılıkları. */
const REASON_LABEL: Record<string, string> = {
  GECERSIZ_KAYIT: 'Kayıt eksik veya bozuk',
  BOZUK_KAYIT: 'Kayıt bu kasada okunamadı',
  KAYIT_HATASI: 'Merkez kaydı yazamadı',
  EKSIK_ALAN: 'Kayıtta eksik bilgi var',
  TOPLAM_TUTARSIZ: 'Satış toplamı tutarsız',
  SATIR_TUTARI_TUTARSIZ: 'Ürün tutarı tutarsız',
  ODEME_TUTARSIZ: 'Ödeme tutarı satışla uyuşmuyor',
  GECERSIZ_ADET: 'Geçersiz adet',
  URUN_YOK: 'Satışta ürün yok',
  URUN_BULUNAMADI: 'Ürün merkezde bulunamadı',
  PERSONEL_SUBEDE_YOK: 'Personel bu şubede kayıtlı değil',
  CEKMECE_BULUNAMADI: 'Kasa çekmecesi merkezde bulunamadı',
  MALI_FIS_NO_GECERSIZ: 'Mali fiş numarası geçersiz',
  MERKEZ_BEKLETTI: 'Bağlı olduğu kayıt merkeze henüz ulaşmadı',
  MERKEZ_TURU_BILMIYOR: 'Merkez bu kayıt türünü henüz tanımıyor (merkez güncellenince gönderilir)',
  GECERSIZ_SAAT: 'Saatler tutarsız (bitiş başlangıçtan önce)',
};

function reasonLabel(code: string | null): string {
  if (!code) return 'Bilinmeyen sebep';
  return REASON_LABEL[code] ?? code;
}

/**
 * Üst çubukta, merkeze ulaşmamış kayıt varsa kırmızı rozet. Dokununca hangi kayıtların neden
 * gönderilemediği görünür; sorun giderildikten sonra kayıt tekrar gönderilebilir.
 */
export function SyncProblemsBadge({ status }: { status?: AgentStatus }) {
  const [open, setOpen] = useState(false);
  if (!status || !status.syncProblems) return null;
  return (
    <>
      <UnstyledButton onClick={() => setOpen(true)} aria-label="Gönderilemeyen kayıtlar">
        <Badge size="lg" color="red" variant="filled" leftSection={<IconAlertTriangle size={16} />}
               style={{ cursor: 'pointer' }}>
          {status.syncProblems} kayıt gönderilemedi
        </Badge>
      </UnstyledButton>
      <SyncProblemsModal opened={open} onClose={() => setOpen(false)} />
    </>
  );
}

function SyncProblemsModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const session = usePos((s) => s.session);
  return (
    <Modal opened={opened} onClose={onClose} title="Merkeze gönderilemeyen kayıtlar" size="xl">
      {session ? (
        <ProblemList />
      ) : (
        <Text>Ayrıntıları görmek için giriş yapın.</Text>
      )}
    </Modal>
  );
}

function ProblemList() {
  const queryClient = useQueryClient();
  const problems = useQuery({ queryKey: ['sync-problems'], queryFn: agent.syncProblems });
  const retry = useMutation({
    mutationFn: async (id: string) => {
      await agent.retrySync(id);
      await agent.syncNow().catch(() => undefined); // internet yoksa kayıt kuyrukta bekler
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ['sync-problems'] });
      void queryClient.invalidateQueries({ queryKey: ['agent-status'] });
    },
  });

  if (problems.isPending) return <Loader />;
  if (problems.isError) {
    return <Alert color="red">{problems.error instanceof Error ? problems.error.message : 'Liste alınamadı.'}</Alert>;
  }
  const rows = problems.data;
  return (
    <Stack>
      <Text size="sm" c="dimmed">
        Bu kayıtlar bu kasada saklı, kaybolmadı; ama merkezdeki raporlara girmedi. Sorun sürerse şube yöneticisine
        veya teknik desteğe bildirin.
      </Text>
      {retry.isError && (
        <Alert color="red">{retry.error instanceof Error ? retry.error.message : 'Tekrar gönderilemedi.'}</Alert>
      )}
      {rows.length === 0 ? (
        <Text>Gönderilemeyen kayıt kalmadı.</Text>
      ) : (
        <Table striped verticalSpacing="sm">
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Kayıt</Table.Th>
              <Table.Th>Zaman</Table.Th>
              <Table.Th>Sebep</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {rows.map((p) => (
              <Table.Tr key={p.id}>
                <Table.Td>
                  <Text fw={600}>{TYPE_LABEL[p.type] ?? p.type}</Text>
                  {p.receiptNo && <Text size="sm">Fiş {p.receiptNo}</Text>}
                  {p.detail && <Text size="sm">{p.detail}</Text>}
                </Table.Td>
                <Table.Td>{formatDateTime(p.createdAt)}</Table.Td>
                <Table.Td>
                  <Text>{reasonLabel(p.error)}</Text>
                  <Text size="sm" c="dimmed">
                    {p.rejected ? 'Merkez reddetti' : `${p.attempts} denemedir gönderilemiyor`}
                  </Text>
                </Table.Td>
                <Table.Td>
                  <Group justify="flex-end">
                    <Button size="md" variant="light" leftSection={<IconRefresh size={18} />}
                            loading={retry.isPending && retry.variables === p.id}
                            disabled={retry.isPending && retry.variables !== p.id}
                            onClick={() => retry.mutate(p.id)}>
                      Tekrar gönder
                    </Button>
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
    </Stack>
  );
}
