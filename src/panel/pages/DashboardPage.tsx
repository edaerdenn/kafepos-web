import { Alert, Badge, Card, Group, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { IconCalendarDue, IconDeviceDesktop, IconUser } from '@tabler/icons-react';
import { formatDate } from '@shared/format';
import { useSession, type UserProfile } from '../session';

export function DashboardPage() {
  const user = useSession((s) => s.user)!;
  const isBranchStaff = user.role === 'BRANCH_MANAGER' || user.role === 'BARISTA';

  return (
    <Stack gap="lg" maw={960}>
      <Stack gap={2}>
        <Title order={2}>Hoş geldin, {user.fullName.split(' ')[0]}</Title>
        <Text c="dimmed">{user.roleLabel} olarak giriş yaptın.</Text>
      </Stack>

      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
        <Card withBorder padding="lg">
          <Group gap="xs" mb="xs">
            <IconUser size={18} />
            <Text fw={600}>Hesap</Text>
          </Group>
          <Info label="Kullanıcı adı" value={user.username} />
          <Info label="Rol" value={user.roleLabel} />
          {user.companyName && <Info label="Firma" value={user.companyName} />}
          {user.branchName && <Info label="Şube" value={user.branchName} />}
        </Card>

        {user.licenseEnd && <LicenseCard user={user} />}
      </SimpleGrid>

      {isBranchStaff && (
        <Alert variant="light" icon={<IconDeviceDesktop size={18} />} title="Satış ekranı">
          Satış ekranı kasadaki Kasa Servisi üzerinden açılır ve internet olmadan da çalışır. Kasada adınızı seçip
          PIN'inizi girerek satışa başlarsınız.
        </Alert>
      )}
    </Stack>
  );
}

function LicenseCard({ user }: { user: UserProfile }) {
  const days = user.licenseDaysLeft ?? 0;
  const color = days <= 7 ? 'red' : days <= 30 ? 'orange' : 'green';
  return (
    <Card withBorder padding="lg">
      <Group gap="xs" mb="xs" justify="space-between">
        <Group gap="xs">
          <IconCalendarDue size={18} />
          <Text fw={600}>Şube lisansı</Text>
        </Group>
        <Badge color={color} variant="light">
          {days === 0 ? 'Bugün bitiyor' : `${days} gün kaldı`}
        </Badge>
      </Group>
      <Info label="Bitiş tarihi" value={formatDate(user.licenseEnd)} />
      {days <= 7 && (
        <Text size="sm" c="red" mt="xs">
          Lisansınız yakında bitiyor. Yenilemek için bizimle iletişime geçin.
        </Text>
      )}
    </Card>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <Group justify="space-between" py={4} wrap="nowrap">
      <Text size="sm" c="dimmed">
        {label}
      </Text>
      <Text size="sm" fw={500} ta="right">
        {value}
      </Text>
    </Group>
  );
}
