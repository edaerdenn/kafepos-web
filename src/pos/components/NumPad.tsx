import { SimpleGrid, UnstyledButton } from '@mantine/core';
import classes from './pos.module.css';

/** Dokunmatik sayı tuş takımı. */
export function NumPad({ keys, onKey, columns = 3 }: { keys: string[]; onKey: (key: string) => void; columns?: number }) {
  return (
    <SimpleGrid cols={columns} spacing="xs">
      {keys.map((key) => (
        <UnstyledButton
          key={key}
          className={classes.key}
          data-variant={['+', '-', '=', 'C', '←'].includes(key) ? 'action' : undefined}
          onClick={() => onKey(key)}
        >
          {key === '-' ? '−' : key}
        </UnstyledButton>
      ))}
    </SimpleGrid>
  );
}
