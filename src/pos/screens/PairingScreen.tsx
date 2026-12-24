import { useState } from 'react';
import { Alert, Button, Center, Group, Paper, PasswordInput, Stack, Text, TextInput, ThemeIcon, Title } from '@mantine/core';
import { useForm } from '@mantine/form';
import { IconAlertCircle, IconLink } from '@tabler/icons-react';
import { useQueryClient } from '@tanstack/react-query';
import { agent } from '../agent';

/** Kasa eşleme: şube yöneticisi bu bilgisayarı şubesine kasa olarak bağlar (bir kez, internet gerekir). */
export function PairingScreen({ revoked }: { revoked: boolean }) {
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const form = useForm({
    initialValues: { terminalName: 'Ön Kasa', username: '', password: '' },
    validate: {
      terminalName: (v) => (v.trim() ? null : 'Kasaya bir ad verin.'),
      username: (v) => (v.trim() ? null : 'Kullanıcı adı gerekli.'),
      password: (v) => (v ? null : 'Parola gerekli.'),
    },
  });

  const submit = form.onSubmit(async (values) => {
    setSubmitting(true);
    setError(null);
    try {
      await agent.pair(values);
      await queryClient.invalidateQueries();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Eşleme yapılamadı.');
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <Center h="100%">
      <Paper withBorder radius="lg" p="xl" w="100%" maw={560} shadow="sm">
        <Stack gap="md">
          <Group gap="sm">
            <ThemeIcon size={44} radius="xl" variant="light">
              <IconLink size={24} />
            </ThemeIcon>
            <Title order={2}>{revoked ? 'Kasa eşlemesi kaldırıldı' : 'Bu kasa henüz eşlenmedi'}</Title>
          </Group>
          <Text c="dimmed">
            {revoked
              ? 'Bu kasa merkezden kaldırıldığı için satış yapamıyor. Şube yöneticisi kasayı yeniden eşleyebilir; gönderilmemiş satışlar korunur.'
              : 'Satış yapabilmek için bu bilgisayarın bir şubeye kasa olarak bağlanması gerekiyor. Şube yöneticisi bir kez giriş yapar; bundan sonra kasa internetsiz de çalışır.'}
          </Text>
          {error && (
            <Alert color="red" variant="light" icon={<IconAlertCircle size={18} />}>
              {error}
            </Alert>
          )}
          <form onSubmit={submit}>
            <Stack gap="sm">
              <TextInput size="lg" label="Kasa adı" description="Örn. Ön Kasa, Bar Kasası" {...form.getInputProps('terminalName')} />
              <TextInput size="lg" label="Şube yöneticisi kullanıcı adı" autoComplete="off" {...form.getInputProps('username')} />
              <PasswordInput size="lg" label="Parola" autoComplete="off" {...form.getInputProps('password')} />
              <Button type="submit" size="xl" loading={submitting} mt="sm">
                Kasayı eşle
              </Button>
            </Stack>
          </form>
        </Stack>
      </Paper>
    </Center>
  );
}
