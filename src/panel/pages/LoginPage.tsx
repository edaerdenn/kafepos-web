import { useState } from 'react';
import { Alert, Box, Button, Center, Paper, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import { useForm } from '@mantine/form';
import { IconAlertCircle, IconCoffee } from '@tabler/icons-react';
import { useNavigate } from 'react-router';
import { login, useSession } from '../session';

export function LoginPage() {
  const navigate = useNavigate();
  const blockedMessage = useSession((s) => s.blockedMessage);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const form = useForm({
    initialValues: { username: '', password: '' },
    validate: {
      username: (v) => (v.trim() ? null : 'Kullanıcı adı gerekli.'),
      password: (v) => (v ? null : 'Parola gerekli.'),
    },
  });

  const submit = form.onSubmit(async (values) => {
    setError(null);
    setSubmitting(true);
    try {
      await login(values.username, values.password);
      navigate('/', { replace: true });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Giriş yapılamadı.');
    } finally {
      setSubmitting(false);
    }
  });

  const message = error ?? blockedMessage;

  return (
    <Center mih="100vh" bg="kahve.0" p="md">
      <Paper w="100%" maw={400} p="xl" shadow="md" radius="lg" withBorder>
        <Stack gap="lg">
          <Stack gap={4} align="center">
            <Box c="kahve.7">
              <IconCoffee size={44} stroke={1.6} />
            </Box>
            <Title order={2}>Kafe POS</Title>
            <Text c="dimmed" size="sm">
              Yönetim paneline giriş
            </Text>
          </Stack>

          {message && (
            <Alert color="red" icon={<IconAlertCircle size={18} />} variant="light">
              {message}
            </Alert>
          )}

          <form onSubmit={submit} noValidate>
            <Stack gap="md">
              <TextInput
                label="Kullanıcı adı"
                autoComplete="username"
                autoFocus
                {...form.getInputProps('username')}
              />
              <PasswordInput label="Parola" autoComplete="current-password" {...form.getInputProps('password')} />
              <Button type="submit" fullWidth size="md" loading={submitting}>
                Giriş yap
              </Button>
            </Stack>
          </form>
        </Stack>
      </Paper>
    </Center>
  );
}
