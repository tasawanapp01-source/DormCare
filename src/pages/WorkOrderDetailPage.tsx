/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Clock,
  Wrench,
  CheckCircle2,
  AlertTriangle,
  Building,
  User,
  Phone,
  Calendar,
  ExternalLink,
  Boxes,
  PlusCircle,
  FileText,
  XCircle,
  ShieldAlert,
  Building2,
  Trash2,
  Edit3,
  RotateCcw,
  Search,
  Check,
  X,
  Tag,
  Plus,
  Minus,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { useToast } from '../components/Toast';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  subscribeWorkOrderById,
  updateWorkOrderStatus,
  deleteWorkOrder,
  withdrawMultipleInventoryItemsAtomic,
  subscribeInventory,
  subscribeInventoryCategories,
  getStoredCategories,
  DEFAULT_INVENTORY_CATEGORIES,
  getCategoryDisplayName,
} from '../lib/firestoreService';
import {
  WorkOrder,
  TicketStatus,
  InventoryItem,
  ExternalContractorDetail,
} from '../types';
import { canChangeWorkOrderStatus, canCloseWorkOrder, canDeleteWorkOrder, canViewWorkOrder } from '../lib/permissions';

const STATUS_OPTIONS: Array<{ value: TicketStatus; label: string }> = [
  { value: 'pending', label: 'รอรับงาน' },
  { value: 'accepted', label: 'รับงานแล้ว' },
  { value: 'in_progress', label: 'กำลังซ่อม' },
  { value: 'waiting_parts', label: 'รออะไหล่' },
  { value: 'external_contractor', label: 'ส่งช่างนอก' },
  { value: 'completed', label: 'เสร็จสิ้น' },
  { value: 'cancelled', label: 'ยกเลิก' },
];

const STATUS_LABEL_MAP: Record<TicketStatus, string> = {
  pending: 'รอรับงาน',
  accepted: 'รับงานแล้ว',
  in_progress: 'กำลังซ่อม',
  waiting_parts: 'รออะไหล่',
  external_contractor: 'ส่งช่างนอก',
  completed: 'เสร็จสิ้น',
  cancelled: 'ยกเลิก',
};

interface WorkOrderDetailPageProps {
  workOrderId: string;
  onBack: () => void;
}

