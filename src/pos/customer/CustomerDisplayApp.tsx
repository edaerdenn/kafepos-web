import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Badge, Box, Center, Group, SimpleGrid, Stack, Text, ThemeIcon } from '@mantine/core';
import { IconCheck, IconCoffee, IconCreditCard, IconGift } from '@tabler/icons-react';
import { formatKurus, formatTime } from '@shared/format';
import {
  CUSTOMER_DISPLAY_VERSION,
  STALE_AFTER_MS,
  isCustomerMessage,
  openChannel,
  type CustomerCart,
  type CustomerPayment,
  type CustomerScreen,
  type CustomerStateMessage,
  type CustomerThanks,
  type FeaturedProduct,
} from './protocol';

/** Yeni sürüm mesajı görünce en fazla bu aralıkla bir kez kendini yeniden yükler. */
const RELOAD_GUARD_MS = 60_000;
const RELOAD_KEY = 'kafepos-musteri-ekrani-yenilendi';

/**
 * Müşteriye dönük ikinci ekran: aynı bilgisayara takılı ikinci monitörde, satış ekranıyla aynı origin'de
 * (`?ekran=musteri`) açılır. Veriyi sadece satış penceresinin BroadcastChannel yayınından alır; Kasa Servisi'ne
 * istek atmaz, oturum bilgisi görmez. Hiçbir düğmesi yoktur.
 */
export function CustomerDisplayApp() {
  const { message, live } = useCustomerFeed();
  const screen: CustomerScreen = live && message ? message.screen : { kind: 'idle' };

  useEffect(() => {
    document.title = 'Kafe POS · Müşteri ekranı';
    const block = (e: Event) => e.preventDefault();
    document.addEventListener('contextmenu', block);
    return () => document.removeEventListener('contextmenu', block);
  }, []);

  return (
    <Box h="100vh" bg="kahve.0" style={{ cursor: 'none', userSelect: 'none', overflow: 'hidden' }}>
      {screen.kind === 'idle' && <Idle message={message} />}
      {screen.kind === 'cart' && <CartView cart={normalizeCart(screen.cart)} message={message} />}
      {screen.kind === 'payment' && (
        <CartView cart={normalizeCart(screen.cart)} message={message} payment={screen.payment} />
      )}
      {screen.kind === 'thanks' && <Thanks thanks={screen.thanks} />}
    </Box>
  );
}

/** Satış penceresinin yayınını dinler; mesaj kesilirse `live` false olur (boşta ekranı). */
function useCustomerFeed() {
  const [message, setMessage] = useState<CustomerStateMessage | null>(null);
  const [lastAt, setLastAt] = useState(0);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const ch = openChannel();
    if (!ch) return;
    ch.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (!isCustomerMessage(m)) return;
      if (m.v > CUSTOMER_DISPLAY_VERSION) {
        reloadOnce();
        return;
      }
      if (m.v !== CUSTOMER_DISPLAY_VERSION) return;
      if (m.type === 'state') {
        setMessage(m);
        setLastAt(Date.now());
      } else if (m.type === 'bye') {
        setLastAt(0);
      }
    };
    const hello = () => ch.postMessage({ v: CUSTOMER_DISPLAY_VERSION, type: 'hello' });
    hello();
    // Satış penceresi sonradan açılırsa o da kendiliğinden yayınlar; bu sadece ek güvence
    const timer = window.setInterval(hello, 5_000);
    return () => {
      window.clearInterval(timer);
      ch.close();
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => window.clearInterval(timer);
  }, []);

  return { message, live: lastAt > 0 && now - lastAt < STALE_AFTER_MS };
}

function reloadOnce() {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_KEY) ?? '0');
    if (Date.now() - last < RELOAD_GUARD_MS) return;
    window.sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch {
    // Depolama yoksa yine de yenile (sonsuz döngüye karşı en kötü durumda her mesajda değil, sayfa açılışında olur)
  }
  window.location.reload();
}

/** Başka sürümden gelen eksik alanlara karşı. */
function normalizeCart(cart: Partial<CustomerCart> | undefined): CustomerCart {
  return {
    lines: (cart?.lines ?? []).map((l) => ({ ...l, options: l.options ?? [], campaigns: l.campaigns ?? [] })),
    grossKurus: cart?.grossKurus ?? 0,
    discountKurus: cart?.discountKurus ?? 0,
    totalKurus: cart?.totalKurus ?? 0,
    campaign: cart?.campaign ?? false,
    couponCode: cart?.couponCode ?? null,
  };
}

