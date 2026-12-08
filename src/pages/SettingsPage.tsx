import React, { useState, useEffect } from 'react';
import {
  Settings,
  Clock,
  Download,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  Info,
  Server,
  Database,
  ExternalLink,
  FolderPlus,
  Tag,
  RefreshCw,
  CheckCheck,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { useToast } from '../components/Toast';
import { isFirebaseConfigured, getActiveFirebaseConfig } from '../lib/firebase';
import { fetchTransactions, subscribeRepairCategories } from '../lib/firestoreService';
import { RepairCategory } from '../types';
import { ManageRepairCategoriesModal } from '../components/ManageRepairCategoriesModal';
import { isAdmin } from '../lib/permissions';

export const SettingsPage: React.FC = () => {
  const { userProfile, activeProperty, activePropertyId, syncSystemData } = useAuth();
  const userIsAdmin = isAdmin(userProfile);
  const { showToast } = useToast();
  const [isExporting, setIsExporting] = useState(false);
  const [categories, setCategories] = useState<RepairCategory[]>([]);
  const [isManageCatOpen, setIsManageCatOpen] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeRepairCategories((cats) => {
      setCategories(cats);
    });
    return () => unsub();
  }, []);

  const configured = isFirebaseConfigured();
  const config = getActiveFirebaseConfig();

  const handleUploadSystemData = async () => {
    setIsSyncing(true);
    try {
      const result = await syncSystemData();
      if (result.success) {
        showToast(
          'success',
          'อัพโหลดข้อมูลระบบสำเร็จ',
          userIsAdmin
            ? `อัพโหลดข้อมูลพื้นฐานและหมวดหมู่งานซ่อม ${result.uploadedCategoriesCount} รายการลงฐานข้อมูลเรียบร้อย (ไม่มีข้อมูลจำลอง)`
            : `อัพโหลดหมวดหมู่งานซ่อม ${result.uploadedCategoriesCount} รายการลงฐานข้อมูลเรียบร้อย (ไม่มีข้อมูลจำลอง)`
        );
        setLastSyncResult(`ซิงค์ข้อมูลระบบล่าสุดเมื่อ: ${new Date().toLocaleTimeString('th-TH')}`);
      } else {
        showToast('error', 'อัพโหลดไม่สำเร็จ', result.message);
      }
    } catch (err: unknown) {
      showToast('error', 'เกิดข้อผิดพลาด', err instanceof Error ? err.message : String(err));
    } finally {
      setIsSyncing(false);
    }
  };

  const handleExportBackup = async () => {
    setIsExporting(true);
    try {
      const txs = await fetchTransactions(activePropertyId);
      const backupData = {
        exportedAt: new Date().toISOString(),
        system: 'DormCare Dormitory Maintenance & Inventory System',
        property: activeProperty,
        transactions: txs,
      };

      const blob = new Blob([JSON.stringify(backupData, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dormcare-backup-${activeProperty?.code || 'all'}-${new Date().toISOString().substring(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      showToast('success', 'ดาวน์โหลดไฟล์สำรองข้อมูลสำเร็จ', 'บันทึกเป็นไฟล์ JSON เรียบร้อย');
    } catch (err: unknown) {
      showToast('error', 'การสำรองข้อมูลล้มเหลว', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
          <Settings className="w-6 h-6 text-indigo-600" />
          การตั้งค่าระบบและนโยบายข้อมูล (System Settings & Policy)
        </h2>
        <p className="text-xs sm:text-sm text-slate-500 mt-1">
          ตรวจสอบความปลอดภัย นโยบายจัดเก็บข้อมูล และการสำรองข้อมูลภายใต้ข้อกำหนดฟรี 100%
        </p>
      </div>

      {/* System Data Database Uploader Card (ห้ามให้ข้อมูลตัวอย่าง) */}
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-indigo-200/80 shadow-xs space-y-4 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-32 h-32 bg-indigo-500/5 rounded-full blur-2xl pointer-events-none" />

        <div className="flex items-center justify-between pb-4 border-b border-slate-100 flex-wrap gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/30">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm sm:text-base font-bold text-slate-900">
                  อัพโหลดข้อมูลระบบลงฐานข้อมูล (System Database Uploader)
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  Zero Mock Data (ระบบสะอาด 100%)
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                {userIsAdmin
                  ? 'อัพโหลดข้อมูลตั้งต้นระบบ (สถานะระบบและหมวดหมู่งานซ่อมมาตรฐาน) ลงสู่ฐานข้อมูลระบบ'
                  : 'อัพโหลดข้อมูลตั้งต้นระบบ (หมวดหมู่งานซ่อมมาตรฐาน) ลงสู่ฐานข้อมูลระบบ'}
              </p>
            </div>
          </div>

          <button
            onClick={handleUploadSystemData}
            disabled={isSyncing}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-md shadow-indigo-600/30 transition-all cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
            {isSyncing ? 'กำลังอัพโหลดข้อมูลระบบ...' : 'อัพโหลดข้อมูลระบบลงฐานข้อมูล'}
          </button>
        </div>

        {/* Details grid */}
        <div className={`grid grid-cols-1 ${userIsAdmin ? 'sm:grid-cols-3' : 'sm:grid-cols-2'} gap-3 text-xs`}>
          {userIsAdmin && (
            <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
              <div className="text-slate-400 font-semibold text-[11px] mb-1">บัญชีผู้ดูแลระบบหลัก</div>
              <div className="font-bold text-slate-800 truncate">ตรวจสอบรหัสผ่านจากฐานข้อมูล</div>
              <div className="text-[10px] text-slate-400 mt-0.5">บัญชีระบบหลัก • คอลเลกชัน: users</div>
            </div>
          )}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
            <div className="text-slate-400 font-semibold text-[11px] mb-1">สถานะหอพักในระบบ</div>
            <div className="font-bold text-slate-800">จัดการข้อมูลหอพักจริง 100%</div>
            <div className="text-[10px] text-slate-400 mt-0.5">คอลเลกชัน: properties (ไม่มีข้อมูลจำลอง)</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
            <div className="text-slate-400 font-semibold text-[11px] mb-1">หมวดหมู่งานซ่อมมาตรฐาน</div>
            <div className="font-bold text-slate-800">8 หมวดหมู่ (ประปา, ไฟฟ้า, แอร์ ฯลฯ)</div>
            <div className="text-[10px] text-slate-400 mt-0.5">คอลเลกชัน: repairCategories</div>
          </div>
        </div>

        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-start gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 mt-0.5" />
          <div className="leading-relaxed">
            <strong>นโยบายข้อมูลจริง (Zero Mock Data):</strong>{' '}
            ระบบนี้ไม่มีการใส่ข้อมูลใบแจ้งซ่อมจำลอง, พัสดุคงคลังจำลอง หรือประวัติรายการจำลองใดๆ ทั้งสิ้น
            ตารางใบงานและสต็อกพัสดุเริ่มต้นเป็นระบบว่างเปล่า พร้อมสำหรับให้เจ้าหน้าที่และผู้พักอาศัยบันทึกข้อมูลงานจริงทันที
          </div>
        </div>

        {lastSyncResult && (
          <div className="text-xs text-indigo-700 font-medium flex items-center gap-1.5">
            <CheckCheck className="w-4 h-4 text-emerald-600" />
            {lastSyncResult}
          </div>
        )}
      </div>

      {/* Connection & Quota Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Database className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">การเชื่อมต่อฐานข้อมูลระบบ</h3>
              <p className="text-xs text-slate-500">แผนใช้งานฟรี (No Credit Card Required)</p>
            </div>
          </div>
          <span
            className={`px-3 py-1 rounded-full text-xs font-semibold ${
              configured
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-amber-100 text-amber-800'
            }`}
          >
            {configured ? 'เชื่อมต่อฐานข้อมูลจริง' : 'ยังไม่ได้กำหนดค่าฐานข้อมูล'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
            <div className="text-slate-400 font-semibold mb-1">Project ID</div>
            <div className="font-mono font-bold text-slate-800">
              {config?.projectId || 'ยังไม่ได้กำหนด'}
            </div>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200/70">
            <div className="text-slate-400 font-semibold mb-1">Auth Domain</div>
            <div className="font-mono font-bold text-slate-800">
              {config?.authDomain || 'dormcare.internal'}
            </div>
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 text-xs text-blue-900 space-y-2">
          <div className="font-bold flex items-center gap-1.5 text-blue-950">
            <Info className="w-4 h-4 text-blue-600" /> นโยบายโควต้าและการควบคุมงบประมาณ:
          </div>
          <p className="leading-relaxed">
            ระบบไม่มีการเรียกใช้บริการที่ต้องเปิด Billing หรือผูกบัตรเครดิตใดๆ ทั้งสิ้น
            โดยทำงานภายในขอบเขตโควต้าฟรีของฐานข้อมูล (50,000 Reads / วัน, 20,000 Writes / วัน)
            และจำกัดขนาดรูปภาพไม่เกิน 150 KB ต่อรูป เพื่อให้อยู่ภายใต้เพดานเอกสาร 1 MiB อย่างเคร่งครัด
          </p>
        </div>
      </div>

      {/* 365-Day Retention Policy Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100">
          <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              นโยบายการลบข้อมูลเก่าอัตโนมัติเมื่อครบ 365 วัน (Data Retention)
            </h3>
            <p className="text-xs text-slate-500">
              รักษาขนาดฐานข้อมูลให้อยู่ในโควต้าฟรีตลอดอายุการใช้งาน
            </p>
          </div>
        </div>

        <div className="space-y-3 text-xs text-slate-600 leading-relaxed">
          <p>
            ระบบกำหนดนโยบายลบข้อมูลใบแจ้งซ่อม (Work Orders) และบันทึกการเคลื่อนไหวพัสดุ (Transactions)
            ที่มีอายุครบ <strong>365 วัน</strong> นับจากวันที่สร้างเอกสาร (<code>createdAt</code>)
          </p>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2 text-slate-700">
            <div className="font-bold text-slate-900">หลักเกณฑ์การทำงานของ Script ลบข้อมูล:</div>
            <ul className="list-disc pl-5 space-y-1">
              <li>
                <strong>ลบเอกสารและรูปภาพพร้อมกัน:</strong> รูปภาพถูกบีบอัดและฝังในเอกสาร
                เมื่อเอกสารถูกลบ รูปภาพจะถูกทำลายอย่างสมบูรณ์ทันที
              </li>
              <li>
                <strong>ลบ Subcollections:</strong> ทำการลบคอลเลกชันย่อย <code>events</code> ก่อนลบเอกสารหลัก
              </li>
              <li>
                <strong>ปลอดภัย ไม่ลบข้อมูลหลัก:</strong> ข้อมูลบัญชีผู้ใช้, ข้อมูลหอพัก, ห้องพัก
                และยอดพัสดุคงเหลือปัจจุบันจะไม่ถูกลบเด็ดขาด
              </li>
              <li>
                <strong>รันอัตโนมัติฟรี:</strong> สั่งรันทุกเที่ยงคืนผ่าน <strong>GitHub Actions Workflow</strong>{' '}
                โดยไม่ต้องเสียค่าใช้จ่าย Cloud Functions หรือเซิร์ฟเวอร์ใดๆ
              </li>
            </ul>
          </div>
        </div>
      </div>

      {/* Repair Categories Management Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100 flex-wrap gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <FolderPlus className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">หมวดหมู่งานซ่อม (Repair Categories)</h3>
              <p className="text-xs text-slate-500">
                เพิ่ม ลบ แก้ไข และจัดเรียงลำดับหมวดหมู่งานซ่อมของระบบได้ตามต้องการ ({categories.length} หมวดหมู่)
              </p>
            </div>
          </div>
          <button
            onClick={() => setIsManageCatOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl transition-all shadow-xs cursor-pointer"
          >
            <FolderPlus className="w-3.5 h-3.5" />
            จัดการหมวดหมู่งานซ่อม
          </button>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          {categories.map((c, idx) => (
            <span
              key={c.id}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-50 text-slate-700 border border-slate-200 text-xs font-medium"
            >
              <span className="text-[10px] font-bold text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded-md">
                {idx + 1}
              </span>
              <Tag className="w-3 h-3 text-indigo-500" />
              {c.name}
            </span>
          ))}
        </div>
      </div>

      {/* Manual Backup Card */}
      <div className="bg-white rounded-3xl p-6 sm:p-7 border border-slate-200/80 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <Download className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">การสำรองข้อมูล (Manual Backup)</h3>
              <p className="text-xs text-slate-500">ส่งออกข้อมูลเป็นไฟล์ JSON ไว้ในเครื่องของคุณ</p>
            </div>
          </div>

          <button
            onClick={handleExportBackup}
            disabled={isExporting}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl transition-all shadow-xs"
          >
            <Download className="w-3.5 h-3.5" />
            {isExporting ? 'กำลังส่งออก...' : 'ส่งออกข้อมูล (Export JSON)'}
          </button>
        </div>

        <p className="text-xs text-slate-500 leading-relaxed">
          แนะนำให้ผู้ดูแลระบบดาวน์โหลดไฟล์สำรองข้อมูลเป็นประจำทุกเดือน เพื่อเก็บเป็นประวัติการทำงานถาวร
          ก่อนที่ระบบล้างข้อมูลอัตโนมัติจะลบข้อมูลเก่าที่มีอายุเกิน 365 วัน
        </p>
      </div>

      {/* Modal จัดการหมวดหมู่งานซ่อม */}
      <ManageRepairCategoriesModal
        isOpen={isManageCatOpen}
        onClose={() => setIsManageCatOpen(false)}
      />
    </div>
  );
};
