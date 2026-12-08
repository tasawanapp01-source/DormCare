/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import { WifiOff, AlertOctagon, RefreshCw, Wrench, ShieldAlert, Clock } from 'lucide-react';
import { SystemConnectionStatus, checkDatabaseConnectivity } from '../lib/systemStatus';

interface SystemStatusAlertPageProps {
  status: Exclude<SystemConnectionStatus, 'online'>;
  message?: string;
}

export const SystemStatusAlertPage: React.FC<SystemStatusAlertPageProps> = ({
  status,
  message,
}) => {
  const [isRetrying, setIsRetrying] = useState(false);

  const handleRetry = async () => {
    setIsRetrying(true);
    try {
      await checkDatabaseConnectivity();
    } finally {
      setIsRetrying(false);
    }
  };

  const isQuota = status === 'quota_exceeded';

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center py-10 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      {/* Ambient Background */}
      <div className="absolute top-0 left-1/4 w-[480px] h-[480px] bg-rose-600/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-[480px] h-[480px] bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="sm:mx-auto sm:w-full sm:max-w-lg relative z-10">
        {/* Brand Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 text-white shadow-xl shadow-indigo-500/30 mb-3">
            <Wrench className="w-7 h-7" />
          </div>
          <h1 className="text-2xl font-extrabold text-white tracking-tight">DormCare</h1>
          <p className="mt-1 text-xs text-slate-400">ระบบบริหารงานแจ้งซ่อมและคลังวัสดุหอพัก</p>
        </div>

        {/* Alert Card */}
        <div className="bg-white/95 backdrop-blur-md shadow-2xl rounded-3xl border border-slate-100 overflow-hidden p-6 sm:p-8 text-center space-y-5">
          <div
            className={`mx-auto w-16 h-16 rounded-2xl flex items-center justify-center ${
              isQuota ? 'bg-rose-100 text-rose-600' : 'bg-amber-100 text-amber-600'
            }`}
          >
            {isQuota ? <AlertOctagon className="w-8 h-8" /> : <WifiOff className="w-8 h-8" />}
          </div>

          <div className="space-y-2">
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                isQuota
                  ? 'bg-rose-50 text-rose-700 border-rose-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <ShieldAlert className="w-3.5 h-3.5" />
              {isQuota ? 'โควต้าการใช้งานระบบเต็ม (Quota Exceeded)' : 'ระบบออฟไลน์ (Offline)'}
            </div>

            <h2 className="text-lg sm:text-xl font-extrabold text-slate-900">
              {isQuota
                ? 'โควต้าการใช้งานฐานข้อมูลประจำวันเต็มแล้ว'
                : 'ไม่สามารถเชื่อมต่อฐานข้อมูลระบบได้'}
            </h2>

            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              {isQuota
                ? 'ปริมาณการอ่านหรือเขียนข้อมูลในระบบครบตามโควต้าฟรีประจำวันแล้ว เพื่อป้องกันความเสียหายของข้อมูล ระบบจึงระงับการใช้งานชั่วคราว'
                : 'ขณะนี้อุปกรณ์ของคุณอยู่ในสถานะออฟไลน์ หรือไม่สามารถติดต่อเซิร์ฟเวอร์ฐานข้อมูลได้ กรุณาตรวจสอบการเชื่อมต่ออินเทอร์เน็ตแล้วลองใหม่อีกครั้ง'}
            </p>

            {message && (
              <div className="mt-2 p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500">
                รายละเอียด: {message}
              </div>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-left text-xs text-slate-600 space-y-2">
            <div className="font-bold text-slate-800 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
              {isQuota ? 'แนวทางดำเนินการ' : 'หมายเหตุด้านความปลอดภัย'}
            </div>
            {isQuota ? (
              <ul className="list-disc pl-5 space-y-1 text-[11px] leading-relaxed">
                <li>โควต้าการใช้งานฟรีประจำวันจะถูกรีเซ็ตโดยอัตโนมัติในวันถัดไป</li>
                <li>กรุณางดส่งคำขอซ้ำๆ ชั่วคราว หรือติดต่อผู้ดูแลระบบเพื่อตรวจสอบโควต้า</li>
              </ul>
            ) : (
              <ul className="list-disc pl-5 space-y-1 text-[11px] leading-relaxed">
                <li>ระบบอ่านรหัสผ่านและสิทธิ์การใช้งานจากฐานข้อมูลกลางเท่านั้น ไม่มีการข้ามการตรวจสอบแบบออฟไลน์</li>
                <li>ตรวจสอบ Wi-Fi หรืออินเทอร์เน็ตมือถือ จากนั้นกดปุ่มลองเชื่อมต่อใหม่ด้านล่าง</li>
              </ul>
            )}
          </div>

          <button
            type="button"
            onClick={handleRetry}
            disabled={isRetrying}
            className="w-full py-3 px-5 rounded-2xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-lg shadow-indigo-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${isRetrying ? 'animate-spin' : ''}`} />
            <span>{isRetrying ? 'กำลังตรวจสอบการเชื่อมต่อ...' : 'ลองเชื่อมต่อใหม่อีกครั้ง'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