function placeText(message: CustomerStateMessage | null): string {
  const p = message?.place;
  return [p?.companyName, p?.branchName].filter(Boolean).join(' · ');
}

function useClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 10_000);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

function Header({ message }: { message: CustomerStateMessage | null }) {
  const now = useClock();
  return (
    <Group h={88} px={40} justify="space-between" bg="kahve.8" c="white" wrap="nowrap" style={{ flexShrink: 0 }}>
      <Group gap="md" wrap="nowrap" style={{ minWidth: 0 }}>
        <IconCoffee size={44} />
        <Text fz={32} fw={700} truncate>
          {placeText(message) || 'Hoş geldiniz'}
        </Text>
      </Group>
      <Text fz={32} fw={600} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {formatTime(now)}
      </Text>
    </Group>
  );
}

function Idle({ message }: { message: CustomerStateMessage | null }) {
  const now = useClock();
  const featured: FeaturedProduct[] = message?.featured ?? [];
  const place = message?.place;
  return (
    <Stack h="100%" gap={0}>
      <Center style={{ flex: 1 }} p={40}>
        <Stack align="center" gap="lg" w="100%" maw={1400}>
          <ThemeIcon size={140} radius={70} color="kahve" variant="filled">
            <IconCoffee size={90} />
          </ThemeIcon>
          <Text fz={72} fw={800} c="kahve.9" ta="center" lh={1.1}>
            Hoş geldiniz
          </Text>
          {place?.companyName && (
            <Text fz={44} fw={600} c="kahve.8" ta="center">
              {place.companyName}
            </Text>
          )}
          {place?.branchName && (
            <Text fz={32} c="kahve.7" ta="center">
              {place.branchName}
            </Text>
          )}
          {featured.length > 0 && (
            <Stack gap="md" w="100%" mt={40}>
              <Text fz={30} fw={700} c="kahve.8" ta="center">
                Öne çıkanlar
              </Text>
              <SimpleGrid cols={Math.min(3, featured.length)} spacing="lg">
                {featured.map((p) => (
                  <Box key={p.name} bg="white" p="xl" style={{ borderRadius: 24, boxShadow: '0 2px 12px rgba(0,0,0,0.06)' }}>
                    <Text fz={34} fw={700} ta="center" lh={1.2}>
                      {p.name}
                    </Text>
                    <Text fz={38} fw={800} c="kahve.8" ta="center" mt="xs">
                      {formatKurus(p.priceKurus)}
                    </Text>
                  </Box>
                ))}
              </SimpleGrid>
            </Stack>
          )}
        </Stack>
      </Center>
      <Text fz={28} c="kahve.7" ta="center" pb={32} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {formatTime(now)}
      </Text>
    </Stack>
  );
}

