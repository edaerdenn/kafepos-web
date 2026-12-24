import { useEffect, useState } from 'react';
import { Button, Drawer, Stack, Text } from '@mantine/core';
import { formatKurus } from '@shared/format';
import { appendAmount, emptyCalc, expression, press, total, type Key } from '../calculator';
import { NumPad } from './NumPad';
import classes from './pos.module.css';

const KEYS: Key[] = ['7', '8', '9', '+', '4', '5', '6', '-', '1', '2', '3', '←', '0', '00', ',', 'C'];

/** Toplama-çıkarma hesap makinesi. Fiziksel klavye de çalışır (rakamlar, + - , Backspace Escape). */
export function Calculator({ opened, onClose, cartTotalKurus }: { opened: boolean; onClose: () => void; cartTotalKurus: number }) {
  const [state, setState] = useState(emptyCalc);

  useEffect(() => {
    if (!opened) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const map: Record<string, Key> = { Backspace: '←', Escape: 'C', Delete: 'C', '.': ',', ',': ',', '+': '+', '-': '-' };
      const key = /^\d$/.test(e.key) ? (e.key as Key) : map[e.key];
      if (key) {
        e.preventDefault();
        setState((s) => press(s, key));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [opened]);

  const result = total(state);

  return (
    <Drawer opened={opened} onClose={onClose} position="right" size={380} title="Hesap makinesi">
      <Stack gap="sm">
        <div className={classes.display}>
          <Text size="sm" c="dimmed" style={{ minHeight: 20, wordBreak: 'break-all' }}>
            {expression(state)}
          </Text>
          <Text fz={34} fw={700} c={result < 0 ? 'red' : undefined}>
            {formatKurus(result)}
          </Text>
        </div>
        <NumPad columns={4} keys={KEYS} onKey={(k) => setState((s) => press(s, k as Key))} />
        <Button variant="light" size="lg" disabled={cartTotalKurus === 0}
          onClick={() => setState((s) => appendAmount(s, cartTotalKurus))}>
          Sepet toplamını ekle ({formatKurus(cartTotalKurus)})
        </Button>
      </Stack>
    </Drawer>
  );
}
