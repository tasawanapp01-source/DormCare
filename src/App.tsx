/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './lib/authContext';
import { ToastProvider, useToast } from './components/Toast';
import { AppLayout } from './layouts/AppLayout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { WorkOrdersPage } from './pages/WorkOrdersPage';
import { WorkOrderDetailPage } from './pages/WorkOrderDetailPage';
import { InventoryPage } from './pages/InventoryPage';
import { MaterialWithdrawPage } from './pages/MaterialWithdrawPage';
import { InventoryTransactionsPage } from './pages/InventoryTransactionsPage';
import { ReportsPage } from './pages/ReportsPage';
import { GalleryPage } from './pages/GalleryPage';
import { UsersPage } from './pages/UsersPage';
import { PropertiesPage } from './pages/PropertiesPage';
import { SettingsPage } from './pages/SettingsPage';
import { NewWorkOrderModal } from './components/NewWorkOrderModal';
import { ResidentWithdrawModal } from './components/ResidentWithdrawModal';
import { FirebaseSetupModal } from './components/FirebaseSetupModal';
import { SystemStatusAlertPage } from './components/SystemStatusAlertPage';
import { useSystemStatus } from './lib/systemStatus';
import { isAdmin, isStaff } from './lib/permissions';
import { subscribeInventory } from './lib/firestoreService';
import { InventoryItem } from './types';

