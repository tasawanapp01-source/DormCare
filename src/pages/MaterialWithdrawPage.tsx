/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import {
  PackageMinus,
  Search,
  Plus,
  Minus,
  Trash2,
  X,
  Boxes,
  History,
  CheckCircle2,
  Building2,
  MapPin,
  Tag,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { useToast } from '../components/Toast';
import {
  subscribeInventory,
  subscribeInventoryCategories,
  getStoredCategories,
  DEFAULT_INVENTORY_CATEGORIES,
  withdrawMultipleInventoryItemsAtomic,
  subscribeTransactions,
} from '../lib/firestoreService';
import { InventoryItem, InventoryTransaction } from '../types';

interface MaterialWithdrawPageProps {
  onNavigateTransactions?: () => void;
}

interface CartEntry {
  itemId: string;
  quantity: number;
}

const GENERAL_WITHDRAW_PRESETS = [
  'บำรุงรักษาพื้นที่ส่วนกลาง',
  'ทำความสะอาด / จัดสวน',
  'ปรับปรุง / ต่อเติมทั่วไป',
  'เบิกให้ผู้พักอาศัย',
  'ใช้งานสำนักงาน / กิจกรรมหอพัก',
];

export const MaterialWithdrawPage: React.FC<MaterialWithdrawPageProps> = ({
  onNavigateTransactions,
}) => {
  const { userProfile, properties, accessibleProperties, activePropertyId } = useAuth();
  const { showToast } = useToast();

  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [inventoryCategories, setInventoryCategories] = useState<string[]>(() =>
    getStoredCategories()
  );
  const [recentTransactions, setRecentTransactions] = useState<InventoryTransaction[]>([]);
  const [loading, setLoading] = useState(true);

  // Filter & Search
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Multi-item cart
  const [cart, setCart] = useState<CartEntry[]>([]);

  // Withdrawal details form
  const [targetPropertyId, setTargetPropertyId] = useState<string>(activePropertyId || 'central');
  const [selectedPreset, setSelectedPreset] = useState<string>('');
  const [reasonDetail, setReasonDetail] = useState<string>('');
  const [requesterName, setRequesterName] = useState<string>(userProfile?.displayName || '');
  const [usageArea, setUsageArea] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const allProperties = properties.length > 0 ? properties : accessibleProperties;

  useEffect(() => {
    setLoading(true);
    const unsubInv = subscribeInventory('all', (items) => {
      setInventoryItems(items);
      setLoading(false);
    });
    const unsubCats = subscribeInventoryCategories((cats) => {
      setInventoryCategories(cats);
    });
    const unsubTx = subscribeTransactions('all', (txs) => {
      setRecentTransactions(txs.filter((t) => t.type === 'withdraw_general').slice(0, 15));
    });

    return () => {
      unsubInv();
      unsubCats();
      unsubTx();
    };
  }, []);

  useEffect(() => {
    if (userProfile?.displayName && !requesterName) {
      setRequesterName(userProfile.displayName);
    }
  }, [userProfile?.displayName]);

  const activeInStockItems = inventoryItems.filter(
    (item) => item.isActive !== false && item.quantity > 0
  );

  const allCategories = Array.from(
    new Set([
      ...DEFAULT_INVENTORY_CATEGORIES,
      ...inventoryCategories,
      ...activeInStockItems.map((i) => i.category),
    ])
  ).filter(Boolean);

  const filteredItems = activeInStockItems
    .filter((item) => categoryFilter === 'all' || item.category === categoryFilter)
    .filter((item) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      return (
        item.itemCode.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.location || '').toLowerCase().includes(q)
      );
    });

  const getCartQuantity = (itemId: string) =>
    cart.find((c) => c.itemId === itemId)?.quantity || 0;

  const handleAddToCart = (item: InventoryItem) => {
    setCart((prev) => {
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

  const handleUpdateCartQuantity = (itemId: string, nextQty: number, maxStock: number) => {
    if (nextQty <= 0) {
      setCart((prev) => prev.filter((c) => c.itemId !== itemId));
      return;
    }
    const clamped = Math.min(nextQty, maxStock);
    setCart((prev) =>
      prev.map((c) => (c.itemId === itemId ? { ...c, quantity: clamped } : c))
    );
  };

  const handleRemoveFromCart = (itemId: string) => {
    setCart((prev) => prev.filter((c) => c.itemId !== itemId));
  };

  const handleSelectPreset = (preset: string) => {
    setSelectedPreset((prev) => (prev === preset ? '' : preset));
  };

  const cartDetails = cart
    .map((entry) => {
      const item = inventoryItems.find((i) => i.id === entry.itemId);
      if (!item) return null;
      return { ...entry, item };
    })
    .filter((x): x is { itemId: string; quantity: number; item: InventoryItem } => Boolean(x));

  const totalUnits = cartDetails.reduce((sum, entry) => sum + entry.quantity, 0);

  const handleSubmitWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) return;

    if (cartDetails.length === 0) {
      showToast('error', 'ยังไม่ได้เลือกรายการวัสดุ', 'กรุณาเลือกวัสดุอย่างน้อย 1 รายการที่ต้องการเบิก');
      return;
    }

    for (const entry of cartDetails) {
      if (entry.quantity <= 0 || entry.quantity > entry.item.quantity) {
        showToast(
          'error',
          'จำนวนเกินสต็อกคงเหลือ',
          `${entry.item.name} คงเหลือเพียง ${entry.item.quantity} ${entry.item.unit}`
        );
        return;
      }
    }

    const combinedReason = [selectedPreset, reasonDetail.trim()].filter(Boolean).join(' - ');
    if (!combinedReason) {
      showToast('error', 'กรุณาระบุเหตุผลการเบิก', 'เลือกวัตถุประสงค์หรือกรอกรายละเอียดการใช้งาน');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await withdrawMultipleInventoryItemsAtomic({
        propertyId: targetPropertyId || 'central',
        items: cartDetails.map((c) => ({ itemId: c.itemId, quantity: c.quantity })),
        ticketId: null,
        reason: combinedReason,
        type: 'withdraw_general',
        requesterUid: userProfile.uid,
        requesterName: requesterName.trim() || userProfile.displayName,
        requesterRoom: usageArea.trim() || 'ส่วนกลาง',
        user: userProfile,
      });

      showToast(
        'success',
        'เบิกวัสดุนอกงานซ่อมสำเร็จ',
        `ตัดสต็อกเรียบร้อย ${result.length} รายการ (รวม ${totalUnits} หน่วย)`
      );
      setCart([]);
      setSelectedPreset('');
      setReasonDetail('');
      setUsageArea('');
    } catch (err: unknown) {
      showToast(
        'error',
        'ไม่สามารถทำรายการเบิกได้',
        err instanceof Error ? err.message : 'เกิดข้อผิดพลาดในการตัดสต็อก'
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const getPropertyLabel = (pid: string) => {
    if (!pid || pid === 'central') return 'ส่วนกลาง (ทุกหอพัก)';
    const prop = allProperties.find((p) => p.id === pid);
    return prop ? `[${prop.code}] ${prop.name}` : pid;
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <PackageMinus className="w-6 h-6 text-indigo-600" />
            เบิกวัสดุ (นอกเหนือจากงานซ่อม)
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            เบิกวัสดุและอุปกรณ์จากคลังกลางที่ใช้ร่วมกันทุกหอพัก สำหรับงานทั่วไปที่ไม่ต้องเปิดใบแจ้งซ่อม (รองรับการเบิกหลายรายการพร้อมกัน)
          </p>
        </div>

        {onNavigateTransactions && (
          <button
            type="button"
            onClick={onNavigateTransactions}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl shadow-2xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <History className="w-4 h-4 text-slate-500" />
            ดูประวัติการเบิกทั้งหมด
          </button>
        )}
      </div>

      {/* Main 2-Column Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Shared Inventory Catalog */}
        <div className="lg:col-span-7 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Boxes className="w-4 h-4 text-indigo-600" />
                รายการพัสดุในคลังกลาง (พร้อมเบิก)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                ค้นหาและกดเพิ่มรายการที่ต้องการเบิก (เลือกได้มากกว่า 1 รายการ)
              </p>
            </div>
            <span className="text-xs font-semibold text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
              พบ {filteredItems.length} รายการ
            </span>
          </div>

          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-5">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="w-full text-xs p-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="all">ทุกหมวดพัสดุ ({activeInStockItems.length})</option>
                {allCategories.map((cat) => {
                  const count = activeInStockItems.filter((i) => i.category === cat).length;
                  return (
                    <option key={cat} value={cat}>
                      {cat} ({count})
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="sm:col-span-7 relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ค้นหารหัสพัสดุ, ชื่อวัสดุ, ตำแหน่งจัดเก็บ..."
                className="w-full text-xs pl-9 pr-8 py-2.5 rounded-xl border border-slate-300 bg-slate-50/70 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600 cursor-pointer"
                  title="ล้างคำค้นหา"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Items List */}
          {loading ? (
            <div className="space-y-2.5 py-4">
              {[1, 2, 3, 4].map((n) => (
                <div key={n} className="h-16 rounded-2xl bg-slate-100 animate-pulse" />
              ))}
            </div>
          ) : filteredItems.length === 0 ? (
            <div className="py-12 text-center text-slate-400">
              <Boxes className="w-10 h-10 mx-auto mb-2 opacity-40" />
              <p className="text-xs font-medium text-slate-500">
                ไม่พบรายการพัสดุที่มีสต็อกคงเหลือตามตัวกรองที่เลือก
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[520px] overflow-y-auto pr-1">
              {filteredItems.map((item) => {
                const qtyInCart = getCartQuantity(item.id);
                const isLow = item.quantity <= item.minQuantity;

                return (
                  <div
                    key={item.id}
                    className={`py-3 px-3 rounded-xl transition-colors flex items-center justify-between gap-3 ${
                      qtyInCart > 0 ? 'bg-indigo-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="w-10 h-10 rounded-xl object-cover border border-slate-200 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl bg-slate-100 border border-slate-200/80 flex items-center justify-center text-slate-400 shrink-0">
                          <Boxes className="w-4 h-4" />
                        </div>
                      )}

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-[11px] font-mono font-bold text-indigo-700">
                            {item.itemCode}
                          </span>
                          <span className="text-xs sm:text-sm font-semibold text-slate-900 truncate">
                            {item.name}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                          <span className="inline-flex items-center gap-1">
                            <Tag className="w-3 h-3 text-slate-400" />
                            {item.category}
                          </span>
                          {item.location && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-slate-400" />
                                {item.location}
                              </span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span
                            className={`font-semibold font-mono tabular-nums ${
                              isLow ? 'text-amber-600' : 'text-emerald-700'
                            }`}
                          >
                            คงเหลือ {item.quantity} {item.unit}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="shrink-0">
                      {qtyInCart > 0 ? (
                        <div className="inline-flex items-center gap-1 bg-white border border-indigo-200 rounded-xl p-1 shadow-2xs">
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateCartQuantity(item.id, qtyInCart - 1, item.quantity)
                            }
                            className="w-7 h-7 rounded-lg text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
                            title="ลดจำนวน"
                          >
                            <Minus className="w-3.5 h-3.5" />
                          </button>
                          <span className="w-8 text-center text-xs font-bold text-indigo-700 font-mono tabular-nums">
                            {qtyInCart}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleUpdateCartQuantity(item.id, qtyInCart + 1, item.quantity)
                            }
                            disabled={qtyInCart >= item.quantity}
                            className="w-7 h-7 rounded-lg text-indigo-700 hover:bg-indigo-50 disabled:opacity-40 flex items-center justify-center cursor-pointer"
                            title="เพิ่มจำนวน"
                          >
                            <Plus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleAddToCart(item)}
                          className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200/80 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          เพิ่มรายการ
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Right: Multi-Item Withdrawal Slip Form */}
        <form
          onSubmit={handleSubmitWithdraw}
          className="lg:col-span-5 bg-white rounded-3xl border border-slate-200/80 shadow-xs p-5 space-y-4"
        >
          <div className="flex items-center justify-between pb-3 border-b border-slate-100">
            <div>
              <h3 className="text-sm font-bold text-slate-900">ใบเบิกวัสดุนอกงานซ่อม</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                ตรวจสอบรายการและระบุพื้นที่ที่นำไปใช้งาน
              </p>
            </div>
            {cartDetails.length > 0 && (
              <button
                type="button"
                onClick={() => setCart([])}
                className="text-xs font-medium text-rose-600 hover:text-rose-700 cursor-pointer"
              >
                ล้างรายการ
              </button>
            )}
          </div>

          {/* Selected Cart Items */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-700">
                รายการที่เลือกเบิก ({cartDetails.length} รายการ)
              </span>
              {cartDetails.length > 0 && (
                <span className="text-[11px] font-mono tabular-nums text-indigo-700 font-semibold">
                  รวม {totalUnits} หน่วย
                </span>
              )}
            </div>

            {cartDetails.length === 0 ? (
              <div className="p-5 rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 text-center text-xs text-slate-400">
                ยังไม่มีรายการที่เลือก — กด "+ เพิ่มรายการ" จากรายการพัสดุด้านซ้าย
              </div>
            ) : (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {cartDetails.map(({ item, quantity }) => (
                  <div
                    key={item.id}
                    className="p-2.5 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-semibold text-slate-900 truncate">
                        <span className="font-mono text-indigo-700 mr-1.5">{item.itemCode}</span>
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
                          handleUpdateCartQuantity(
                            item.id,
                            parseInt(e.target.value, 10) || 1,
                            item.quantity
                          )
                        }
                        className="w-16 text-xs text-center font-mono tabular-nums font-bold p-1.5 rounded-lg border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                      />
                      <span className="text-[11px] text-slate-600 w-10 truncate">{item.unit}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveFromCart(item.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 cursor-pointer"
                        title="นำออกจากรายการ"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Target Dormitory / Area */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              หอพัก / พื้นที่ที่นำไปใช้ <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <Building2 className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-3 pointer-events-none" />
              <select
                value={targetPropertyId}
                onChange={(e) => setTargetPropertyId(e.target.value)}
                className="w-full text-xs pl-9 pr-3 py-2.5 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                <option value="central">ส่วนกลาง / ใช้รวมทุกหอพัก</option>
                {allProperties.map((p) => (
                  <option key={p.id} value={p.id}>
                    [{p.code}] {p.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Quick Purpose Presets & Reason */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              วัตถุประสงค์ / เหตุผลการเบิก <span className="text-rose-500">*</span>
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {GENERAL_WITHDRAW_PRESETS.map((preset) => {
                const isActive = selectedPreset === preset;
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium transition-colors cursor-pointer border ${
                      isActive
                        ? 'bg-indigo-600 text-white border-indigo-600'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                );
              })}
            </div>
            <input
              type="text"
              value={reasonDetail}
              onChange={(e) => setReasonDetail(e.target.value)}
              placeholder="ระบุรายละเอียดเพิ่มเติม เช่น เปลี่ยนหลอดไฟทางเดิน, เบิกถุงขยะประจำเดือน..."
              className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {/* Requester & Location */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                ผู้ขอเบิก / ผู้รับวัสดุ
              </label>
              <input
                type="text"
                value={requesterName}
                onChange={(e) => setRequesterName(e.target.value)}
                placeholder="ชื่อผู้เบิกวัสดุ"
                className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                จุดใช้งาน / ห้อง / อาคาร
              </label>
              <input
                type="text"
                value={usageArea}
                onChange={(e) => setUsageArea(e.target.value)}
                placeholder="เช่น โถงชั้น 1, ส่วนกลาง"
                className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting || cartDetails.length === 0}
            className="w-full py-3 px-4 text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 rounded-2xl shadow-sm transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <CheckCircle2 className="w-4 h-4" />
            {isSubmitting
              ? 'กำลังบันทึกและตัดสต็อก...'
              : `ยืนยันการเบิกวัสดุ (${cartDetails.length} รายการ)`}
          </button>
        </form>
      </div>

      {/* Recent Non-Repair Withdrawals Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              ประวัติการเบิกวัสดุนอกงานซ่อมล่าสุด
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              แสดงรายการตัดสต็อกที่ไม่มีเลขที่ใบแจ้งซ่อมล่าสุด 15 รายการ
            </p>
          </div>
        </div>

        {recentTransactions.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-400">
            ยังไม่มีประวัติการเบิกวัสดุนอกเหนือจากงานซ่อม
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200/80 font-semibold text-slate-600">
                <tr>
                  <th className="p-3.5">วัน-เวลา</th>
                  <th className="p-3.5">รหัสพัสดุ</th>
                  <th className="p-3.5">ชื่อวัสดุ</th>
                  <th className="p-3.5 text-right">จำนวนเบิก</th>
                  <th className="p-3.5 text-right">ก่อน &rarr; หลัง</th>
                  <th className="p-3.5">หอพัก / พื้นที่</th>
                  <th className="p-3.5">เหตุผล &amp; ผู้เบิก</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800">
                {recentTransactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50/70">
                    <td className="p-3.5 text-slate-500 whitespace-nowrap font-mono tabular-nums text-[11px]">
                      {new Date(tx.createdAt).toLocaleDateString('th-TH', {
                        year: 'numeric',
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="p-3.5 font-mono font-bold text-indigo-700 whitespace-nowrap">
                      {tx.itemCode}
                    </td>
                    <td className="p-3.5 font-semibold text-slate-900">{tx.itemName}</td>
                    <td className="p-3.5 text-right font-bold text-rose-600 font-mono tabular-nums">
                      -{tx.quantity}
                    </td>
                    <td className="p-3.5 text-right text-slate-500 font-mono tabular-nums text-[11px] whitespace-nowrap">
                      {tx.previousQuantity} &rarr;{' '}
                      <strong className="text-slate-900">{tx.newQuantity}</strong>
                    </td>
                    <td className="p-3.5 text-slate-600 whitespace-nowrap">
                      {getPropertyLabel(tx.propertyId)}
                      {tx.requesterRoom ? ` · ${tx.requesterRoom}` : ''}
                    </td>
                    <td className="p-3.5 max-w-xs">
                      <div className="text-slate-800 truncate">{tx.reason}</div>
                      <div className="text-[11px] text-slate-400">
                        ผู้เบิก: {tx.requesterName || tx.performedByName} (ผู้ทำรายการ: {tx.performedByName})
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
