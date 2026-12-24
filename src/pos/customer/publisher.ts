import { useEffect, useMemo, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { agent, type AgentStatus } from '../agent';
import { usePos } from '../store';
import {
  CUSTOMER_DISPLAY_VERSION,
  HEARTBEAT_MS,
  isCustomerMessage,
  openChannel,
  type CustomerStateMessage,
} from './protocol';
import { customerScreen, useCustomerDisplay } from './view';

/** Boşta ekranında gösterilecek en fazla öne çıkan ürün. */
const MAX_FEATURED = 6;

/**
 * Satış penceresinde çalışır: müşteri ekranına (aynı bilgisayardaki ikinci pencere) durumu BroadcastChannel ile
 * yayınlar. Müşteri ekranı açık olmasa da zararsızdır (mesajı dinleyen yoksa kaybolur). Kasa Servisi'ne ek istek
 * atmaz; menü ve durum satış ekranının zaten kullandığı sorgulardan gelir.
 */
export function useCustomerDisplayPublisher(status: AgentStatus | undefined) {
  const session = usePos((s) => s.session);
  const cart = usePos((s) => s.cart);
  const adjustment = usePos((s) => s.adjustment);
  const payment = useCustomerDisplay((s) => s.payment);
  const thanks = useCustomerDisplay((s) => s.thanks);
  const clearThanks = useCustomerDisplay((s) => s.clearThanks);
  const campaign = useCustomerDisplay((s) => s.campaign);
  // Satış ekranıyla aynı sorgu (önbellek paylaşılır); öne çıkan ürünler için
  const catalog = useQuery({ queryKey: ['catalog'], queryFn: agent.catalog, enabled: !!status?.catalogReady, staleTime: 60_000 });

  const selling = !!session && !!status && status.paired && !status.revoked && status.catalogReady
    && status.license.allowed && status.drawerOpen;

  // "Teşekkürler" süresi dolunca ya da yeni satışa başlanınca kalkar
  useEffect(() => {
    if (!thanks) return;
    if (cart.length > 0) {
      clearThanks();
      return;
    }
    const timer = window.setTimeout(clearThanks, Math.max(0, thanks.until - Date.now()));
    return () => window.clearTimeout(timer);
  }, [thanks, cart.length, clearThanks]);

  const products = catalog.data?.products;
  const message = useMemo<Omit<CustomerStateMessage, 'sentAt'>>(() => ({
    v: CUSTOMER_DISPLAY_VERSION,
    type: 'state',
    place: status?.paired
      ? { companyName: status.companyName, branchName: status.branchName }
      : { companyName: null, branchName: null },
    featured: (products ?? [])
      .filter((p) => p.featured)
      .slice(0, MAX_FEATURED)
      .map((p) => ({ name: p.name, priceKurus: p.priceKurus })),
    screen: customerScreen({ selling, cart, adjustment, payment, thanks, campaign, now: Date.now() }),
  }), [status?.paired, status?.companyName, status?.branchName, products, selling, cart, adjustment, payment, thanks,
    campaign]);

  const latest = useRef(message);
  latest.current = message;
  const channel = useRef<BroadcastChannel | null>(null);

  useEffect(() => {
    const ch = openChannel();
    if (!ch) return;
    channel.current = ch;
    const post = () => ch.postMessage({ ...latest.current, sentAt: Date.now() } satisfies CustomerStateMessage);
    const bye = () => ch.postMessage({ v: CUSTOMER_DISPLAY_VERSION, type: 'bye' });
    ch.onmessage = (e: MessageEvent) => {
      if (isCustomerMessage(e.data) && e.data.type === 'hello') post();
    };
    const timer = window.setInterval(post, HEARTBEAT_MS);
    window.addEventListener('pagehide', bye);
    post();
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pagehide', bye);
      bye();
      ch.close();
      channel.current = null;
    };
  }, []);

  // Değişiklik anında gönderilir; canlılık sinyalini beklemez
  useEffect(() => {
    channel.current?.postMessage({ ...message, sentAt: Date.now() } satisfies CustomerStateMessage);
  }, [message]);
}
