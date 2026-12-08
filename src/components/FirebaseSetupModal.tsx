/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  CheckCircle,
  AlertCircle,
  X,
  Info,
  RefreshCw,
  Database,
} from 'lucide-react';
import {
  getActiveFirebaseConfig,
  saveStoredFirebaseConfig,
  clearStoredFirebaseConfig,
  isFirebaseConfigured,
} from '../lib/firebase';
import { uploadSystemDataToDatabase } from '../lib/firestoreService';
import { checkDatabaseConnectivity } from '../lib/systemStatus';
import { FirebaseConfigState } from '../types';
import { useToast } from './Toast';

interface FirebaseSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved?: () => void;
}

export const FirebaseSetupModal: React.FC<FirebaseSetupModalProps> = ({
  isOpen,
  onClose,
  onSaved,
}) => {
  const { showToast } = useToast();
  const currentConfig = getActiveFirebaseConfig();

  const [apiKey, setApiKey] = useState(currentConfig?.apiKey || '');
  const [authDomain, setAuthDomain] = useState(currentConfig?.authDomain || '');
  const [projectId, setProjectId] = useState(currentConfig?.projectId || '');
  const [storageBucket, setStorageBucket] = useState(currentConfig?.storageBucket || '');
  const [messagingSenderId, setMessagingSenderId] = useState(currentConfig?.messagingSenderId || '');
  const [appId, setAppId] = useState(currentConfig?.appId || '');

  const [activeTab, setActiveTab] = useState<'status' | 'config'>('status');
  const [isTesting, setIsTesting] = useState(false);
  const [isUploadingSystem, setIsUploadingSystem] = useState(false);
  const [healthStatus, setHealthStatus] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  if (!isOpen) return null;

  const handleUploadSystem = async () => {
    setIsUploadingSystem(true);
    try {
      const res = await uploadSystemDataToDatabase();
      if (res.success) {
        showToast('success', 'อัพโหลดข้อมูลระบบสำเร็จ', 'บันทึกหมวดหมู่งานซ่อมและสถานะระบบลงฐานข้อมูลเรียบร้อย (ไม่มีข้อมูลจำลอง)');
        setHealthStatus(`อัพโหลดข้อมูลระบบลงฐานข้อมูลสำเร็จ (${new Date().toLocaleTimeString('th-TH')})`);
      } else {
        showToast('error', 'อัพโหลดไม่สำเร็จ', res.message);
      }
    } catch (e: unknown) {
      showToast('error', 'เกิดข้อผิดพลาด', e instanceof Error ? e.message : String(e));
    } finally {
      setIsUploadingSystem(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!apiKey.trim() || !projectId.trim()) {
      showToast('error', 'ข้อมูลไม่ครบถ้วน', 'กรุณาระบุอย่างน้อย API Key และ Project ID');
      return;
    }

    const newConfig: FirebaseConfigState = {
      apiKey: apiKey.trim(),
      authDomain: authDomain.trim(),
      projectId: projectId.trim(),
      storageBucket: storageBucket.trim(),
      messagingSenderId: messagingSenderId.trim(),
      appId: appId.trim(),
    };

    saveStoredFirebaseConfig(newConfig);
    showToast('success', 'บันทึกการตั้งค่าฐานข้อมูลสำเร็จ', 'ระบบจะรีโหลดเพื่อเริ่มต้นการเชื่อมต่อใหม่');
    if (onSaved) onSaved();
    setTimeout(() => {
      window.location.reload();
    }, 800);
  };

  const handleClear = () => {
    clearStoredFirebaseConfig();
    showToast('info', 'ล้างการตั้งค่าเรียบร้อย', 'ระบบจะรีโหลดเพื่อใช้ค่าตั้งต้นของระบบ');
    setTimeout(() => window.location.reload(), 600);
  };

  const runHealthCheck = async () => {
    setIsTesting(true);
    setHealthStatus('กำลังทดสอบการเชื่อมต่อฐานข้อมูล...');
    try {
      if (!isFirebaseConfigured()) {
        setHealthStatus('ยังไม่ได้กำหนดค่าการเชื่อมต่อฐานข้อมูล');
      } else {
        const status = await checkDatabaseConnectivity();
        if (status === 'online') {
          setHealthStatus('เชื่อมต่อฐานข้อมูลระบบสำเร็จ และพร้อมใช้งาน');
        } else if (status === 'quota_exceeded') {
          setHealthStatus('โควต้าการใช้งานฐานข้อมูลประจำวันเต็มแล้ว');
        } else {
          setHealthStatus('ไม่สามารถเชื่อมต่อฐานข้อมูลได้ (Offline)');
        }
      }
    } catch (err: unknown) {
      setHealthStatus(`พบปัญหาการเชื่อมต่อ: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs no-print overflow-y-auto">
      <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-100 my-8">
        <div className="flex items-center justify-between pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
              <Database className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">การเชื่อมต่อฐานข้อมูล & Health Check</h2>
              <p className="text-xs text-slate-500">
                ระบบจัดการแจ้งซ่อมหอพัก DormCare (ตรวจสอบสถานะและความพร้อมของฐานข้อมูล)
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1.5 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="flex border-b border-slate-100 mt-4 text-sm font-medium">
          <button
            onClick={() => setActiveTab('status')}
            className={`pb-3 px-4 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'status'
                ? 'border-indigo-600 text-indigo-600 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            สถานะ & สุขภาพระบบ
          </button>
          <button
            onClick={() => setActiveTab('config')}
            className={`pb-3 px-4 border-b-2 transition-colors cursor-pointer ${
              activeTab === 'config'
                ? 'border-indigo-600 text-indigo-600 font-semibold'
                : 'border-transparent text-slate-500 hover:text-slate-700'
            }`}
          >
            ตั้งค่าการเชื่อมต่อฐานข้อมูล
          </button>
        </div>

        {/* Tab Content */}
        <div className="py-4">
          {activeTab === 'status' && (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium text-slate-700">สถานะการเชื่อมต่อ:</span>
                  {isFirebaseConfigured() ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                      <CheckCircle className="w-4 h-4" /> เชื่อมต่อฐานข้อมูลสำเร็จ
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                      <AlertCircle className="w-4 h-4" /> ยังไม่ได้กำหนดค่าฐานข้อมูล
                    </span>
                  )}
                </div>
                <div className="mt-2 text-xs text-slate-500">
                  {isFirebaseConfigured()
                    ? `Database Project ID: ${getActiveFirebaseConfig()?.projectId || '-'}`
                    : 'กรุณากำหนดค่าการเชื่อมต่อฐานข้อมูลเพื่อให้ระบบทำงานได้สมบูรณ์'}
                </div>
              </div>

              {/* Free Tier Quota Notice */}
              <div className="p-4 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 space-y-2">
                <div className="font-semibold flex items-center gap-1.5 text-blue-800">
                  <Info className="w-4 h-4" /> นโยบายโควต้าการใช้งานฐานข้อมูล:
                </div>
                <ul className="list-disc pl-5 space-y-1">
                  <li><strong>การอ่านข้อมูล (Reads):</strong> ฟรี 50,000 ครั้ง/วัน</li>
                  <li><strong>การบันทึกข้อมูล (Writes):</strong> ฟรี 20,000 ครั้ง/วัน</li>
                  <li><strong>ขนาดเอกสาร:</strong> สูงสุด 1 MiB (ระบบนี้บีบอัดภาพไม่เกิน 150 KB รวมไม่เกิน 700 KB)</li>
                  <li><strong>การล้างข้อมูล:</strong> ลบอัตโนมัติเมื่อครบ 365 วัน</li>
                  <li><strong>คำเตือน:</strong> หากใช้งานเกินโควต้าประจำวัน ระบบจะแสดงหน้าแจ้งเตือนและจำกัดคำขอจนกว่าจะขึ้นวันใหม่</li>
                </ul>
              </div>

              {/* System Baseline Uploader Box */}
              <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-indigo-600 text-white flex items-center justify-center shrink-0">
                    <Database className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-xs font-bold text-slate-900">
                      อัพโหลดข้อมูลระบบลงฐานข้อมูล (Zero Mock Data)
                    </div>
                    <div className="text-[11px] text-slate-500">
                      ซิงค์สถานะระบบและหมวดหมู่งานซ่อมมาตรฐานลงฐานข้อมูล
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleUploadSystem}
                  disabled={isUploadingSystem}
                  className="px-3.5 py-1.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg shadow-xs transition-colors flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isUploadingSystem ? 'animate-spin' : ''}`} />
                  {isUploadingSystem ? 'กำลังอัพโหลด...' : 'อัพโหลดข้อมูลระบบเดี๋ยวนี้'}
                </button>
              </div>

              {healthStatus && (
                <div className="p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-900 font-medium">
                  {healthStatus}
                </div>
              )}

              <div className="flex justify-between items-center pt-2 flex-wrap gap-2">
                <button
                  type="button"
                  onClick={runHealthCheck}
                  disabled={isTesting}
                  className="px-4 py-2 text-xs font-medium text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isTesting ? 'animate-spin' : ''}`} />
                  ตรวจสอบสถานะระบบ (Health Check)
                </button>

                {isFirebaseConfigured() && (
                  confirmClear ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleClear}
                        className="px-3 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer"
                      >
                        ยืนยันล้างค่า
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClear(false)}
                        className="px-3 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                      >
                        ยกเลิก
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmClear(true)}
                      className="px-4 py-2 text-xs font-medium text-rose-600 hover:bg-rose-50 rounded-xl transition-colors cursor-pointer"
                    >
                      รีเซ็ตค่าการเชื่อมต่อในเบราว์เซอร์
                    </button>
                  )
                )}
              </div>
            </div>
          )}

          {activeTab === 'config' && (
            <form onSubmit={handleSave} className="space-y-3">
              <p className="text-xs text-slate-500">
                ระบุค่าคอนฟิกการเชื่อมต่อฐานข้อมูลของระบบเพื่อบันทึกไว้ในเบราว์เซอร์นี้
              </p>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  apiKey <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder="API Key"
                  required
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    projectId <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={projectId}
                    onChange={(e) => setProjectId(e.target.value)}
                    placeholder="dormcare-app"
                    required
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">authDomain</label>
                  <input
                    type="text"
                    value={authDomain}
                    onChange={(e) => setAuthDomain(e.target.value)}
                    placeholder="dormcare.example.com"
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">storageBucket</label>
                  <input
                    type="text"
                    value={storageBucket}
                    onChange={(e) => setStorageBucket(e.target.value)}
                    placeholder="dormcare-storage"
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">appId</label>
                  <input
                    type="text"
                    value={appId}
                    onChange={(e) => setAppId(e.target.value)}
                    placeholder="App ID"
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
                  />
                </div>
              </div>

              <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-xs text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 text-amber-600 mt-0.5" />
                <span>
                  <strong>ความปลอดภัย:</strong> ค่าคอนฟิกนี้ใช้สำหรับเชื่อมต่อ Client SDK เท่านั้น
                  สิทธิ์การเข้าถึงข้อมูลถูกควบคุมโดยกฎความปลอดภัยของระบบฐานข้อมูล (ห้ามนำ Private Key มาใส่ที่นี่เด็ดขาด)
                </span>
              </div>

              <div className="pt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  ปิด
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs cursor-pointer"
                >
                  บันทึกและเชื่อมต่อ
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
