import { useState } from 'react';
import { ActionIcon, Button, Group, Modal, SimpleGrid, Stack, Text, UnstyledButton } from '@mantine/core';
import { IconMinus, IconPlus } from '@tabler/icons-react';
import { formatKurus } from '@shared/format';
import type { OptionGroup, Product } from '../agent';
import { groupHint, unitPrice, type CartLine } from '../store';
import classes from './pos.module.css';

/** Seçenekli ürün: boy, süt, ekstra... Zorunlu gruplar seçilmeden sepete eklenmez. */
export function OptionsModal({ product, groups, onClose, onAdd }: {
  product: Product | null;
  groups: OptionGroup[];
  onClose: () => void;
  onAdd: (options: CartLine['options'], quantity: number) => void;
}) {
  const [selected, setSelected] = useState<Record<string, string[]>>({});
  const [quantity, setQuantity] = useState(1);

  const productGroups = product
    ? product.optionGroupIds.map((id) => groups.find((g) => g.id === id)).filter((g): g is OptionGroup => !!g)
    : [];

  const toggle = (group: OptionGroup, itemId: string) => {
    setSelected((prev) => {
      const current = prev[group.id] ?? [];
      if (current.includes(itemId)) {
        return { ...prev, [group.id]: current.filter((id) => id !== itemId) };
      }
      if (group.maxSelect === 1) return { ...prev, [group.id]: [itemId] };
      if (current.length >= group.maxSelect) return prev;
      return { ...prev, [group.id]: [...current, itemId] };
    });
  };

  const options: CartLine['options'] = productGroups.flatMap((g) =>
    (selected[g.id] ?? []).map((id) => {
      const item = g.items.find((i) => i.id === id)!;
      return { groupName: g.name, id: item.id, name: item.name, priceDeltaKurus: item.priceDeltaKurus };
    }),
  );
  const missing = productGroups.filter((g) => (selected[g.id]?.length ?? 0) < g.minSelect);
  const unit = product ? unitPrice({ product, options }) : 0;

  return (
    <Modal opened={product !== null} onClose={onClose} size="xl" centered
      title={<Text fw={700} size="xl">{product?.name}</Text>}>
      <Stack gap="lg">
        {productGroups.map((g) => (
          <Stack key={g.id} gap="xs">
            <Group gap="xs">
              <Text fw={600} size="lg">
                {g.name}
              </Text>
              <Text size="sm" c={missing.includes(g) ? 'red' : 'dimmed'}>
                {groupHint(g)}
              </Text>
            </Group>
            <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
              {g.items.map((item) => (
                <UnstyledButton key={item.id} className={classes.option}
                  data-selected={selected[g.id]?.includes(item.id) || undefined} onClick={() => toggle(g, item.id)}>
                  <Text fw={600}>{item.name}</Text>
                  <Text size="sm" c="dimmed">
                    {item.priceDeltaKurus > 0 ? `+${formatKurus(item.priceDeltaKurus)}` : 'Ücretsiz'}
                  </Text>
                </UnstyledButton>
              ))}
            </SimpleGrid>
          </Stack>
        ))}

        <Group justify="space-between" mt="sm">
          <Group gap="sm">
            <ActionIcon size={52} radius="xl" variant="default" onClick={() => setQuantity((q) => Math.max(1, q - 1))}
              aria-label="Azalt">
              <IconMinus />
            </ActionIcon>
            <Text fz={28} fw={700} w={40} ta="center">
              {quantity}
            </Text>
            <ActionIcon size={52} radius="xl" variant="default" onClick={() => setQuantity((q) => Math.min(99, q + 1))}
              aria-label="Artır">
              <IconPlus />
            </ActionIcon>
          </Group>
          <Button size="xl" disabled={missing.length > 0} onClick={() => onAdd(options, quantity)}>
            Sepete ekle · {formatKurus(unit * quantity)}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