export const WorkOrderDetailPage: React.FC<WorkOrderDetailPageProps> = ({
  workOrderId,
  onBack,
}) => {
  const { userProfile, properties, accessibleProperties } = useAuth();
  const { showToast } = useToast();

  const [workOrder, setWorkOrder] = useState<WorkOrder | null>(null);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryCategories, setInventoryCategories] = useState<string[]>(() => getStoredCategories());
  const [isUpdating, setIsUpdating] = useState(false);

  // Inspection & Action form inputs
  const [inspectionNotes, setInspectionNotes] = useState('');
  const [actionTaken, setActionTaken] = useState('');

  // Modals state
  const [isWithdrawModalOpen, setIsWithdrawModalOpen] = useState(false);
  const [isContractorModalOpen, setIsContractorModalOpen] = useState(false);
  const [isCloseModalOpen, setIsCloseModalOpen] = useState(false);
  const [isCancelModalOpen, setIsCancelModalOpen] = useState(false);
  const [isStatusModalOpen, setIsStatusModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedImage, setSelectedImage] = useState<string | null>(null);

  // Edit status form
  const [targetStatus, setTargetStatus] = useState<TicketStatus>('pending');
  const [statusNote, setStatusNote] = useState('');

  // Multi-item Material withdrawal form
  const [withdrawCategoryFilter, setWithdrawCategoryFilter] = useState<string>('all');
  const [withdrawSearch, setWithdrawSearch] = useState('');
  const [withdrawCart, setWithdrawCart] = useState<Array<{ itemId: string; quantity: number }>>([]);

  // Contractor form
  const [contractorName, setContractorName] = useState('');
  const [contractorDetail, setContractorDetail] = useState('');
  const [contractorReason, setContractorReason] = useState('');
  const [contractorDate, setContractorDate] = useState(new Date().toISOString().split('T')[0]);
  const [contractorCost, setContractorCost] = useState(0);
  const [contractorPhone, setContractorPhone] = useState('');
  const [contractorOutcome, setContractorOutcome] = useState('');

  // Subscribe to work order directly by ID (works across all dormitories)
  useEffect(() => {
    if (!workOrderId || !userProfile) return;
    const unsub = subscribeWorkOrderById(workOrderId, (found) => {
      if (found && canViewWorkOrder(userProfile, found)) {
        setWorkOrder(found);
        setInspectionNotes(found.inspectionNotes || '');
        setActionTaken(found.actionTaken || '');
        if (found.externalContractor) {
          setContractorName(found.externalContractor.contractorName || '');
          setContractorDetail(found.externalContractor.detail || '');
          setContractorReason(found.externalContractor.reason || '');
          setContractorDate(found.externalContractor.sentDate || '');
          setContractorCost(found.externalContractor.cost || 0);
          setContractorOutcome(found.externalContractor.outcome || '');
          setContractorPhone(found.externalContractor.contactPhone || '');
        }
      } else {
        setWorkOrder(null);
      }
    });

    return () => {
      unsub();
    };
  }, [workOrderId, userProfile]);

  // Subscribe to all inventory items & categories from Inventory Management
  useEffect(() => {
    const unsubCats = subscribeInventoryCategories((cats) => {
      setInventoryCategories(cats);
    });
    return () => unsubCats();
  }, []);

  useEffect(() => {
    if (!userProfile) return;
    const unsubInv = subscribeInventory('all', (items) => {
      setInventoryItems(items);
    });
    return () => unsubInv();
  }, [userProfile]);

  const workOrderProperty =
    properties.find((p) => p.id === workOrder?.propertyId) ||
    accessibleProperties.find((p) => p.id === workOrder?.propertyId) ||
    null;

  if (!workOrder) {
    return (
      <div className="bg-white rounded-3xl p-12 text-center border border-slate-200">
        <h3 className="text-base font-bold text-slate-800">กำลังโหลดข้อมูลใบแจ้งซ่อม...</h3>
        <button
          onClick={onBack}
          className="mt-4 px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-xl"
        >
          กลับหน้ารายการ
        </button>
      </div>
    );
  }

  const canEdit = canChangeWorkOrderStatus(userProfile, workOrder);
  const canDelete = canDeleteWorkOrder(userProfile, workOrder);

  // Status handlers
  const handleAcceptTicket = async () => {
    if (!userProfile) return;
    setIsUpdating(true);
    try {
      await updateWorkOrderStatus(workOrder, 'accepted', 'ช่างกดรับงานและเข้าตรวจสอบ', userProfile, {
        technicianUid: userProfile.uid,
        technicianName: userProfile.displayName,
      });
      showToast('success', 'รับงานสำเร็จ', 'ระบบบันทึกช่างผู้รับผิดชอบเรียบร้อย');
    } catch (err: unknown) {
      showToast('error', 'ไม่สามารถเปลี่ยนสถานะได้', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleStartRepair = async () => {
    if (!userProfile) return;
    setIsUpdating(true);
    try {
      await updateWorkOrderStatus(workOrder, 'in_progress', 'ช่างเริ่มดำเนินการซ่อมแซม', userProfile, {
        inspectionNotes: inspectionNotes.trim(),
        actionTaken: actionTaken.trim(),
      });
      showToast('success', 'อัปเดตสถานะสำเร็จ', 'กำลังดำเนินการซ่อมแซม');
    } catch (err: unknown) {
      showToast('error', 'เกิดข้อผิดพลาด', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSaveNotes = async () => {
    if (!userProfile) return;
    setIsUpdating(true);
    try {
      await updateWorkOrderStatus(workOrder, workOrder.status, 'บันทึกความคืบหน้าการตรวจซ่อม', userProfile, {
        inspectionNotes: inspectionNotes.trim(),
        actionTaken: actionTaken.trim(),
      });
      showToast('success', 'บันทึกผลการตรวจสอบสำเร็จ');
    } catch (err: unknown) {
      showToast('error', 'เกิดข้อผิดพลาด', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleSaveExternalContractor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;

    if (!contractorName.trim() || !contractorDetail.trim()) {
      showToast('error', 'ข้อมูลไม่ครบ', 'กรุณาระบุชื่อผู้รับเหมาและรายละเอียด');
      return;
    }

    setIsUpdating(true);
    try {
      const contractorData: ExternalContractorDetail = {
        contractorName: contractorName.trim(),
        detail: contractorDetail.trim(),
        reason: contractorReason.trim(),
        sentDate: contractorDate,
        cost: Number(contractorCost) || 0,
        outcome: contractorOutcome.trim(),
        contactPhone: contractorPhone.trim(),
        updatedAt: new Date().toISOString(),
      };

      await updateWorkOrderStatus(workOrder, 'external_contractor', `ส่งงานให้ผู้รับเหมาภายนอก: ${contractorName}`, userProfile, {
        externalContractor: contractorData,
      });

      showToast('success', 'บันทึกการส่งช่างภายนอกสำเร็จ');
      setIsContractorModalOpen(false);
    } catch (err: unknown) {
      showToast('error', 'เกิดข้อผิดพลาด', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsUpdating(false);
    }
  };

  const openWithdrawModal = () => {
    setWithdrawCategoryFilter('all');
    setWithdrawSearch('');
    setWithdrawCart([]);
    setIsWithdrawModalOpen(true);
  };

  const getWithdrawCartQty = (itemId: string) =>
    withdrawCart.find((c) => c.itemId === itemId)?.quantity || 0;

  const handleAddWithdrawCartItem = (item: InventoryItem) => {
    setWithdrawCart((prev) => {
      const existing = prev.find((c) => c.itemId === item.id);
      if (existing) {
        if (existing.quantity >= item.quantity) {
          showToast('info', 'ถึงจำนวนสูงสุดในคลังแล้ว', `${item.name} คงเหลือ ${item.quantity} ${item.unit}`);
          return prev;
        }
        return prev.map((c) =>
          c.itemId === item.id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { itemId: item.id, quantity: 1 }];
    });
  };

  const handleUpdateWithdrawCartQty = (itemId: string, nextQty: number, maxStock: number) => {
    if (nextQty <= 0) {
      setWithdrawCart((prev) => prev.filter((c) => c.itemId !== itemId));
      return;
    }
    const clamped = Math.min(nextQty, maxStock);
    setWithdrawCart((prev) =>
      prev.map((c) => (c.itemId === itemId ? { ...c, quantity: clamped } : c))
    );
  };

  const handleRemoveWithdrawCartItem = (itemId: string) => {
    setWithdrawCart((prev) => prev.filter((c) => c.itemId !== itemId));
  };

  // Atomic Multi-Item Material Withdrawal
  const handleConfirmWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile || !workOrder) return;

    if (withdrawCart.length === 0) {
      showToast('error', 'เลือกพัสดุ', 'กรุณาเลือกรายการวัสดุที่ต้องการเบิกอย่างน้อย 1 รายการ');
      return;
    }

    for (const entry of withdrawCart) {
      const item = inventoryItems.find((i) => i.id === entry.itemId);
      if (!item) {
        showToast('error', 'ไม่พบพัสดุ', 'มีรายการพัสดุที่ไม่พบในระบบ กรุณาเลือกใหม่อีกครั้ง');
        return;
      }
      if (entry.quantity <= 0 || entry.quantity > item.quantity) {
        showToast(
          'error',
          'ยอดคงเหลือไม่พอ',
          `${item.name} มีสต็อกเพียง ${item.quantity} ${item.unit}`
        );
        return;
      }
    }

    setIsUpdating(true);
    try {
      const withdrawn = await withdrawMultipleInventoryItemsAtomic({
        propertyId: workOrder.propertyId,
        items: withdrawCart,
        ticketId: workOrder.id,
        workOrder,
        reason: workOrder.id,
        type: 'withdraw_work_order',
        user: userProfile,
      });

      const summaryText = withdrawn
        .map((w) => `${w.itemName} (${w.quantity} ${w.unit})`)
        .join(', ');

      showToast(
        'success',
        `เบิกวัสดุสำเร็จ ${withdrawn.length} รายการ (ตัดสต็อกทันที)`,
        `${summaryText} · ใบงาน ${workOrder.id}`
      );
      setIsWithdrawModalOpen(false);
      setWithdrawCart([]);
      setWithdrawSearch('');
    } catch (err: unknown) {
      showToast(
        'error',
        'การเบิกล้มเหลว',
        err instanceof Error ? err.message : 'สต็อกไม่พอหรือเกิดข้อผิดพลาด'
      );
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCloseTicket = async () => {
    if (!userProfile) return;
    const check = canCloseWorkOrder(userProfile, {
      ...workOrder,
      inspectionNotes,
      actionTaken,
    });

    if (!check.allowed) {
      showToast('error', 'ไม่สามารถปิดงานได้', check.reason);
      setIsCloseModalOpen(false);
      return;
    }

    setIsUpdating(true);
    try {
      await updateWorkOrderStatus(workOrder, 'completed', 'ตรวจรับงานซ่อมแซมเสร็จสมบูรณ์ ปิดงาน', userProfile, {
        status: 'completed',
        inspectionNotes: inspectionNotes.trim(),
        actionTaken: actionTaken.trim(),
        closedAt: new Date().toISOString(),
        closedByUid: userProfile.uid,
        closedByName: userProfile.displayName,
      });

      showToast('success', 'ปิดงานซ่อมแซมเสร็จสิ้น', `ใบงาน ${workOrder.id} ได้รับการปิดเรียบร้อย`);
      setIsCloseModalOpen(false);
    } catch (err: unknown) {
      showToast('error', 'เกิดข้อผิดพลาด', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCancelTicket = async () => {
    if (!userProfile) return;
    setIsUpdating(true);
    try {
      await updateWorkOrderStatus(workOrder, 'cancelled', 'ยกเลิกใบแจ้งซ่อม', userProfile, {
        status: 'cancelled',
      });
      showToast('info', 'ยกเลิกใบแจ้งซ่อมแล้ว');
      setIsCancelModalOpen(false);
    } catch (err: unknown) {
      showToast('error', 'เกิดข้อผิดพลาด', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsUpdating(false);
    }
  };

  const openStatusModal = () => {
    setTargetStatus(workOrder.status);
    setStatusNote('');
    setIsStatusModalOpen(true);
  };

  const handleChangeStatusSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;
    if (targetStatus === workOrder.status) {
      showToast('info', 'สถานะเดิมอยู่แล้ว', 'กรุณาเลือกสถานะใหม่ที่ต้องการเปลี่ยน');
      return;
    }

    setIsUpdating(true);
    try {
      const fromLabel = STATUS_LABEL_MAP[workOrder.status] || workOrder.status;
      const toLabel = STATUS_LABEL_MAP[targetStatus] || targetStatus;
      const noteText =
        statusNote.trim() || `เจ้าหน้าที่แก้ไขสถานะใบงานจาก "${fromLabel}" เป็น "${toLabel}"`;

      const extraUpdates: Partial<WorkOrder> = {};
      if (targetStatus === 'accepted' && !workOrder.technicianUid) {
        extraUpdates.technicianUid = userProfile.uid;
        extraUpdates.technicianName = userProfile.displayName;
      }
      if (
        targetStatus !== 'cancelled' &&
        targetStatus !== 'external_contractor' &&
        (inspectionNotes.trim() !== (workOrder.inspectionNotes || '') ||
          actionTaken.trim() !== (workOrder.actionTaken || ''))
      ) {
        extraUpdates.inspectionNotes = inspectionNotes.trim();
        extraUpdates.actionTaken = actionTaken.trim();
      }

      await updateWorkOrderStatus(workOrder, targetStatus, noteText, userProfile, extraUpdates);
      showToast('success', 'แก้ไขสถานะใบงานสำเร็จ', `เปลี่ยนสถานะเป็น "${toLabel}" เรียบร้อย`);
      setIsStatusModalOpen(false);
    } catch (err: unknown) {
      showToast('error', 'ไม่สามารถแก้ไขสถานะได้', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleDeleteTicket = async () => {
    if (!userProfile) return;
    setIsUpdating(true);
    try {
      await deleteWorkOrder(workOrder, userProfile);
      showToast('success', 'ลบใบแจ้งซ่อมสำเร็จ', `ลบใบงาน ${workOrder.id} ออกจากระบบแล้ว`);
      setIsDeleteModalOpen(false);
      onBack();
    } catch (err: unknown) {
      showToast('error', 'ไม่สามารถลบใบงานได้', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top back button & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-900 bg-white px-3.5 py-2 rounded-xl border border-slate-200 transition-colors shadow-2xs cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> กลับหน้ารายการ
        </button>

        <div className="flex items-center gap-2 flex-wrap">
          {canEdit && (
            <button
              type="button"
              onClick={openStatusModal}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-3.5 py-2 rounded-xl transition-colors cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" /> แก้ไขสถานะใบงาน
            </button>
          )}
          {workOrder.status !== 'completed' && workOrder.status !== 'cancelled' && canEdit && (
            <button
              type="button"
              onClick={() => setIsCancelModalOpen(true)}
              className="text-xs font-medium text-amber-700 hover:bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl transition-colors cursor-pointer"
            >
              ยกเลิกใบงาน
            </button>
          )}
          {canDelete && (
            <button
              type="button"
              onClick={() => setIsDeleteModalOpen(true)}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-3.5 py-2 rounded-xl transition-colors cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" /> ลบใบงาน
            </button>
          )}
        </div>
      </div>

      {/* Main Ticket Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200/80 shadow-xs space-y-6">
        {/* Header with Ticket ID & Badges */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-6 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap mb-2">
              <span className="text-sm font-mono font-bold text-indigo-700 bg-indigo-50 px-3 py-1 rounded-lg border border-indigo-200">
                {workOrder.id}
              </span>
              {workOrderProperty && (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-indigo-50/70 text-indigo-800 border border-indigo-200/70 inline-flex items-center gap-1">
                  <Building2 className="w-3.5 h-3.5 text-indigo-500" />
                  [{workOrderProperty.code}] {workOrderProperty.name}
                </span>
              )}
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                หมวด: {getCategoryDisplayName(workOrder.category)}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug">
              {workOrder.description || workOrder.title}
            </h1>
          </div>

          <div className="text-right shrink-0">
            <span
              className={`inline-block px-4 py-1.5 rounded-full text-xs font-bold ${
                workOrder.status === 'completed'
                  ? 'bg-emerald-100 text-emerald-800'
                  : workOrder.status === 'cancelled'
                  ? 'bg-slate-200 text-slate-700'
                  : workOrder.status === 'pending'
                  ? 'bg-blue-100 text-blue-800'
                  : workOrder.status === 'accepted'
                  ? 'bg-indigo-100 text-indigo-800'
                  : workOrder.status === 'waiting_parts'
                  ? 'bg-purple-100 text-purple-800'
                  : workOrder.status === 'external_contractor'
                  ? 'bg-orange-100 text-orange-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              สถานะ: {STATUS_LABEL_MAP[workOrder.status] || workOrder.status}
            </span>
            <div className="text-[11px] text-slate-400 mt-1">
              สร้างเมื่อ: {new Date(workOrder.createdAt).toLocaleDateString('th-TH', { hour: '2-digit', minute: '2-digit' })}
            </div>
          </div>
        </div>

        {/* Location & Requester Info Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200/70 text-xs">
          <div>
            <div className="text-slate-400 font-semibold mb-0.5">สถานที่เกิดเหตุ</div>
            <div className="font-bold text-slate-800 flex items-center gap-1">
              <Building className="w-3.5 h-3.5 text-indigo-500" />
              {workOrder.building ? `${workOrder.building} ` : ''}ห้อง {workOrder.room}
              {workOrder.floor && workOrder.floor !== '-' ? ` (ชั้น ${workOrder.floor})` : ''}
            </div>
          </div>
          <div>
            <div className="text-slate-400 font-semibold mb-0.5">ผู้แจ้งปัญหา</div>
            <div className="font-bold text-slate-800 flex items-center gap-1">
              <User className="w-3.5 h-3.5 text-indigo-500" />
              {workOrder.requesterName}
            </div>
          </div>
          <div>
            <div className="text-slate-400 font-semibold mb-0.5">เบอร์ติดต่อ</div>
            <div className="font-bold text-slate-800 flex items-center gap-1">
              <Phone className="w-3.5 h-3.5 text-indigo-500" />
              {workOrder.requesterPhone || '-'}
            </div>
          </div>
          <div>
            <div className="text-slate-400 font-semibold mb-0.5">ช่างผู้รับผิดชอบ</div>
            <div className="font-bold text-slate-800 flex items-center gap-1">
              <Wrench className="w-3.5 h-3.5 text-indigo-500" />
              {workOrder.technicianName || 'ยังไม่มีช่างรับงาน'}
            </div>
          </div>
        </div>

        {/* Description & Attached Images */}
        <div className="space-y-4">
          <div>
            <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
              รายละเอียดอาการชำรุด
            </h3>
            <div className="p-4 rounded-2xl bg-slate-50/50 border border-slate-200/80 text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
              {workOrder.description}
            </div>
          </div>

          {/* Attached Images */}
          {workOrder.images && workOrder.images.length > 0 && (
            <div>
              <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2">
                รูปภาพประกอบจากผู้แจ้ง ({workOrder.images.length} รูป)
              </h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {workOrder.images.map((img, idx) => (
                  <div
                    key={idx}
                    onClick={() => setSelectedImage(img)}
                    className="relative aspect-video rounded-xl overflow-hidden border border-slate-200 shadow-2xs group cursor-pointer bg-slate-100"
                  >
                    <img
                      src={img}
                      alt={`Issue attachment ${idx + 1}`}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                    />
                    <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-medium">
                      คลิกเพื่อดูภาพขยาย
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Technician Workflow Section (Staff & Admin only) */}
        {canEdit && (
          <div className="p-6 rounded-3xl bg-indigo-50/40 border border-indigo-100 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-indigo-950 flex items-center gap-2">
                <Wrench className="w-4 h-4 text-indigo-600" />
                การดำเนินการของช่าง (Technician Operations)
              </h3>
              <div className="flex items-center gap-2 flex-wrap">
                {workOrder.status === 'pending' && (
                  <button
                    type="button"
                    onClick={handleAcceptTicket}
                    disabled={isUpdating}
                    className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-xs transition-colors cursor-pointer"
                  >
                    กดรับงานใบนี้
                  </button>
                )}
                {workOrder.status === 'accepted' && (
                  <button
                    type="button"
                    onClick={handleStartRepair}
                    disabled={isUpdating}
                    className="px-4 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-xs transition-colors cursor-pointer"
                  >
                    เริ่มลงมือซ่อม
                  </button>
                )}
                {workOrder.status !== 'completed' && workOrder.status !== 'cancelled' && (
                  <>
                    <button
                      type="button"
                      onClick={openWithdrawModal}
                      className="px-3 py-2 text-xs font-semibold text-amber-800 bg-amber-100 hover:bg-amber-200 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <Boxes className="w-3.5 h-3.5" /> เบิกพัสดุในงานนี้
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsContractorModalOpen(true)}
                      className="px-3 py-2 text-xs font-semibold text-orange-800 bg-orange-100 hover:bg-orange-200 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <ExternalLink className="w-3.5 h-3.5" /> ส่งช่างภายนอก
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsCloseModalOpen(true)}
                      className="px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl shadow-xs transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> ปิดงานซ่อม
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={openStatusModal}
                  className="px-3.5 py-2 text-xs font-semibold text-indigo-700 bg-white hover:bg-indigo-100 border border-indigo-200 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" /> แก้ไข / ย้อนกลับสถานะ
                </button>
              </div>
            </div>

            {(workOrder.status === 'completed' || workOrder.status === 'cancelled') && (
              <div className="p-3.5 rounded-2xl bg-white/80 border border-indigo-200/80 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                <span>
                  ใบงานนี้อยู่ในสถานะ <strong>{STATUS_LABEL_MAP[workOrder.status]}</strong> — เจ้าหน้าที่และผู้ดูแลสามารถกด{' '}
                  <strong>แก้ไข / ย้อนกลับสถานะ</strong> เพื่อเปลี่ยนกลับไปดำเนินการต่อได้
                </span>
              </div>
            )}

            {/* Inspection & Action input fields */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  บันทึกผลการตรวจสอบหน้างาน
                </label>
                <textarea
                  rows={2}
                  value={inspectionNotes}
                  onChange={(e) => setInspectionNotes(e.target.value)}
                  placeholder="ระบุสาเหตุที่ชำรุด เช่น ท่ออุดตันจากคราบสบู่, สายไฟขาดใน..."
                  className="w-full text-xs p-3 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  รายละเอียดการดำเนินงาน / วิธีแก้ไข
                </label>
                <textarea
                  rows={2}
                  value={actionTaken}
                  onChange={(e) => setActionTaken(e.target.value)}
                  placeholder="ระบุสิ่งที่ช่างทำ เช่น ทำการเปลี่ยนสายชำระชุดใหม่ พันเกลียว และทดสอบแรงดันน้ำ..."
                  className="w-full text-xs p-3 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleSaveNotes}
                disabled={isUpdating}
                className="px-4 py-1.5 text-xs font-semibold text-indigo-700 bg-white hover:bg-indigo-50 border border-indigo-200 rounded-xl"
              >
                บันทึกความคืบหน้า
              </button>
            </div>
          </div>
        )}

        {/* Materials Used in This Ticket */}
        <div>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <Boxes className="w-4 h-4 text-amber-600" />
              รายการพัสดุและอะไหล่ที่เบิกใช้ (ตัดสต็อกแล้ว)
            </h3>
            {workOrder.materialsUsed && workOrder.materialsUsed.length > 0 && (
              <span className="text-xs font-semibold text-slate-500 font-mono tabular-nums">
                รวม {workOrder.materialsUsed.length} รายการ
              </span>
            )}
          </div>

          {!workOrder.materialsUsed || workOrder.materialsUsed.length === 0 ? (
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/70 text-xs text-slate-400 text-center">
              ยังไม่มีการเบิกวัสดุในใบแจ้งซ่อมนี้
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 font-semibold text-slate-700">
                  <tr>
                    <th className="p-3">รหัสพัสดุ</th>
                    <th className="p-3">ชื่อรายการ</th>
                    <th className="p-3 text-right">จำนวนที่ใช้</th>
                    <th className="p-3">ผู้เบิก</th>
                    <th className="p-3">เวลาที่เบิก</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-slate-800">
                  {workOrder.materialsUsed.map((m, idx) => (
                    <tr key={idx} className="hover:bg-slate-50">
                      <td className="p-3 font-mono font-medium text-slate-600">{m.itemCode}</td>
                      <td className="p-3 font-medium">{m.itemName}</td>
                      <td className="p-3 text-right font-bold font-mono tabular-nums">
                        {m.quantity} {m.unit}
                      </td>
                      <td className="p-3 text-slate-600">{m.withdrawnByName}</td>
                      <td className="p-3 text-slate-400 font-mono tabular-nums text-[11px] whitespace-nowrap">
                        {m.withdrawnAt
                          ? new Date(m.withdrawnAt).toLocaleDateString('th-TH', {
                              day: 'numeric',
                              month: 'short',
                              hour: '2-digit',
                              minute: '2-digit',
                            })
                          : '-'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* External Contractor Details Card (If sent) */}
        {workOrder.externalContractor && (
          <div className="p-5 rounded-2xl bg-orange-50/60 border border-orange-200 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-orange-950 flex items-center gap-1.5">
                <ExternalLink className="w-4 h-4 text-orange-600" />
                รายละเอียดการส่งผู้รับเหมา / ช่างภายนอก
              </h3>
              <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-orange-100 text-orange-800">
                ส่งงานเมื่อ {workOrder.externalContractor.sentDate}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <span className="text-slate-500">ชื่อผู้รับเหมา:</span>
                <div className="font-bold text-slate-900">{workOrder.externalContractor.contractorName}</div>
              </div>
              <div>
                <span className="text-slate-500">ค่าใช้จ่ายประมาณการ:</span>
                <div className="font-bold text-slate-900">
                  {workOrder.externalContractor.cost ? `${workOrder.externalContractor.cost.toLocaleString()} บาท` : 'รอประเมิน'}
                </div>
              </div>
              <div>
                <span className="text-slate-500">เบอร์ติดต่อ:</span>
                <div className="font-bold text-slate-900">{workOrder.externalContractor.contactPhone || '-'}</div>
              </div>
            </div>

            <div className="text-xs space-y-1">
              <div>
                <span className="font-semibold text-slate-700">สาเหตุที่ส่งงานภายนอก:</span>{' '}
                <span className="text-slate-800">{workOrder.externalContractor.reason}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-700">รายละเอียดงาน:</span>{' '}
                <span className="text-slate-800">{workOrder.externalContractor.detail}</span>
              </div>
              {workOrder.externalContractor.outcome && (
                <div>
                  <span className="font-semibold text-slate-700">ผลการดำเนินงาน:</span>{' '}
                  <span className="text-emerald-700 font-medium">{workOrder.externalContractor.outcome}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Completion summary if completed */}
        {workOrder.status === 'completed' && (
          <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-5 h-5 text-emerald-600" />
              <div>
                <span className="font-bold">งานซ่อมเสร็จสิ้นสมบูรณ์</span>
                <div className="text-[11px] text-emerald-700">
                  ปิดงานโดย {workOrder.closedByName || 'เจ้าหน้าที่'} เมื่อ{' '}
                  {workOrder.closedAt ? new Date(workOrder.closedAt).toLocaleDateString('th-TH', { hour: '2-digit', minute: '2-digit' }) : '-'}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Multi-Item Material Withdrawal Modal (Connected to Shared Inventory Management) */}
      {isWithdrawModalOpen && (() => {
        const activeItemsInSystem = inventoryItems.filter(
          (item) => item.isActive !== false && item.quantity > 0
        );

        const allWithdrawCategories = Array.from(
          new Set([
            ...DEFAULT_INVENTORY_CATEGORIES,
            ...inventoryCategories,
            ...activeItemsInSystem.map((i) => i.category),
          ])
        ).filter(Boolean);

        const availableWithdrawItems = activeItemsInSystem
          .filter((item) => withdrawCategoryFilter === 'all' || item.category === withdrawCategoryFilter)
          .filter((item) => {
            if (!withdrawSearch.trim()) return true;
            const q = withdrawSearch.toLowerCase();
            return (
              item.itemCode.toLowerCase().includes(q) ||
              item.name.toLowerCase().includes(q) ||
              item.category.toLowerCase().includes(q) ||
              (item.location || '').toLowerCase().includes(q)
            );
          })
          .sort((a, b) => (a.itemCode || '').localeCompare(b.itemCode || '', 'th'));

        const cartDetails = withdrawCart
          .map((entry) => {
            const item = inventoryItems.find((i) => i.id === entry.itemId);
            if (!item) return null;
            return { ...entry, item };
          })
          .filter((x): x is { itemId: string; quantity: number; item: InventoryItem } => Boolean(x));

        const totalUnits = cartDetails.reduce((sum, entry) => sum + entry.quantity, 0);

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs no-print overflow-y-auto">
            <div className="bg-white rounded-3xl max-w-4xl w-full p-5 sm:p-6 shadow-2xl border border-slate-100 my-6 max-h-[92vh] flex flex-col">
              {/* Modal Header */}
              <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 shrink-0">
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-900 flex items-center gap-2">
                    <Boxes className="w-5 h-5 text-amber-600" />
                    เบิกพัสดุสำหรับใบแจ้งซ่อมนี้ (เลือกได้หลายรายการ)
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    เชื่อมต่อคลังวัสดุและอะไหล่กลาง (ใช้ร่วมกันทุกหอพัก) · ตัดสต็อกพร้อมกันในใบงาน{' '}
                    <span className="font-mono font-bold text-indigo-700">{workOrder.id}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsWithdrawModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <form onSubmit={handleConfirmWithdraw} className="flex-1 overflow-y-auto pt-4 space-y-5">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                  {/* Left Pane: Category + Search + Catalog */}
                  <div className="lg:col-span-7 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      {/* 1. เลือกหมวดพัสดุ */}
                      <div className="sm:col-span-5">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          1. เลือกหมวดพัสดุ
                        </label>
                        <select
                          value={withdrawCategoryFilter}
                          onChange={(e) => setWithdrawCategoryFilter(e.target.value)}
                          className="w-full text-xs p-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                        >
                          <option value="all">ทุกหมวดพัสดุ ({activeItemsInSystem.length})</option>
                          {allWithdrawCategories.map((cat) => {
                            const count = activeItemsInSystem.filter((i) => i.category === cat).length;
                            return (
                              <option key={cat} value={cat}>
                                {cat} ({count})
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      {/* 2. ค้นหารายการพัสดุ */}
                      <div className="sm:col-span-7">
                        <div className="flex items-center justify-between mb-1">
                          <label className="block text-xs font-semibold text-slate-700">
                            2. ค้นหาและเพิ่มรายการพัสดุ
                          </label>
                          <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                            พบ {availableWithdrawItems.length} รายการ
                          </span>
                        </div>
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                          <input
                            type="text"
                            value={withdrawSearch}
                            onChange={(e) => setWithdrawSearch(e.target.value)}
                            placeholder="พิมพ์รหัสพัสดุ, ชื่อวัสดุ หรือที่เก็บ..."
                            className="w-full text-xs pl-9 pr-8 py-2.5 rounded-xl border border-slate-300 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                          />
                          {withdrawSearch && (
                            <button
                              type="button"
                              onClick={() => setWithdrawSearch('')}
                              className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                              title="ล้างคำค้นหา"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Item Catalog List */}
                    <div className="max-h-72 overflow-y-auto rounded-2xl border border-slate-200 divide-y divide-slate-100 bg-white">
                      {availableWithdrawItems.length === 0 ? (
                        <div className="p-6 text-center text-xs text-amber-700 bg-amber-50/50">
                          ไม่พบรายการพัสดุที่มีสต็อกคงเหลือตามหมวดหมู่หรือคำค้นหานี้
                        </div>
                      ) : (
                        availableWithdrawItems.map((item) => {
                          const qtyInCart = getWithdrawCartQty(item.id);
                          const isSelected = qtyInCart > 0;
                          return (
                            <div
                              key={item.id}
                              className={`px-3 py-2.5 transition-colors flex items-center justify-between gap-2 ${
                                isSelected ? 'bg-amber-50/70' : 'hover:bg-slate-50'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-[11px] font-mono font-bold text-indigo-700">
                                    {item.itemCode}
                                  </span>
                                  <span className="text-xs font-semibold text-slate-900 truncate">
                                    {item.name}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                                  <span className="inline-flex items-center gap-0.5">
                                    <Tag className="w-2.5 h-2.5" /> {item.category}
                                  </span>
                                  {item.location && (
                                    <>
                                      <span aria-hidden="true">·</span>
                                      <span>{item.location}</span>
                                    </>
                                  )}
                                  <span aria-hidden="true">·</span>
                                  <span className="font-semibold font-mono tabular-nums text-emerald-700">
                                    เหลือ {item.quantity} {item.unit}
                                  </span>
                                </div>
                              </div>

                              <div className="shrink-0">
                                {isSelected ? (
                                  <div className="inline-flex items-center gap-1 bg-white border border-amber-300 rounded-xl p-0.5 shadow-2xs">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleUpdateWithdrawCartQty(item.id, qtyInCart - 1, item.quantity)
                                      }
                                      className="w-6 h-6 rounded-lg text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                                      title="ลดจำนวน"
                                    >
                                      <Minus className="w-3 h-3" />
                                    </button>
                                    <span className="w-7 text-center text-xs font-bold text-amber-800 font-mono tabular-nums">
                                      {qtyInCart}
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        handleUpdateWithdrawCartQty(item.id, qtyInCart + 1, item.quantity)
                                      }
                                      disabled={qtyInCart >= item.quantity}
                                      className="w-6 h-6 rounded-lg text-amber-700 hover:bg-amber-50 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                                      title="เพิ่มจำนวน"
                                    >
                                      <Plus className="w-3 h-3" />
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleAddWithdrawCartItem(item)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-100/80 hover:bg-amber-200 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    เพิ่ม
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* Right Pane: Selected Items + Quantity + Auto Ticket ID Reason */}
                  <div className="lg:col-span-5 bg-slate-50/70 rounded-2xl border border-slate-200/80 p-4 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-xs font-bold text-slate-900">
                          3. รายการพัสดุที่จะเบิกและจำนวนที่ใช้
                        </h4>
                        <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                          เลือกแล้ว {cartDetails.length} รายการ · รวม {totalUnits} หน่วย
                        </p>
                      </div>
                      {cartDetails.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setWithdrawCart([])}
                          className="text-[11px] font-semibold text-rose-600 hover:text-rose-700 cursor-pointer"
                        >
                          ล้างรายการ
                        </button>
                      )}
                    </div>

                    {cartDetails.length === 0 ? (
                      <div className="p-6 rounded-xl border border-dashed border-slate-300 bg-white text-center text-xs text-slate-400">
                        ยังไม่ได้เลือกพัสดุ — กด &quot;+ เพิ่ม&quot; จากรายการด้านซ้าย (เลือกได้มากกว่า 1 อย่าง)
                      </div>
                    ) : (
                      <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                        {cartDetails.map(({ item, quantity }) => (
                          <div
                            key={item.id}
                            className="p-2.5 rounded-xl border border-slate-200 bg-white flex items-center justify-between gap-2"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-slate-900 truncate">
                                <span className="font-mono text-indigo-700 mr-1">{item.itemCode}</span>
                                {item.name}
                              </div>
                              <div className="text-[11px] text-slate-500 font-mono tabular-nums">
                                คงเหลือ {item.quantity} {item.unit}
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <input
                                type="number"
                                min={1}
                                max={item.quantity}
                                value={quantity}
                                onChange={(e) =>
                                  handleUpdateWithdrawCartQty(
                                    item.id,
                                    parseInt(e.target.value, 10) || 1,
                                    item.quantity
                                  )
                                }
                                className="w-16 text-xs text-center font-mono tabular-nums font-bold p-1.5 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                              />
                              <span className="text-[11px] text-slate-600 w-9 truncate">{item.unit}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveWithdrawCartItem(item.id)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
                                title="ลบรายการนี้"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 4. เหตุผลใช้รหัสแจ้งซ่อม */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        4. เหตุผล (ใช้รหัสแจ้งซ่อมอัตโนมัติ)
                      </label>
                      <input
                        type="text"
                        value={workOrder.id}
                        readOnly
                        className="w-full text-xs p-2.5 rounded-xl border border-slate-200 bg-slate-100 text-slate-700 font-mono font-bold cursor-not-allowed"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => setIsWithdrawModalOpen(false)}
                    disabled={isUpdating}
                    className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                  >
                    ยกเลิก
                  </button>
                  <button
                    type="submit"
                    disabled={isUpdating || cartDetails.length === 0}
                    className="px-5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 disabled:opacity-50 rounded-xl shadow-xs cursor-pointer inline-flex items-center gap-1.5"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {isUpdating
                      ? 'กำลังตัดสต็อก...'
                      : `ยืนยันการเบิกพัสดุ (${cartDetails.length} รายการ)`}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* External Contractor Modal */}
      {isContractorModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100">
            <h3 className="text-base font-bold text-slate-900 mb-1 flex items-center gap-2">
              <ExternalLink className="w-5 h-5 text-orange-600" />
              ส่งงานต่อให้ช่าง / ผู้รับเหมาภายนอก
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              บันทึกรายละเอียดสำหรับงานที่ต้องการเครื่องมือพิเศษหรือประกันศูนย์
            </p>

            <form onSubmit={handleSaveExternalContractor} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ชื่อผู้รับเหมา / ศูนย์บริการ <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={contractorName}
                  onChange={(e) => setContractorName(e.target.value)}
                  placeholder="เช่น หจก. เย็นใจแอร์เซอร์วิส"
                  required
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  สาเหตุที่ต้องส่งภายนอก <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={contractorReason}
                  onChange={(e) => setContractorReason(e.target.value)}
                  placeholder="เช่น ต้องเชื่อมระบบท่อแวคคั่ม, เครื่องมือช่างหอพักไม่เพียงพอ"
                  required
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  รายละเอียดงานที่ให้ผู้รับเหมาทำ <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={2}
                  value={contractorDetail}
                  onChange={(e) => setContractorDetail(e.target.value)}
                  placeholder="ระบุเนื้องาน เช่น เปลี่ยนคอมเพรสเซอร์แอร์..."
                  required
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    วันที่ส่งงาน <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="date"
                    value={contractorDate}
                    onChange={(e) => setContractorDate(e.target.value)}
                    required
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    ประมาณการค่าใช้จ่าย (บาท)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={contractorCost}
                    onChange={(e) => setContractorCost(parseFloat(e.target.value) || 0)}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  เบอร์โทรติดต่อผู้รับเหมา
                </label>
                <input
                  type="tel"
                  value={contractorPhone}
                  onChange={(e) => setContractorPhone(e.target.value)}
                  placeholder="เช่น 081-999-8888"
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ผลการดำเนินงาน / นัดหมาย
                </label>
                <input
                  type="text"
                  value={contractorOutcome}
                  onChange={(e) => setContractorOutcome(e.target.value)}
                  placeholder="เช่น ช่างจะเข้าดำเนินการวันพุธที่ 28 เวลา 10:00 น."
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsContractorModalOpen(false)}
                  disabled={isUpdating}
                  className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-xl"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="px-5 py-2 text-xs font-bold text-white bg-orange-600 hover:bg-orange-700 rounded-xl shadow-xs"
                >
                  บันทึกส่งช่างภายนอก
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Close Ticket Confirmation Modal */}
      <ConfirmModal
        isOpen={isCloseModalOpen}
        title="ยืนยันการปิดงานซ่อมแซม"
        message={`คุณต้องการยืนยันว่างานซ่อมแซมใบงาน ${workOrder.id} ได้รับการตรวจสอบและซ่อมแซมเสร็จสิ้นสมบูรณ์แล้วหรือไม่?`}
        confirmText="ยืนยันปิดงาน"
        cancelText="กลับไปแก้ไข"
        isLoading={isUpdating}
        onConfirm={handleCloseTicket}
        onClose={() => setIsCloseModalOpen(false)}
      />

      {/* Cancel Ticket Modal */}
      <ConfirmModal
        isOpen={isCancelModalOpen}
        title="ยืนยันการยกเลิกใบแจ้งซ่อม"
        message={`คุณต้องการยกเลิกใบแจ้งซ่อม ${workOrder.id} หรือไม่?`}
        confirmText="ยกเลิกใบงาน"
        cancelText="ย้อนกลับ"
        isDestructive={true}
        isLoading={isUpdating}
        onConfirm={handleCancelTicket}
        onClose={() => setIsCancelModalOpen(false)}
      />

      {/* Delete Ticket Modal */}
      <ConfirmModal
        isOpen={isDeleteModalOpen}
        title="ยืนยันการลบใบแจ้งซ่อม"
        message={`คุณต้องการลบใบแจ้งซ่อม ${workOrder.id} ออกจากระบบอย่างถาวรหรือไม่? การลบนี้ไม่สามารถกู้คืนได้`}
        confirmText="ลบใบงานถาวร"
        cancelText="ยกเลิก"
        isDestructive={true}
        isLoading={isUpdating}
        onConfirm={handleDeleteTicket}
        onClose={() => setIsDeleteModalOpen(false)}
      />

      {/* Edit / Revert Status Modal */}
      {isStatusModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100">
            <h3 className="text-base font-bold text-slate-900 mb-1 flex items-center gap-2">
              <RotateCcw className="w-5 h-5 text-indigo-600" />
              แก้ไข / ย้อนกลับสถานะใบงาน
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              เปลี่ยนสถานะของใบงาน <span className="font-mono font-bold text-slate-700">{workOrder.id}</span> (ปัจจุบัน: {STATUS_LABEL_MAP[workOrder.status]})
            </p>

            <form onSubmit={handleChangeStatusSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  เลือกสถานะใหม่ <span className="text-rose-500">*</span>
                </label>
                <select
                  value={targetStatus}
                  onChange={(e) => setTargetStatus(e.target.value as TicketStatus)}
                  required
                  className="w-full text-sm p-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                >
                  {STATUS_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  หมายเหตุการแก้ไขสถานะ
                </label>
                <textarea
                  rows={2}
                  value={statusNote}
                  onChange={(e) => setStatusNote(e.target.value)}
                  placeholder="ระบุเหตุผลในการเปลี่ยนหรือย้อนกลับสถานะ (ถ้ามี)"
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsStatusModalOpen(false)}
                  disabled={isUpdating}
                  className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isUpdating}
                  className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs cursor-pointer"
                >
                  {isUpdating ? 'กำลังบันทึก...' : 'บันทึกสถานะ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Image Lightbox View */}
      {selectedImage && (
        <div
          onClick={() => setSelectedImage(null)}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 backdrop-blur-xs cursor-zoom-out"
        >
          <img
            src={selectedImage}
            alt="Expanded view"
            className="max-w-4xl max-h-[90vh] object-contain rounded-2xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
