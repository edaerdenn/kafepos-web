import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActionIcon,
  Alert,
  Badge,
  Box,
  Button,
  Center,
  Chip,
  Divider,
  Drawer,
  Group,
  Loader,
  Modal,
  ScrollArea,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import {
  IconArrowBackUp,
  IconCalculator,
  IconCashRegister,
  IconCloudCheck,
  IconCloudUpload,
  IconDiscount,
  IconGift,
  IconMinus,
  IconPlus,
  IconReceipt,
  IconRosetteDiscount,
  IconTicket,
  IconTrash,
} from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { formatKurus, formatTime } from '@shared/format';
import { agent, type Product, type RecentSale } from '../agent';
import { lineTotal, summarize, usePos, type CartSummary } from '../store';
import { priceCampaigns } from '../campaigns';
import { useCustomerDisplay, type CampaignPricingView } from '../customer/view';
import { ApiRequestError } from '@shared/http';
import { OptionsModal } from '../components/OptionsModal';
import { PaymentModal } from '../components/PaymentModal';
import { Calculator } from '../components/Calculator';
import { DiscountModal } from '../components/DiscountModal';
import { ManagerApproval } from '../components/ManagerApproval';
import { HardwareActions, PrintSaleButton, SaleFiscalInfo } from '../components/Hardware';
import { CloseDrawerModal } from './DrawerScreens';
import classes from '../components/pos.module.css';

const DAYPART_LABEL = ['Gece', 'Sabah erken', 'Sabah', 'Öğleden sonra', 'Akşam', 'Gece'];