function AppContent() {
  const { userProfile, isLoading, activeProperty } = useAuth();
  const { showToast } = useToast();
  const systemStatus = useSystemStatus();

  const [currentTab, setCurrentTab] = useState<string>('dashboard');
  const [selectedWorkOrderId, setSelectedWorkOrderId] = useState<string | null>(null);

  // Global Modals
  const [isNewTicketModalOpen, setIsNewTicketModalOpen] = useState(false);
  const [newTicketPropertyId, setNewTicketPropertyId] = useState<string | undefined>(undefined);
  const [isResidentWithdrawOpen, setIsResidentWithdrawOpen] = useState(false);
  const [isFirebaseSetupOpen, setIsFirebaseSetupOpen] = useState(false);
  const [sharedInventoryItems, setSharedInventoryItems] = useState<InventoryItem[]>([]);

  useEffect(() => {
    setCurrentTab('dashboard');
    setSelectedWorkOrderId(null);
  }, [userProfile?.uid]);

  useEffect(() => {
    if (!userProfile || systemStatus.status !== 'online') {
      setSharedInventoryItems([]);
      return;
    }
    const unsub = subscribeInventory('all', (items) => {
      setSharedInventoryItems(items);
    });
    return () => unsub();
  }, [userProfile?.uid, systemStatus.status]);

  if (systemStatus.status === 'offline' || systemStatus.status === 'quota_exceeded') {
    return (
      <SystemStatusAlertPage
        status={systemStatus.status}
        message={systemStatus.message}
      />
    );
  }

  if (isLoading) {
    return (
      <div className="min-h-screen bg-slate-900 flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mb-4" />
        <div className="text-white font-bold text-sm">กำลังโหลดระบบ DormCare...</div>
      </div>
    );
  }

  if (!userProfile) {
    return <LoginPage />;
  }

  const handleNavigateTab = (tab: string, extra?: { workOrderId?: string }) => {
    if (tab === 'users' && !isAdmin(userProfile)) {
      showToast('error', 'ไม่มีสิทธิ์เข้าถึง', 'เฉพาะผู้ดูแลระบบเท่านั้นที่มีสิทธิ์จัดการผู้ใช้');
      return;
    }
    if (tab === 'properties' && !isAdmin(userProfile)) {
      showToast('error', 'ไม่มีสิทธิ์เข้าถึง', 'เฉพาะผู้ดูแลระบบเท่านั้นที่มีสิทธิ์จัดการหอพัก');
      return;
    }
    if ((tab === 'settings' || tab === 'transactions' || tab === 'reports' || tab === 'gallery' || tab === 'material-withdraw') && !isStaff(userProfile) && !isAdmin(userProfile)) {
      showToast('error', 'ไม่มีสิทธิ์เข้าถึง', 'เฉพาะผู้ดูแลระบบและเจ้าหน้าที่เท่านั้นที่มีสิทธิ์เข้าถึงหน้านี้');
      return;
    }

    if (extra?.workOrderId) {
      setSelectedWorkOrderId(extra.workOrderId);
      setCurrentTab('work-orders');
    } else {
      setSelectedWorkOrderId(null);
      setCurrentTab(tab);
    }
  };

  return (
    <AppLayout
      currentTab={currentTab}
      onSelectTab={(tab) => {
        setSelectedWorkOrderId(null);
        handleNavigateTab(tab);
      }}
    >
      {/* Tab: Dashboard */}
      {currentTab === 'dashboard' && (
        <DashboardPage
          onNavigateTab={handleNavigateTab}
          onOpenNewTicketModal={() => setIsNewTicketModalOpen(true)}
          onOpenResidentWithdrawModal={() => setIsResidentWithdrawOpen(true)}
        />
      )}

      {/* Tab: Work Orders (List or Detail) */}
      {currentTab === 'work-orders' && (
        selectedWorkOrderId ? (
          <WorkOrderDetailPage
            workOrderId={selectedWorkOrderId}
            onBack={() => setSelectedWorkOrderId(null)}
          />
        ) : (
          <WorkOrdersPage
            onSelectWorkOrder={(id) => setSelectedWorkOrderId(id)}
            onOpenNewModal={(propId) => {
              setNewTicketPropertyId(propId);
              setIsNewTicketModalOpen(true);
            }}
          />
        )
      )}

      {/* Tab: Inventory */}
      {currentTab === 'inventory' && (
        <InventoryPage
          onNavigateTransactions={() => handleNavigateTab('transactions')}
          onNavigateMaterialWithdraw={() => handleNavigateTab('material-withdraw')}
        />
      )}

      {/* Tab: Material Withdraw Outside Work Order (Staff/Admin Only) */}
      {currentTab === 'material-withdraw' && (isStaff(userProfile) || isAdmin(userProfile)) && (
        <MaterialWithdrawPage
          onNavigateTransactions={() => handleNavigateTab('transactions')}
        />
      )}

      {/* Tab: Transactions (Staff/Admin Only) */}
      {currentTab === 'transactions' && (isStaff(userProfile) || isAdmin(userProfile)) && <InventoryTransactionsPage />}

      {/* Tab: Reports (Staff/Admin Only) */}
      {currentTab === 'reports' && (isStaff(userProfile) || isAdmin(userProfile)) && <ReportsPage />}

      {/* Tab: Gallery File Store (Staff/Admin Only) */}
      {currentTab === 'gallery' && (isStaff(userProfile) || isAdmin(userProfile)) && <GalleryPage />}

      {/* Tab: Users (Admin Only) */}
      {currentTab === 'users' && isAdmin(userProfile) && <UsersPage />}

      {/* Tab: Properties (Admin Only) */}
      {currentTab === 'properties' && isAdmin(userProfile) && <PropertiesPage />}

      {/* Tab: Settings (Staff/Admin Only) */}
      {currentTab === 'settings' && (isStaff(userProfile) || isAdmin(userProfile)) && <SettingsPage />}

      {/* Global New Work Order Modal */}
      <NewWorkOrderModal
        isOpen={isNewTicketModalOpen}
        onClose={() => {
          setIsNewTicketModalOpen(false);
          setNewTicketPropertyId(undefined);
        }}
        defaultPropertyId={newTicketPropertyId}
        onCreated={(ticketId) => {
          setSelectedWorkOrderId(ticketId);
          setCurrentTab('work-orders');
        }}
      />

      {/* Global Resident Self-Withdraw Modal */}
      <ResidentWithdrawModal
        isOpen={isResidentWithdrawOpen}
        onClose={() => setIsResidentWithdrawOpen(false)}
        inventoryItems={sharedInventoryItems}
      />

      {/* Global Firebase Setup Modal */}
      <FirebaseSetupModal
        isOpen={isFirebaseSetupOpen}
        onClose={() => setIsFirebaseSetupOpen(false)}
      />
    </AppLayout>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <AppContent />
      </AuthProvider>
    </ToastProvider>
  );
}
