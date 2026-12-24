import { useEffect, useMemo } from 'react';
import { Button, Group, Modal, Text } from '@mantine/core';
import { IconDownload } from '@tabler/icons-react';
import { create } from 'zustand';
import { saveBlob } from '../session';

interface PreviewState {
  file: { blob: Blob; filename: string } | null;
  show: (blob: Blob, filename: string) => void;
  close: () => void;
}

/** Açık olan PDF önizlemesi (sayfa başına tek pencere yeterli). */
export const usePdfPreview = create<PreviewState>((set) => ({
  file: null,
  show: (blob, filename) => set({ file: { blob, filename } }),
  close: () => set({ file: null }),
}));

/**
 * PDF raporu uygulamanın içinde gösterir. Yeni sekme açılır pencere engeline, doğrudan indirme de tarayıcı
 * ayarlarına takılabildiği için rapor önce burada açılır; yazdırma ve kaydetme görüntüleyicinin araç
 * çubuğundan ya da "İndir" düğmesinden yapılır.
 */
export function PdfPreviewModal() {
  const { file, close } = usePdfPreview();
  const url = useMemo(() => (file ? URL.createObjectURL(file.blob) : null), [file]);
  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  return (
    <Modal opened={!!file} onClose={close} size="90%" centered
      title={<Text fw={600}>{file?.filename}</Text>}>
      {url && (
        <iframe title={file!.filename} src={url}
          style={{ width: '100%', height: 'calc(100vh - 250px)', border: '1px solid var(--mantine-color-gray-3)', borderRadius: 6 }} />
      )}
      <Group justify="space-between" mt="sm">
        <Text size="xs" c="dimmed">
          Yazdırmak için görüntüleyicinin yazıcı simgesini kullanın.
        </Text>
        <Group gap="xs">
          <Button variant="default" onClick={close}>
            Kapat
          </Button>
          <Button leftSection={<IconDownload size={16} />} onClick={() => file && saveBlob(file.blob, file.filename)}>
            İndir
          </Button>
        </Group>
      </Group>
    </Modal>
  );
}