export function SalesScreen() {
  const queryClient = useQueryClient();
  const catalog = useQuery({ queryKey: ['catalog'], queryFn: agent.catalog, refetchInterval: 30_000 });
  const { cart, adjustment, session, add, changeQuantity, remove, clearCart, dropApproval } = usePos();
  const [category, setCategory] = useState<string | null>(null);
  const [optionsFor, setOptionsFor] = useState<Product | null>(null);
  const [paying, setPaying] = useState(false);
  const [calculator, setCalculator] = useState(false);
  const [recentOpen, setRecentOpen] = useState(false);
  const [discountOpen, setDiscountOpen] = useState(false);
  const [closingDrawer, setClosingDrawer] = useState(false);
  const [couponOpen, setCouponOpen] = useState(false);
  const { coupon, campaignsOff, setCoupon, setCampaignsOff } = usePos();
  const campaigns = useQuery({ queryKey: ['campaigns'], queryFn: agent.campaigns, refetchInterval: 60_000 });
  // Kasa merkezden yeni şube verisi çekince (PosApp durumu 5 sn'de bir yoklar) kampanyaları ve menüyü hemen yenile;
  // yoksa panelde yapılan değişiklik ekrana ancak bir sonraki yoklamada (en geç ~2 dk) gelirdi.
  const lastPullAt = useQuery({ queryKey: ['agent-status'], queryFn: agent.status, enabled: false }).data?.lastPullAt;
  const seenPullAt = useRef(lastPullAt);
  useEffect(() => {
    if (!lastPullAt || lastPullAt === seenPullAt.current) return;
    const first = seenPullAt.current === undefined || seenPullAt.current === null;
    seenPullAt.current = lastPullAt;
    if (first) return;
    void queryClient.invalidateQueries({ queryKey: ['campaigns'] });
    void queryClient.invalidateQueries({ queryKey: ['catalog'] });
  }, [lastPullAt, queryClient]);
  // Kampanyaların gün/saat kontrolü için an; satışta kasaya da gider (pricedAt)
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  // Sepet boşalınca (satış tamamlandı, sepet temizlendi) kupon ve "kampanyalar kaldırıldı" da sıfırlanır
  useEffect(() => {
    if (cart.length === 0) {
      setCoupon(null);
      setCampaignsOff(false);
    }
  }, [cart.length]);

  const products = catalog.data?.products ?? [];
  // Fiyat değişikliği / gün dilimi sonu geldiğinde menüyü hemen yenile; sepetteki fiyatları güncelle
  const nextChangeAt = catalog.data?.nextChangeAt;
  useEffect(() => {
    if (!nextChangeAt) return;
    const wait = new Date(nextChangeAt).getTime() - Date.now() + 1000;
    if (wait > 2_147_000_000) return;
    const timer = setTimeout(() => void queryClient.invalidateQueries({ queryKey: ['catalog'] }), Math.max(wait, 1000));
    return () => clearTimeout(timer);
  }, [nextChangeAt, queryClient]);
  useEffect(() => {
    if (catalog.data) usePos.getState().refreshProducts(catalog.data.products);
  }, [catalog.data]);
  const byId = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const popular = (catalog.data?.popularProductIds ?? []).map((id) => byId.get(id)).filter((p): p is Product => !!p);
  const activeCategory = category ?? catalog.data?.categories[0]?.id ?? null;
  const visible = products.filter((p) => p.categoryId === activeCategory);
  const manual = summarize(cart, adjustment?.discount ?? null);
  // Kampanya ve kupon elle indirimle birlikte olmaz: elle indirim varken kampanyalar hesaplanmaz
  const pricing = !adjustment && (coupon || !campaignsOff)
    ? priceCampaigns(cart, campaignsOff ? [] : (campaigns.data ?? []), coupon?.campaign ?? null, now)
    : null;
  const campaignApplied = !!pricing && (pricing.anyCampaign || !!coupon);
  const summary: CartSummary = campaignApplied
    ? { gross: manual.gross, discount: pricing.discount, total: manual.gross - pricing.discount,
        lineDiscounts: pricing.lineDiscounts, problem: pricing.problem }
    : manual;
  const total = summary.total;
  // Müşteri ekranı kampanya indirimini satış ekranının bu hesabından alır
  const setCustomerCampaign = useCustomerDisplay((s) => s.setCampaign);
  const customerCampaign = campaignApplied && pricing
    ? JSON.stringify({
        discountKurus: pricing.discount,
        lineDiscounts: pricing.lineDiscounts,
        lineCampaigns: cart.map((_, i) => [...new Set(pricing.parts
          .filter((p) => p.lineIndex === i && p.campaign)
          .map((p) => (p.campaign!.type === 'COMBO' ? `Kombo: ${p.campaign!.name}` : p.campaign!.name)))]),
        couponCode: coupon?.code ?? null,
      } satisfies CampaignPricingView)
    : null;
  useEffect(() => {
    setCustomerCampaign(customerCampaign ? (JSON.parse(customerCampaign) as CampaignPricingView) : null);
  }, [customerCampaign, setCustomerCampaign]);
  useEffect(() => () => setCustomerCampaign(null), [setCustomerCampaign]);
  // Barista indirimi için onay kullanıldıysa/süresi dolduysa yeniden onay gerekir
  const needsApproval = !campaignApplied && summary.discount > 0 && session?.role !== 'BRANCH_MANAGER' && !adjustment?.approval;
  const autoCampaigns = !!pricing && pricing.parts.some((p) => p.campaign && p.campaign.type !== 'COUPON');
  const blocker = summary.problem ?? (needsApproval ? 'İndirim için yönetici onayı gerekiyor.' : null);

  const pick = (product: Product) => {
    if (product.optionGroupIds.length > 0) setOptionsFor(product);
    else add(product, [], 1);
  };

  if (catalog.isPending) {
    return (
      <Center h="100%">
        <Loader size="lg" />
      </Center>
    );
  }

  return (
    <Group h="100%" gap={0} align="stretch" wrap="nowrap">
      {/* Sol: çok satanlar, kategoriler, ürünler */}
      <Stack style={{ flex: 1, minWidth: 0 }} gap="sm" p="md">
        {popular.length > 0 && (
          <Box>
            <Group gap="xs" mb={6}>
              <Text fw={700}>Çok satanlar</Text>
              <Badge variant="light" size="sm">
                {DAYPART_LABEL[catalog.data!.daypart]} · {formatTime(catalog.data!.daypartEndsAt ?? catalog.data!.nextChangeAt)}'e kadar
              </Badge>
            </Group>
            <SimpleGrid cols={{ base: 2, sm: 4 }} spacing="xs">
              {popular.map((p) => (
                <ProductTile key={p.id} product={p} popular onPick={pick} />
              ))}
            </SimpleGrid>
          </Box>
        )}
        <Chip.Group value={activeCategory ?? ''} onChange={(v) => setCategory(v as string)}>
          <Group gap="xs">
            {catalog.data?.categories.map((c) => (
              <Chip key={c.id} value={c.id} size="lg" radius="md" variant="filled">
                {c.name}
              </Chip>
            ))}
          </Group>
        </Chip.Group>
        <ScrollArea style={{ flex: 1 }} offsetScrollbars>
          <SimpleGrid cols={{ base: 2, sm: 3, lg: 4 }} spacing="xs">
            {visible.map((p) => (
              <ProductTile key={p.id} product={p} onPick={pick} />
            ))}
          </SimpleGrid>
        </ScrollArea>
      </Stack>

      {/* Sağ: sepet */}
      <Stack w={380} gap={0} bg="white" style={{ borderLeft: '1px solid var(--mantine-color-gray-3)' }}>
        <Group justify="space-between" p="md" pb="xs">
          <Text fw={700} size="lg">
            Sepet
          </Text>
          <Group gap={4}>
            <HardwareActions />
            <Tooltip label="Kasa kapat">
              <ActionIcon variant="subtle" size="lg" onClick={() => setClosingDrawer(true)} aria-label="Kasa kapat">
                <IconCashRegister />
              </ActionIcon>
            </Tooltip>
            <ActionIcon variant="subtle" size="lg" onClick={() => setRecentOpen(true)} aria-label="Son satışlar">
              <IconReceipt />
            </ActionIcon>
            <ActionIcon variant="subtle" size="lg" color="red" disabled={cart.length === 0} onClick={clearCart}
              aria-label="Sepeti boşalt">
              <IconTrash />
            </ActionIcon>
          </Group>
        </Group>
        <Divider />
        <ScrollArea style={{ flex: 1 }}>
          {cart.length === 0 ? (
            <Text c="dimmed" ta="center" mt="xl" px="md">
              Ürüne dokunarak sepete ekleyin.
            </Text>
          ) : (
            <Stack gap={0}>
              {cart.map((line, i) => (
                <Box key={line.key} px="md" py="sm" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
                  <Group justify="space-between" wrap="nowrap" align="flex-start">
                    <Box style={{ minWidth: 0 }}>
                      <Group gap={6}>
                        <Text fw={600}>{line.product.name}</Text>
                        {line.complimentary && (
                          <Badge size="sm" variant="light" leftSection={<IconGift size={12} />}>
                            İkram
                          </Badge>
                        )}
                      </Group>
                      {line.options.length > 0 && (
                        <Text size="sm" c="dimmed">
                          {line.options.map((o) => o.name).join(', ')}
                        </Text>
                      )}
                      {campaignApplied && pricing.parts.filter((p) => p.lineIndex === i && p.campaign).map((p, k) => (
                        <Badge key={k} size="sm" variant="light" color={p.campaign!.type === 'COMBO' ? 'grape' : 'teal'}
                          leftSection={<IconRosetteDiscount size={12} />} mt={2} style={{ textTransform: 'none' }}>
                          {p.campaign!.type === 'COMBO' ? 'Kombo: ' : ''}{p.campaign!.name}
                          {p.quantity < line.quantity ? ` (${p.quantity} adet)` : ''} −{formatKurus(p.discount)}
                        </Badge>
                      ))}
                    </Box>
                    <Stack gap={0} align="flex-end">
                      <Text fw={700} td={summary.lineDiscounts[i] > 0 ? 'line-through' : undefined}
                        c={summary.lineDiscounts[i] > 0 ? 'dimmed' : undefined}>
                        {formatKurus(lineTotal(line))}
                      </Text>
                      {summary.lineDiscounts[i] > 0 && (
                        <Text fw={700}>{formatKurus(lineTotal(line) - summary.lineDiscounts[i])}</Text>
                      )}
                    </Stack>
                  </Group>
                  <Group gap="xs" mt={6}>
                    <ActionIcon size={40} variant="default" radius="xl" onClick={() => changeQuantity(line.key, -1)}
                      aria-label="Azalt">
                      <IconMinus size={18} />
                    </ActionIcon>
                    <Text fw={700} w={28} ta="center">
                      {line.quantity}
                    </Text>
                    <ActionIcon size={40} variant="default" radius="xl" onClick={() => changeQuantity(line.key, 1)}
                      aria-label="Artır">
                      <IconPlus size={18} />
                    </ActionIcon>
                    <ActionIcon size={40} variant="subtle" color="red" ml="auto" onClick={() => remove(line.key)}
                      aria-label="Satırı sil">
                      <IconTrash size={18} />
                    </ActionIcon>
                  </Group>
                </Box>
              ))}
            </Stack>
          )}
        </ScrollArea>
        <Divider />
        <Stack p="md" gap="sm">
          {summary.discount > 0 && (
            <>
              <Group justify="space-between">
                <Text c="dimmed">Ara toplam</Text>
                <Text c="dimmed">{formatKurus(summary.gross)}</Text>
              </Group>
              <Group justify="space-between" wrap="nowrap">
                <Text c="kahve.8" truncate>
                  {campaignApplied ? `Kampanya${coupon ? ` · kupon ${coupon.code}` : ''}` : `İndirim / ikram · ${adjustment?.reason}`}
                </Text>
                <Text c="kahve.8" fw={600}>
                  −{formatKurus(summary.discount)}
                </Text>
              </Group>
            </>
          )}
          <Group justify="space-between">
            <Text size="lg">Toplam</Text>
            <Text fz={32} fw={800}>
              {formatKurus(total)}
            </Text>
          </Group>
          {blocker && cart.length > 0 && (
            <Text size="sm" c="orange.8">
              {blocker}
            </Text>
          )}
          {cart.length > 0 && (autoCampaigns || coupon || (campaignsOff && !adjustment)) && (
            <Group gap="xs" wrap="wrap">
              {autoCampaigns && (
                <Button size="xs" variant="light" color="gray" onClick={() => setCampaignsOff(true)}>
                  Kampanyaları kaldır
                </Button>
              )}
              {campaignsOff && !adjustment && (
                <Button size="xs" variant="light" color="teal" onClick={() => setCampaignsOff(false)}>
                  Kampanyaları uygula
                </Button>
              )}
              {coupon && (
                <Button size="xs" variant="light" color="gray" onClick={() => setCoupon(null)}>
                  Kuponu kaldır ({coupon.code})
                </Button>
              )}
            </Group>
          )}
          {campaignApplied && (
            <Text size="xs" c="dimmed">
              Sepette kampanya{coupon ? '/kupon' : ''} var: elle indirim kapalı. Elle indirim için önce kampanyaları
              {coupon ? ' ve kuponu' : ''} kaldırın.
            </Text>
          )}
          <Group gap="sm" wrap="nowrap">
            <ActionIcon size={60} variant="default" radius="md" onClick={() => setCalculator(true)}
              aria-label="Hesap makinesi">
              <IconCalculator size={28} />
            </ActionIcon>
            <Tooltip label={campaignApplied ? 'Sepette kampanya varken elle indirim yapılamaz' : 'İndirim / ikram'}>
              <ActionIcon size={60} variant={adjustment ? 'light' : 'default'} radius="md"
                disabled={cart.length === 0 || campaignApplied}
                onClick={() => setDiscountOpen(true)} aria-label="İndirim / ikram">
                <IconDiscount size={28} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={adjustment ? 'Elle indirim varken kupon girilemez' : 'Kupon kodu'}>
              <ActionIcon size={60} variant={coupon ? 'light' : 'default'} radius="md"
                disabled={cart.length === 0 || !!adjustment}
                onClick={() => setCouponOpen(true)} aria-label="Kupon kodu">
                <IconTicket size={28} />
              </ActionIcon>
            </Tooltip>
            <Button size="xl" h={60} color="green" disabled={cart.length === 0 || !!blocker} onClick={() => setPaying(true)}
              style={{ flex: 1 }}>
              Ödeme al
            </Button>
          </Group>
        </Stack>
      </Stack>

      <OptionsModal key={optionsFor?.id ?? 'kapali'} product={optionsFor} groups={catalog.data?.optionGroups ?? []}
        onClose={() => setOptionsFor(null)}
        onAdd={(options, quantity) => {
          add(optionsFor!, options, quantity);
          setOptionsFor(null);
        }} />
      <PaymentModal opened={paying} lines={cart} totalKurus={total} adjustment={adjustment}
        campaign={{ couponCode: coupon?.code ?? null, campaignsOff: campaignsOff || !!adjustment, pricedAt: now.toISOString() }}
        onClose={() => setPaying(false)}
        onApprovalLost={dropApproval}
        onCompleted={() => {
          clearCart();
          void queryClient.invalidateQueries({ queryKey: ['agent-status'] });
          void queryClient.invalidateQueries({ queryKey: ['recent'] });
        }} />
      <Calculator opened={calculator} onClose={() => setCalculator(false)} cartTotalKurus={total} />
      <DiscountModal opened={discountOpen} onClose={() => setDiscountOpen(false)} />
      <RecentSales opened={recentOpen} onClose={() => setRecentOpen(false)} />
      <CloseDrawerModal opened={closingDrawer} onClose={() => setClosingDrawer(false)} />
      <CouponModal opened={couponOpen} onClose={() => setCouponOpen(false)} />
    </Group>
  );
}

