/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  Wrench,
  AlertCircle,
  Shield,
  UserCheck,
  User,
  LogIn,
  Lock,
  Search,
  Eye,
  EyeOff,
  Building2,
  Phone,
  HelpCircle,
  X,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { useToast } from '../components/Toast';
import {
  subscribeUsersList,
  fetchProperties,
  sortUsersByRoleAndProperty,
} from '../lib/firestoreService';
import { UserProfile, Property, UserRole } from '../types';

export const LoginPage: React.FC = () => {
  const { login } = useAuth();
  const { showToast } = useToast();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [properties, setProperties] = useState<Property[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);

  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);

  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);

  useEffect(() => {
    setLoadingUsers(true);
    const unsub = subscribeUsersList(
      (list) => {
        setUsers(list.filter((u) => u.isActive !== false));
        setLoadingUsers(false);
      },
      () => {
        setLoadingUsers(false);
      }
    );

    fetchProperties()
      .then((props) => setProperties(props))
      .catch(() => {});

    return () => unsub();
  }, []);

  const filteredUsers = useMemo(() => {
    const filtered = users.filter((u) => {
      if (roleFilter !== 'all' && u.role !== roleFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const match =
          u.displayName?.toLowerCase().includes(q) ||
          u.username?.toLowerCase().includes(q) ||
          u.phone?.includes(q);
        if (!match) return false;
      }
      return true;
    });

    return sortUsersByRoleAndProperty(filtered, properties);
  }, [users, properties, roleFilter, searchQuery]);

  const handleSelectUser = (user: UserProfile) => {
    setSelectedUser(user);
    setPassword('');
    setLocalError(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetUid = selectedUser?.uid || '';

    if (!targetUid) {
      setLocalError('กรุณาเลือกบัญชีผู้ใช้งานจากรายชื่อ');
      return;
    }
    if (!password.trim()) {
      setLocalError('กรุณากรอกรหัสผ่าน');
      return;
    }

    setLocalError(null);
    setIsLoggingIn(true);
    try {
      await login(targetUid, password);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'ไม่สามารถเข้าสู่ระบบได้';
      setLocalError(msg);
      showToast('error', 'เข้าสู่ระบบไม่สำเร็จ', msg);
    } finally {
      setIsLoggingIn(false);
    }
  };

  const getRoleBadge = (role: UserRole) => {
    switch (role) {
      case 'admin':
        return {
          label: 'ผู้ดูแลระบบ',
          bg: 'bg-rose-100 text-rose-800 border-rose-200',
          icon: <Shield className="w-3 h-3 text-rose-600" />,
        };
      case 'staff':
        return {
          label: 'ช่าง / เจ้าหน้าที่',
          bg: 'bg-amber-100 text-amber-800 border-amber-200',
          icon: <UserCheck className="w-3 h-3 text-amber-600" />,
        };
      case 'resident':
        return {
          label: 'ผู้ใช้งาน',
          bg: 'bg-emerald-100 text-emerald-800 border-emerald-200',
          icon: <User className="w-3 h-3 text-emerald-600" />,
        };
    }
  };

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
      {/* Background Glows */}
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-indigo-600/15 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 right-1/4 w-[500px] h-[500px] bg-violet-600/15 rounded-full blur-3xl pointer-events-none" />

      <div className="sm:mx-auto sm:w-full sm:max-w-2xl relative z-10">
        {/* Brand Header */}
        <div className="text-center mb-6">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 text-white shadow-xl shadow-indigo-500/30 mb-3">
            <Wrench className="w-7 h-7" />
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            DormCare
          </h1>
          <p className="mt-1 text-sm text-slate-300">
            ระบบบริหารงานแจ้งซ่อมและคลังวัสดุหอพัก
          </p>
        </div>

        {/* Login Main Card */}
        <div className="bg-white/95 backdrop-blur-md shadow-2xl rounded-3xl border border-slate-100 overflow-hidden">
          <div className="px-6 py-4 bg-gradient-to-r from-slate-50 to-indigo-50/40 border-b border-slate-100">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
              <LogIn className="w-4 h-4 text-indigo-600" />
              เข้าสู่ระบบด้วยบัญชีผู้ใช้งานของระบบ
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              เลือกบัญชีผู้ใช้งานของคุณจากรายชื่อ แล้วกรอกรหัสผ่านเพื่อเข้าสู่ระบบ
            </p>
          </div>

          <div className="p-5 sm:p-7 space-y-5">
            {localError && (
              <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <span className="font-semibold leading-relaxed">{localError}</span>
              </div>
            )}

            <div className="space-y-3">
              {/* Role Filter Tabs + Search */}
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="flex items-center gap-1 flex-wrap">
                  {[
                    { id: 'all', label: 'ทั้งหมด' },
                    { id: 'admin', label: 'ผู้ดูแลระบบ' },
                    { id: 'staff', label: 'ช่าง/เจ้าหน้าที่' },
                    { id: 'resident', label: 'ผู้ใช้งาน' },
                  ].map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setRoleFilter(tab.id as 'all' | UserRole)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                        roleFilter === tab.id
                          ? 'bg-indigo-600 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="ค้นหาชื่อ-นามสกุล, เบอร์โทร..."
                    className="w-full pl-8 pr-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                  />
                </div>
              </div>

              {/* User Cards List */}
              <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                {loadingUsers ? (
                  <div className="py-8 text-center text-slate-400 text-xs">
                    <span className="w-5 h-5 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin inline-block mb-2" />
                    <div>กำลังโหลดรายชื่อผู้ใช้งาน...</div>
                  </div>
                ) : filteredUsers.length === 0 ? (
                  <div className="py-8 text-center text-slate-400 text-xs bg-slate-50 rounded-2xl border border-dashed border-slate-200">
                    ไม่พบบัญชีผู้ใช้งานที่ตรงกับเงื่อนไข
                  </div>
                ) : (
                  filteredUsers.map((u) => {
                    const isSelected = selectedUser?.uid === u.uid;
                    const badge = getRoleBadge(u.role);
                    const propLabels = properties
                      .filter((p) => u.propertyIds?.includes(p.id))
                      .map((p) => p.code || p.name);

                    return (
                      <button
                        key={u.uid}
                        type="button"
                        onClick={() => handleSelectUser(u)}
                        className={`w-full text-left p-3.5 rounded-2xl border-2 transition-all cursor-pointer flex items-center justify-between gap-3 ${
                          isSelected
                            ? 'border-indigo-600 bg-indigo-50/70 shadow-xs'
                            : 'border-slate-200/80 bg-white hover:border-indigo-300 hover:bg-slate-50/70'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-sm text-slate-900 truncate">
                              {u.displayName}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${badge.bg}`}
                            >
                              {badge.icon}
                              {badge.label}
                            </span>
                          </div>

                          <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-500 flex-wrap">
                            {u.username && (
                              <span className="font-mono text-indigo-700 font-semibold">
                                @{u.username}
                              </span>
                            )}
                            {u.phone && (
                              <span className="inline-flex items-center gap-1 font-mono">
                                <Phone className="w-3 h-3 text-slate-400" />
                                {u.phone}
                              </span>
                            )}
                            <span className="inline-flex items-center gap-1">
                              <Building2 className="w-3 h-3 text-slate-400" />
                              {u.role === 'admin' || u.role === 'staff'
                                ? 'เข้าถึงทุกหอพัก'
                                : propLabels.length > 0
                                  ? propLabels.join(', ')
                                  : 'ยังไม่ระบุหอพัก'}
                            </span>
                          </div>
                        </div>

                        <div
                          className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                            isSelected
                              ? 'border-indigo-600 bg-indigo-600 text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {isSelected && <CheckCircle2 className="w-3.5 h-3.5" />}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Password Form */}
            <form onSubmit={handleLogin} className="space-y-4 pt-3 border-t border-slate-100">
              {selectedUser && (
                <div className="px-3.5 py-2.5 rounded-xl bg-indigo-50 border border-indigo-100 text-xs text-indigo-900 flex items-center justify-between">
                  <span>
                    เข้าสู่ระบบในชื่อ: <strong>{selectedUser.displayName}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedUser(null)}
                    className="text-indigo-600 hover:text-indigo-800 font-semibold cursor-pointer"
                  >
                    เปลี่ยนบัญชี
                  </button>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-slate-700">
                    รหัสผ่าน (Password)
                  </label>
                  <button
                    type="button"
                    onClick={() => setIsForgotModalOpen(true)}
                    className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <HelpCircle className="w-3.5 h-3.5" />
                    ลืมรหัสผ่าน?
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="กรอกรหัสผ่านเพื่อเข้าสู่ระบบ"
                    disabled={!selectedUser}
                    className="w-full pl-9 pr-10 py-2.5 text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:bg-slate-100 disabled:text-slate-400"
                  />
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3 pointer-events-none" />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isLoggingIn || !selectedUser}
                className="w-full py-3 px-5 rounded-2xl text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 shadow-lg shadow-indigo-600/25 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isLoggingIn ? (
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                ) : (
                  <LogIn className="w-4 h-4" />
                )}
                <span>{isLoggingIn ? 'กำลังตรวจสอบรหัสผ่าน...' : 'เข้าสู่ระบบ'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Forgot Password Info Modal */}
      {isForgotModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-indigo-600" />
                แจ้งลืมรหัสผ่าน
              </h3>
              <button
                type="button"
                onClick={() => setIsForgotModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              ระบบใช้บัญชีผู้ใช้งานภายในองค์กร กรุณาติดต่อ <strong>ผู้ดูแลระบบ (Admin)</strong> เพื่อทำการตั้งรหัสผ่านใหม่ให้คุณผ่านเมนู{' '}
              <strong>จัดการผู้ใช้งาน</strong>
            </p>
            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setIsForgotModalOpen(false)}
                className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl cursor-pointer"
              >
                รับทราบ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
