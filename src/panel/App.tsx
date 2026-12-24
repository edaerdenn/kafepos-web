import { useEffect } from 'react';
import { Center, Loader } from '@mantine/core';
import { Navigate, Route, Routes } from 'react-router';
import { refreshSession, useSession, type Role } from './session';
import { LoginPage } from './pages/LoginPage';
import { PanelLayout } from './layout/PanelLayout';
import { DashboardPage } from './pages/DashboardPage';
import { AuditLogPage } from './pages/AuditLogPage';
import { CompaniesPage } from './pages/admin/CompaniesPage';
import { CompanyDetailPage } from './pages/admin/CompanyDetailPage';
import { AgentReleasesPage } from './pages/admin/AgentReleasesPage';
import { MenuPage } from './pages/company/MenuPage';
import { StaffPage } from './pages/branch/StaffPage';
import { BranchesPage, BranchPricesPage, SalesPage, TerminalsPage } from './pages/branch/BranchPages';
import { DayEndPage } from './pages/branch/DayEndPage';
import { MyShiftsPage, ShiftsPage } from './pages/branch/ShiftsPage';
import { PurchasingPage } from './pages/branch/PurchasingPage';
import { ReportsPage } from './pages/company/ReportsPage';
import { SuppliersPage } from './pages/company/SuppliersPage';
import { PricePlansPage } from './pages/company/PricePlansPage';
import { CampaignsPage } from './pages/company/CampaignsPage';
import { TimeClockPage } from './pages/branch/TimeClockPage';
import { canSeeAuditLogs } from './navigation';

export function App() {
  const status = useSession((s) => s.status);
  const user = useSession((s) => s.user);

  // Sayfa açılınca yenileme çereziyle oturumu geri yüklemeyi dene
  useEffect(() => {
    void refreshSession();
  }, []);

  if (status === 'loading') {
    return (
      <Center h="100vh">
        <Loader />
      </Center>
    );
  }

  if (status === 'anonymous' || !user) {
    return (
      <Routes>
        <Route path="/giris" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/giris" replace />} />
      </Routes>
    );
  }

  return (
    <Routes>
      <Route element={<PanelLayout />}>
        <Route index element={<DashboardPage />} />
        {roleRoutes(user.role)}
        {canSeeAuditLogs(user.role) && <Route path="loglar" element={<AuditLogPage />} />}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function roleRoutes(role: Role) {
  switch (role) {
    case 'PLATFORM_ADMIN':
      return (
        <>
          <Route path="firmalar" element={<CompaniesPage />} />
          <Route path="firmalar/:id" element={<CompanyDetailPage />} />
          <Route path="kasa-surumleri" element={<AgentReleasesPage />} />
        </>
      );
    case 'COMPANY_MANAGER':
      return (
        <>
          <Route path="menu" element={<MenuPage />} />
          <Route path="kampanyalar" element={<CampaignsPage />} />
          <Route path="subeler" element={<BranchesPage />} />
          <Route path="subeler/:branchId/fiyatlar" element={<BranchPricesPage />} />
          <Route path="subeler/:branchId/kasalar" element={<TerminalsPage />} />
          <Route path="subeler/:branchId/gun-sonu" element={<DayEndPage />} />
          <Route path="subeler/:branchId/vardiya" element={<ShiftsPage />} />
          <Route path="subeler/:branchId/tedarik" element={<PurchasingPage />} />
          <Route path="personel" element={<StaffPage />} />
          <Route path="satislar" element={<SalesPage />} />
          <Route path="raporlar" element={<ReportsPage />} />
          <Route path="tedarikciler" element={<SuppliersPage />} />
          <Route path="fiyat-planlari" element={<PricePlansPage />} />
          <Route path="puantaj" element={<TimeClockPage />} />
          <Route path="subeler/:branchId/puantaj" element={<TimeClockPage />} />
        </>
      );
    case 'BRANCH_MANAGER':
      return (
        <>
          <Route path="gun-sonu" element={<DayEndPage />} />
          <Route path="vardiya" element={<ShiftsPage />} />
          <Route path="tedarik" element={<PurchasingPage />} />
          <Route path="vardiyalarim" element={<MyShiftsPage />} />
          <Route path="personel" element={<StaffPage />} />
          <Route path="kasalar" element={<TerminalsPage />} />
          <Route path="sube-fiyatlari" element={<BranchPricesPage />} />
          <Route path="fiyat-planlari" element={<PricePlansPage />} />
          <Route path="kampanyalar" element={<CampaignsPage />} />
          <Route path="satislar" element={<SalesPage />} />
          <Route path="puantaj" element={<TimeClockPage />} />
        </>
      );
    case 'BARISTA':
      return <Route path="vardiyalarim" element={<MyShiftsPage />} />;
  }
}
