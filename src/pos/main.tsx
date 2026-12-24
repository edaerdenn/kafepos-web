import '@mantine/core/styles.css';
import '@mantine/notifications/styles.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { theme } from '@shared/theme';
import { PosApp } from './PosApp';
import { CustomerDisplayApp } from './customer/CustomerDisplayApp';
import { isCustomerDisplayPage } from './customer/protocol';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: false, refetchOnWindowFocus: false },
  },
});

const root = createRoot(document.getElementById('root')!);

// İkinci monitördeki müşteri ekranı: aynı sayfa, `?ekran=musteri`. Kasa Servisi'ne istek atmaz.
if (isCustomerDisplayPage()) {
  root.render(
    <StrictMode>
      <MantineProvider theme={theme} defaultColorScheme="light">
        <CustomerDisplayApp />
      </MantineProvider>
    </StrictMode>,
  );
} else {
  renderPos();
}

function renderPos() {
  root.render(
    <StrictMode>
      <MantineProvider theme={theme} defaultColorScheme="light">
        <Notifications position="top-center" />
        <QueryClientProvider client={queryClient}>
          <PosApp />
        </QueryClientProvider>
      </MantineProvider>
    </StrictMode>,
  );
}
