import { AppShell, Badge, Burger, Group, Menu, NavLink, Stack, Text, UnstyledButton } from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { IconChevronDown, IconCoffee, IconLogout } from '@tabler/icons-react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { logout, useSession } from '../session';
import { isActive, navigationFor } from '../navigation';
import { PdfPreviewModal } from '../components/PdfPreview';

export function PanelLayout() {
  const user = useSession((s) => s.user)!;
  const [opened, { toggle, close }] = useDisclosure();
  const location = useLocation();
  const navigate = useNavigate();
  const items = navigationFor(user.role);

  const scope = [user.companyName, user.branchName].filter(Boolean).join(' · ') || 'Platform';

  return (
    <AppShell
      header={{ height: 60 }}
      navbar={{ width: 260, breakpoint: 'sm', collapsed: { mobile: !opened } }}
      padding="lg"
    >
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" aria-label="Menüyü aç" />
            <IconCoffee size={26} color="var(--mantine-color-kahve-7)" />
            <Text fw={700} size="lg">
              Kafe POS
            </Text>
            <Text c="dimmed" size="sm" visibleFrom="sm" truncate>
              {scope}
            </Text>
          </Group>

          <Menu position="bottom-end" width={220}>
            <Menu.Target>
              <UnstyledButton aria-label="Kullanıcı menüsü">
                <Group gap={6} wrap="nowrap">
                  <Stack gap={0} align="flex-end" visibleFrom="xs">
                    <Text size="sm" fw={600} lh={1.2}>
                      {user.fullName}
                    </Text>
                    <Text size="xs" c="dimmed" lh={1.2}>
                      {user.roleLabel}
                    </Text>
                  </Stack>
                  <IconChevronDown size={16} />
                </Group>
              </UnstyledButton>
            </Menu.Target>
            <Menu.Dropdown>
              <Menu.Label>{user.username}</Menu.Label>
              <Menu.Item leftSection={<IconLogout size={16} />} color="red" onClick={() => void logout()}>
                Çıkış yap
              </Menu.Item>
            </Menu.Dropdown>
          </Menu>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="sm">
        <Stack gap={2}>
          {items.map((item) =>
            item.path ? (
              <NavLink
                key={item.label}
                label={item.label}
                active={isActive(item.path, location.pathname)}
                onClick={() => {
                  navigate(item.path!);
                  close();
                }}
              />
            ) : (
              <NavLink
                key={item.label}
                label={item.label}
                disabled
                rightSection={
                  <Badge size="xs" variant="light" color="gray">
                    {item.comingIn}
                  </Badge>
                }
              />
            ),
          )}
        </Stack>
      </AppShell.Navbar>

      <AppShell.Main bg="gray.0">
        <Outlet />
      </AppShell.Main>
      <PdfPreviewModal />
    </AppShell>
  );
}