function CartView({ cart, message, payment }: { cart: CustomerCart; message: CustomerStateMessage | null; payment?: CustomerPayment }) {
  const listRef = useRef<HTMLDivElement>(null);
  // Uzun sepette son eklenen satır görünsün (kaydırma kullanıcıya değil koda ait)
  useLayoutEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [cart.lines.length, cart.totalKurus]);

  return (
    <Stack h="100%" gap={0}>
      <Header message={message} />
      <Group gap={0} align="stretch" wrap="nowrap" style={{ flex: 1, minHeight: 0 }}>
        <Stack gap={0} style={{ flex: 1, minWidth: 0 }} bg="white">
          <Box ref={listRef} style={{ flex: 1, overflow: 'hidden' }} px={40} py="md">
            {cart.lines.map((line) => (
              <Group key={line.key} justify="space-between" wrap="nowrap" align="flex-start" py="md"
                style={{ borderBottom: '2px solid var(--mantine-color-gray-2)' }}>
                <Box style={{ minWidth: 0 }}>
                  <Group gap="sm" wrap="nowrap">
                    <Text fz={36} fw={800} c="kahve.8" style={{ fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>
                      {line.quantity} ×
                    </Text>
                    <Text fz={36} fw={700} lh={1.2}>
                      {line.name}
                    </Text>
                    {line.complimentary && (
                      <Badge size="xl" variant="light" color="kahve" leftSection={<IconGift size={20} />}>
                        İkram
                      </Badge>
                    )}
                  </Group>
                  {line.options.length > 0 && (
                    <Text fz={26} c="dimmed" mt={4}>
                      {line.options.join(', ')}
                    </Text>
                  )}
                  {(line.campaigns ?? []).length > 0 && (
                    <Text fz={26} c="teal.8" fw={600} mt={4}>
                      {(line.campaigns ?? []).join(', ')}
                    </Text>
                  )}
                </Box>
                <Stack gap={0} align="flex-end" style={{ flexShrink: 0 }}>
                  {line.discountKurus > 0 && (
                    <Text fz={26} c="dimmed" td="line-through">
                      {formatKurus(line.grossKurus)}
                    </Text>
                  )}
                  <Text fz={36} fw={700} style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {line.complimentary ? 'İkram' : formatKurus(line.totalKurus)}
                  </Text>
                </Stack>
              </Group>
            ))}
          </Box>
          <Stack gap="xs" px={40} py="lg" style={{ borderTop: '3px solid var(--mantine-color-gray-3)' }}>
            {cart.discountKurus > 0 && (
              <>
                <Group justify="space-between">
                  <Text fz={30} c="dimmed">
                    Ara toplam
                  </Text>
                  <Text fz={30} c="dimmed">
                    {formatKurus(cart.grossKurus)}
                  </Text>
                </Group>
                <Group justify="space-between">
                  <Text fz={30} c="kahve.8">
                    {cart.campaign
                      ? `Kampanya indirimi${cart.couponCode ? ` (kupon ${cart.couponCode})` : ''}`
                      : 'İndirim / ikram'}
                  </Text>
                  <Text fz={30} fw={700} c="kahve.8">
                    −{formatKurus(cart.discountKurus)}
                  </Text>
                </Group>
              </>
            )}
            <Group justify="space-between" align="baseline">
              <Text fz={40} fw={600}>
                Toplam
              </Text>
              <Text fz={72} fw={800} style={{ fontVariantNumeric: 'tabular-nums' }}>
                {formatKurus(cart.totalKurus)}
              </Text>
            </Group>
          </Stack>
        </Stack>
        {payment && <PaymentPanel payment={payment} />}
      </Group>
    </Stack>
  );
}

function Amount({ label, kurus, accent }: { label: string; kurus: number; accent?: boolean }) {
  return (
    <Stack gap={0} align="center">
      <Text fz={32} c="kahve.8">
        {label}
      </Text>
      <Text fz={accent ? 84 : 60} fw={800} c={accent ? 'kahve.9' : undefined} style={{ fontVariantNumeric: 'tabular-nums' }}>
        {formatKurus(kurus)}
      </Text>
    </Stack>
  );
}

function PaymentPanel({ payment }: { payment: CustomerPayment }) {
  return (
    <Stack w="42%" maw={720} gap="xl" justify="center" align="center" p={40} bg="kahve.0"
      style={{ borderLeft: '3px solid var(--mantine-color-kahve-2)' }}>
      {payment.free ? (
        <Stack align="center" gap="md">
          <IconGift size={110} color="var(--mantine-color-kahve-7)" />
          <Text fz={56} fw={800} c="kahve.9" ta="center">
            İkramımız olsun
          </Text>
        </Stack>
      ) : (
        <>
          <Amount label="Ödenecek tutar" kurus={payment.totalKurus} accent />
          {payment.method === 'CARD' && (
            <Stack align="center" gap="sm">
              <IconCreditCard size={96} color="var(--mantine-color-kahve-7)" />
              <Text fz={36} fw={600} ta="center">
                Lütfen kartınızı POS cihazına okutun
              </Text>
            </Stack>
          )}
          {payment.method === 'CASH' && payment.tenderedKurus !== null && (
            <>
              <Amount label="Alınan" kurus={payment.tenderedKurus} />
              {payment.changeKurus !== null && <Amount label="Para üstü" kurus={payment.changeKurus} />}
            </>
          )}
          {payment.method === 'MIXED' && payment.cardKurus !== null && (
            <>
              <Amount label="Karttan" kurus={payment.cardKurus} />
              {payment.cashKurus !== null && <Amount label="Nakit" kurus={payment.cashKurus} />}
            </>
          )}
        </>
      )}
    </Stack>
  );
}

function Thanks({ thanks }: { thanks: CustomerThanks }) {
  return (
    <Center h="100%">
      <Stack align="center" gap="xl">
        <ThemeIcon size={160} radius={80} color="green">
          <IconCheck size={110} />
        </ThemeIcon>
        <Text fz={88} fw={800} c="kahve.9" ta="center" lh={1.1}>
          Teşekkürler!
        </Text>
        <Text fz={44} c="kahve.8" ta="center">
          Afiyet olsun
        </Text>
        {thanks.totalKurus > 0 && <Amount label="Ödenen" kurus={thanks.totalKurus} />}
        {thanks.changeKurus > 0 && <Amount label="Para üstü" kurus={thanks.changeKurus} accent />}
      </Stack>
    </Center>
  );
}
