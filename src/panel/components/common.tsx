import { useState, type ReactNode } from 'react';
import { Alert, Badge, Button, Center, Group, Loader, Stack, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconAlertCircle, IconFileSpreadsheet, IconFileTypePdf } from '@tabler/icons-react';
import { useMutation, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { ApiRequestError } from '@shared/http';
import { fetchFile, saveBlob } from '../session';
import { usePdfPreview } from './PdfPreview';

/** Sayfa başlığı: başlık, kısa açıklama ve sağda işlem butonları. */
export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: ReactNode }) {
  return (
    <Group justify="space-between" align="flex-end" wrap="wrap" gap="md">
      <Stack gap={2}>
        <Title order={2}>{title}</Title>
        {description && (
          <Text c="dimmed" size="sm">
            {description}
          </Text>
        )}
      </Stack>
      {actions && <Group gap="sm">{actions}</Group>}
    </Group>
  );
}

export function LoadingBlock() {
  return (
    <Center p="xl">
      <Loader />
    </Center>
  );
}

export function ErrorAlert({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <Alert color="red" icon={<IconAlertCircle size={18} />} variant="light">
      {error instanceof Error ? error.message : 'Bir hata oluştu.'}
    </Alert>
  );
}

/** Tablolarda rozet yazısı kısalmasın (dar sütunda "364 GÜN KA…" olmasın). */
const NO_SHRINK = { minWidth: 'max-content' } as const;

export function StatusBadge({ active, activeLabel = 'Aktif', inactiveLabel = 'Pasif' }: {
  active: boolean;
  activeLabel?: string;
  inactiveLabel?: string;
}) {
  return (
    <Badge color={active ? 'green' : 'gray'} variant="light" style={NO_SHRINK}>
      {active ? activeLabel : inactiveLabel}
    </Badge>
  );
}

/** Lisansın bitmesine kalan güne göre renkli rozet. */
export function LicenseBadge({ daysLeft }: { daysLeft: number }) {
  if (daysLeft < 0) {
    return (
      <Badge color="red" variant="light" style={NO_SHRINK}>
        Süresi doldu
      </Badge>
    );
  }
  const color = daysLeft <= 7 ? 'red' : daysLeft <= 30 ? 'orange' : 'green';
  return (
    <Badge color={color} variant="light" style={NO_SHRINK}>
      {daysLeft === 0 ? 'Bugün bitiyor' : `${daysLeft} gün kaldı`}
    </Badge>
  );
}

/** Formlardaki alan hatalarını (sunucudan gelen) Mantine formuna aktarmak için. */
export function fieldErrors(error: unknown): Record<string, string> {
  return error instanceof ApiRequestError ? error.fields : {};
}

/**
 * Kaydetme işlemi: başarıda bildirim gösterir ve ilgili listeleri yeniler; hatada sunucunun Türkçe mesajını gösterir.
 */
export function useSave<TVars, TResult>(
  fn: (vars: TVars) => Promise<TResult>,
  { success, invalidate, onDone }: { success: string; invalidate: QueryKey[]; onDone?: (result: TResult) => void },
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: (result) => {
      notifications.show({ color: 'green', message: success });
      invalidate.forEach((key) => void queryClient.invalidateQueries({ queryKey: key }));
      onDone?.(result);
    },
    onError: (error) => {
      notifications.show({ color: 'red', title: 'Kaydedilemedi', message: (error as Error).message });
    },
  });
}

/** JSON gövdeli istek seçenekleri. */
export function json(method: 'POST' | 'PUT', body: unknown): RequestInit {
  return { method, body: JSON.stringify(body) };
}

/**
 * PDF / Excel / CSV çıktısı: PDF uygulama içinde önizlenir (tarayıcı PDF gösteremiyorsa indirilir), diğerleri indirilir.
 * Hazırlanırken düğme döner; hata olursa sunucunun mesajı gösterilir (sessizce kaybolmaz).
 */
export function useExport() {
  const [pending, setPending] = useState<string | null>(null);
  const showPdf = usePdfPreview((s) => s.show);
  const run = async (path: string, filename: string) => {
    setPending(path);
    try {
      const blob = await fetchFile(path);
      if (filename.endsWith('.pdf') && navigator.pdfViewerEnabled !== false) {
        showPdf(blob, filename);
      } else {
        saveBlob(blob, filename);
        notifications.show({ color: 'green', message: `${filename} indiriliyor (İndirilenler klasörü).` });
      }
    } catch (error) {
      notifications.show({
        color: 'red',
        title: 'Dosya oluşturulamadı',
        message: error instanceof Error ? error.message : 'Bilinmeyen hata.',
      });
    } finally {
      setPending(null);
    }
  };
  return { run, isPending: (path: string) => pending === path };
}

const EXPORT_ICONS = { pdf: IconFileTypePdf, xlsx: IconFileSpreadsheet };

export function ExportButton({ path, filename, label, disabled, title, size }: {
  path: string;
  filename: string;
  label: string;
  disabled?: boolean;
  title?: string;
  size?: 'xs' | 'sm';
}) {
  const exporter = useExport();
  const Icon = EXPORT_ICONS[filename.endsWith('.pdf') ? 'pdf' : 'xlsx'];
  return (
    <Button variant="default" size={size} leftSection={<Icon size={16} />} disabled={disabled} title={title}
      loading={exporter.isPending(path)} onClick={() => void exporter.run(path, filename)}>
      {label}
    </Button>
  );
}