/** Kupon kodu: Kasa Servisi internetsiz doğrular (süre, kullanım sınırı, tek kullanımlık kodun kullanılmışlığı). */
function CouponModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const setCoupon = usePos((s) => s.setCoupon);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (opened) {
      setCode('');
      setError(null);
    }
  }, [opened]);

  const apply = async () => {
    setBusy(true);
    setError(null);
    try {
      const campaign = await agent.coupon(code);
      setCoupon({ code: code.trim().toUpperCase(), campaign });
      onClose();
    } catch (e) {
      setError(e instanceof ApiRequestError || e instanceof Error ? e.message : 'Kupon doğrulanamadı.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal opened={opened} onClose={onClose} centered title={<Text fw={700} size="xl">Kupon kodu</Text>}>
      <Stack>
        <TextInput size="xl" data-autofocus value={code} placeholder="Ör. HOSGELDIN10"
          onChange={(e) => setCode(e.currentTarget.value.toUpperCase())}
          onKeyDown={(e) => e.key === 'Enter' && code.trim() && void apply()} />
        <Text size="sm" c="dimmed">
          Kupon, kampanyası olmayan ürünlere uygulanır. Elle indirimle birlikte kullanılamaz.
        </Text>
        {error && (
          <Alert color="red" variant="light">
            {error}
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" size="lg" onClick={onClose}>
            Vazgeç
          </Button>
          <Button size="lg" disabled={!code.trim()} loading={busy} onClick={() => void apply()}>
            Uygula
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}

function ProductTile({ product, popular, onPick }: { product: Product; popular?: boolean; onPick: (p: Product) => void }) {
  return (
    <UnstyledButton className={classes.tile} data-popular={popular || undefined} onClick={() => onPick(product)}>
      <span className={classes.tileName}>{product.name}</span>
      <span className={classes.tilePrice}>
        {formatKurus(product.priceKurus)}
        {product.optionGroupIds.length > 0 ? ' +' : ''}
      </span>
    </UnstyledButton>
  );
}

function RecentSales({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const recent = useQuery({ queryKey: ['recent'], queryFn: agent.recent, enabled: opened, refetchInterval: opened ? 5000 : false });
  const [cancelling, setCancelling] = useState<RecentSale | null>(null);
  return (
    <Drawer opened={opened} onClose={onClose} position="right" size={460} title="Bu kasanın son satışları">
      <Stack gap="xs">
        {recent.data?.length === 0 && <Text c="dimmed">Henüz satış yok.</Text>}
        {recent.data?.map((s) => {
          const cancelled = s.status === 'CANCELLED';
          return (
            <Box key={s.id} p="xs" style={{ borderBottom: '1px solid var(--mantine-color-gray-2)' }}>
              <Group justify="space-between" wrap="nowrap">
                <Box style={{ minWidth: 0 }}>
                  <Text fw={600}>{s.receiptNo}</Text>
                  <Text size="sm" c="dimmed">
                    {formatTime(s.occurredAt)} · {s.userName} · {s.paymentSummary}
                  </Text>
                  {s.discountKurus > 0 && (
                    <Text size="xs" c="kahve.8">
                      İndirim / ikram {formatKurus(s.discountKurus)}
                    </Text>
                  )}
                  <SaleFiscalInfo sale={s} />
                </Box>
                <Stack gap={2} align="flex-end">
                  <Text fw={700} td={cancelled ? 'line-through' : undefined} c={cancelled ? 'dimmed' : undefined}>
                    {formatKurus(s.totalKurus)}
                  </Text>
                  {s.synced ? (
                    <Badge size="xs" color="green" variant="light" leftSection={<IconCloudCheck size={12} />}>
                      Merkeze gönderildi
                    </Badge>
                  ) : (
                    <Badge size="xs" color="yellow" variant="light" leftSection={<IconCloudUpload size={12} />}>
                      Gönderilmeyi bekliyor
                    </Badge>
                  )}
                </Stack>
              </Group>
              <Group gap="xs" mt={6}>
                {cancelled ? (
                  <Badge color="red" variant="light">
                    İptal edildi{s.cancelReason ? ` · ${s.cancelReason}` : ''}
                  </Badge>
                ) : (
                  s.cancellable && (
                    <Button size="xs" variant="light" color="red" leftSection={<IconArrowBackUp size={14} />}
                      onClick={() => setCancelling(s)}>
                      İptal / iade
                    </Button>
                  )
                )}
                <PrintSaleButton saleId={s.id} />
              </Group>
            </Box>
          );
        })}
      </Stack>
      <CancelSaleModal sale={cancelling} onClose={() => setCancelling(null)} />
    </Drawer>
  );
}

const CANCEL_REASONS = ['Müşteri vazgeçti', 'Yanlış ürün girildi', 'Ödeme hatası', 'Ürün iade edildi', 'Diğer'];

/** Satış iptali: sebep seçilir; barista için yönetici onayı istenir. Nakit ödemeyse para müşteriye iade edilir. */
function CancelSaleModal({ sale, onClose }: { sale: RecentSale | null; onClose: () => void }) {
  const queryClient = useQueryClient();
  const isManager = usePos((s) => s.session?.role === 'BRANCH_MANAGER');
  const [reason, setReason] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setReason(null);
    setApproving(false);
    setError(null);
  }, [sale]);

  const cancel = async (approvalId: string | null) => {
    if (!sale || !reason) return;
    setApproving(false);
    setBusy(true);
    setError(null);
    try {
      await agent.cancel(sale.id, reason, approvalId);
      void queryClient.invalidateQueries({ queryKey: ['recent'] });
      void queryClient.invalidateQueries({ queryKey: ['agent-status'] });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'İptal edilemedi.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal opened={!!sale} onClose={onClose} centered size="lg" title={<Text fw={700} size="xl">Satışı iptal et</Text>}>
      {sale && approving ? (
        <ManagerApproval purpose="CANCEL" onApproved={(a) => void cancel(a.id)} onBack={() => setApproving(false)} />
      ) : (
        sale && (
          <Stack>
            <Group justify="space-between">
              <Text>
                {sale.receiptNo} · {formatTime(sale.occurredAt)} · {sale.paymentSummary}
              </Text>
              <Text fz={26} fw={800}>
                {formatKurus(sale.totalKurus)}
              </Text>
            </Group>
            <Text fw={600}>Sebep</Text>
            <Chip.Group value={reason ?? ''} onChange={(v) => setReason(v as string)}>
              <Group gap="xs">
                {CANCEL_REASONS.map((r) => (
                  <Chip key={r} value={r} size="lg" radius="md">
                    {r}
                  </Chip>
                ))}
              </Group>
            </Chip.Group>
            <Text size="sm" c="dimmed">
              Nakit ödendiyse tutarı müşteriye çekmeceden iade edin; kartla ödendiyse banka POS'undan iptal edin.
              Yazarkasada da iptal fişi kesilmelidir.
            </Text>
            {error && (
              <Alert color="red" variant="light">
                {error}
              </Alert>
            )}
            <Group justify="flex-end">
              <Button variant="default" size="lg" onClick={onClose}>
                Vazgeç
              </Button>
              <Button color="red" size="lg" disabled={!reason} loading={busy}
                onClick={() => (isManager ? void cancel(null) : setApproving(true))}>
                {isManager ? 'İptal et' : 'Onaya gönder'}
              </Button>
            </Group>
          </Stack>
        )
      )}
    </Modal>
  );
}
