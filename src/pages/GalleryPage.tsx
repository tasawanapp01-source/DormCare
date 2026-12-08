/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Images,
  Search,
  Upload,
  Camera,
  Trash2,
  Link2,
  Unlink,
  AlertTriangle,
  CheckCircle2,
  Eye,
  X,
  Edit2,
  Check,
  RefreshCw,
  Boxes,
  HardDrive,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { useToast } from '../components/Toast';
import {
  subscribeGalleryImages,
  subscribeInventory,
  uploadGalleryImage,
  updateGalleryImageName,
  linkGalleryImageToItem,
  unlinkGalleryImageFromItem,
  deleteGalleryImageAndUnlink,
  deleteUnlinkedGalleryImages,
  syncLegacyInventoryImagesToGallery,
  estimateBase64SizeKb,
} from '../lib/firestoreService';
import { compressImage } from '../lib/imageCompression';
import { GalleryImage, InventoryItem } from '../types';

interface GalleryDisplayEntry {
  id: string;
  imageUrl: string;
  fileName: string;
  sizeKb: number;
  createdAt: string;
  uploadedByName: string;
  linkedItems: InventoryItem[];
  isVirtualLegacy: boolean;
}

export const GalleryPage: React.FC = () => {
  const { userProfile } = useAuth();
  const { showToast } = useToast();

  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [linkFilter, setLinkFilter] = useState<'all' | 'linked' | 'unlinked'>('all');

  // Upload state
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  // Rename state
  const [editingNameId, setEditingNameId] = useState<string | null>(null);
  const [editingFileName, setEditingFileName] = useState('');
  const [isSavingName, setIsSavingName] = useState(false);

  // Lightbox preview state
  const [previewEntry, setPreviewEntry] = useState<GalleryDisplayEntry | null>(null);

  // Link Material Modal state
  const [linkingEntry, setLinkingEntry] = useState<GalleryDisplayEntry | null>(null);
  const [linkSearchQuery, setLinkSearchQuery] = useState('');
  const [isUpdatingLink, setIsUpdatingLink] = useState<string | null>(null);

  // Delete Confirmation Modal (with full data binding summary)
  const [entryToDelete, setEntryToDelete] = useState<GalleryDisplayEntry | null>(null);
  const [isDeletingSingle, setIsDeletingSingle] = useState(false);

  // Bulk delete unlinked modal
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
  const [isDeletingBulk, setIsDeletingBulk] = useState(false);

  // Legacy sync state
  const [isSyncingLegacy, setIsSyncingLegacy] = useState(false);

  useEffect(() => {
    let loadedGallery = false;
    let loadedInv = false;

    const checkLoaded = () => {
      if (loadedGallery && loadedInv) setLoading(false);
    };

    const unsubGallery = subscribeGalleryImages((imgs) => {
      setGalleryImages(imgs);
      loadedGallery = true;
      checkLoaded();
    });

    const unsubInv = subscribeInventory('all', (items) => {
      setInventoryItems(items);
      loadedInv = true;
      checkLoaded();
    });

    return () => {
      unsubGallery();
      unsubInv();
    };
  }, []);

  // Build unified entries combining Firestore galleryImages and any legacy item images not yet synced
  const entries = useMemo<GalleryDisplayEntry[]>(() => {
    const galleryIds = new Set(galleryImages.map((g) => g.id));
    const galleryUrlMap = new Map<string, string>();
    galleryImages.forEach((g) => {
      if (!galleryUrlMap.has(g.imageUrl)) {
        galleryUrlMap.set(g.imageUrl, g.id);
      }
    });

    const linkedByGalleryId = new Map<string, InventoryItem[]>();
    galleryImages.forEach((g) => linkedByGalleryId.set(g.id, []));

    const legacyGroups = new Map<string, InventoryItem[]>();

    for (const item of inventoryItems) {
      if (!item.imageUrl) continue;

      if (item.imageId && galleryIds.has(item.imageId)) {
        linkedByGalleryId.get(item.imageId)!.push(item);
      } else if (galleryUrlMap.has(item.imageUrl)) {
        const matchedId = galleryUrlMap.get(item.imageUrl)!;
        linkedByGalleryId.get(matchedId)!.push(item);
      } else {
        const existing = legacyGroups.get(item.imageUrl) || [];
        existing.push(item);
        legacyGroups.set(item.imageUrl, existing);
      }
    }

    const storedEntries: GalleryDisplayEntry[] = galleryImages.map((img) => ({
      id: img.id,
      imageUrl: img.imageUrl,
      fileName: img.fileName,
      sizeKb: img.sizeKb || estimateBase64SizeKb(img.imageUrl),
      createdAt: img.createdAt,
      uploadedByName: img.uploadedByName,
      linkedItems: linkedByGalleryId.get(img.id) || [],
      isVirtualLegacy: false,
    }));

    const virtualLegacyEntries: GalleryDisplayEntry[] = [];
    legacyGroups.forEach((groupItems, url) => {
      const first = groupItems[0];
      virtualLegacyEntries.push({
        id: `legacy-${first.id}`,
        imageUrl: url,
        fileName: `${first.itemCode} - ${first.name}`,
        sizeKb: estimateBase64SizeKb(url),
        createdAt: first.updatedAt || first.createdAt,
        uploadedByName: 'คลังวัสดุ (รอซิงค์)',
        linkedItems: groupItems,
        isVirtualLegacy: true,
      });
    });

    return [...storedEntries, ...virtualLegacyEntries];
  }, [galleryImages, inventoryItems]);

  const legacyUnsyncedCount = useMemo(
    () => entries.filter((e) => e.isVirtualLegacy).length,
    [entries]
  );

  const linkedEntries = useMemo(
    () => entries.filter((e) => e.linkedItems.length > 0),
    [entries]
  );

  const unlinkedEntries = useMemo(
    () => entries.filter((e) => e.linkedItems.length === 0 && !e.isVirtualLegacy),
    [entries]
  );

  const totalSizeKb = useMemo(
    () => entries.reduce((sum, e) => sum + (e.sizeKb || 0), 0),
    [entries]
  );

  const unlinkedSizeKb = useMemo(
    () => unlinkedEntries.reduce((sum, e) => sum + (e.sizeKb || 0), 0),
    [unlinkedEntries]
  );

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((entry) => {
      if (linkFilter === 'linked' && entry.linkedItems.length === 0) return false;
      if (linkFilter === 'unlinked' && entry.linkedItems.length > 0) return false;

      if (!q) return true;
      if (entry.fileName.toLowerCase().includes(q)) return true;
      return entry.linkedItems.some(
        (item) =>
          item.itemCode.toLowerCase().includes(q) ||
          item.name.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q)
      );
    });
  }, [entries, linkFilter, searchQuery]);

  // Keep previewEntry & linkingEntry synced with live updates
  const activeLinkingEntry = useMemo(
    () => (linkingEntry ? entries.find((e) => e.id === linkingEntry.id) || null : null),
    [entries, linkingEntry]
  );

  const activePreviewEntry = useMemo(
    () => (previewEntry ? entries.find((e) => e.id === previewEntry.id) || null : null),
    [entries, previewEntry]
  );

  const handleUploadFiles = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !userProfile) return;

    setIsUploading(true);
    let successCount = 0;
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        const compressed = await compressImage(file);
        await uploadGalleryImage({
          imageUrl: compressed.dataUrl,
          fileName: file.name || `image-${Date.now()}.jpg`,
          sizeKb: compressed.sizeKb,
          user: userProfile,
        });
        successCount++;
      }
      if (successCount > 0) {
        showToast(
          'success',
          'อัปโหลดรูปภาพเข้าไฟล์สโตร์สำเร็จ',
          `เพิ่มรูปภาพ ${successCount} ไฟล์เรียบร้อยแล้ว (สามารถผูกกับรายการวัสดุได้ทันที)`
        );
      }
    } catch (err: unknown) {
      showToast('error', 'อัปโหลดรูปภาพไม่สำเร็จ', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsUploading(false);
      e.target.value = '';
    }
  };

  const handleSyncLegacy = async () => {
    if (!userProfile) return;
    setIsSyncingLegacy(true);
    try {
      const count = await syncLegacyInventoryImagesToGallery(inventoryItems, galleryImages, userProfile);
      showToast(
        'success',
        'ซิงค์ภาพเข้าไฟล์สโตร์สำเร็จ',
        count > 0
          ? `นำเข้ารูปภาพจากคลังวัสดุเข้าสู่ไฟล์สโตร์ ${count} ภาพเรียบร้อย`
          : 'รูปภาพทั้งหมดเชื่อมโยงกับไฟล์สโตร์เรียบร้อยแล้ว'
      );
    } catch (err: unknown) {
      showToast('error', 'ซิงค์ภาพไม่สำเร็จ', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsSyncingLegacy(false);
    }
  };

  const handleStartRename = (entry: GalleryDisplayEntry) => {
    if (entry.isVirtualLegacy) return;
    setEditingNameId(entry.id);
    setEditingFileName(entry.fileName);
  };

  const handleSaveRename = async (imageId: string) => {
    const clean = editingFileName.trim();
    if (!clean) {
      showToast('error', 'กรุณาระบุชื่อไฟล์รูปภาพ');
      return;
    }
    setIsSavingName(true);
    try {
      await updateGalleryImageName(imageId, clean);
      showToast('success', 'เปลี่ยนชื่อไฟล์สำเร็จ');
      setEditingNameId(null);
      setEditingFileName('');
    } catch (err: unknown) {
      showToast('error', 'แก้ไขชื่อไม่สำเร็จ', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsSavingName(false);
    }
  };

  const handleUnlinkItem = async (item: InventoryItem) => {
    setIsUpdatingLink(item.id);
    try {
      await unlinkGalleryImageFromItem(item.id);
      showToast(
        'info',
        'ถอดการผูกข้อมูลสำเร็จ',
        `ถอดรูปภาพออกจาก [${item.itemCode}] ${item.name} แล้ว`
      );
    } catch (err: unknown) {
      showToast('error', 'ถอดการผูกไม่สำเร็จ', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsUpdatingLink(null);
    }
  };

  const handleToggleLinkItem = async (entry: GalleryDisplayEntry, item: InventoryItem) => {
    const isLinkedToThis = entry.linkedItems.some((li) => li.id === item.id);
    setIsUpdatingLink(item.id);
    try {
      if (isLinkedToThis) {
        await unlinkGalleryImageFromItem(item.id);
        showToast('info', 'ถอดการผูกข้อมูลแล้ว', `ยกเลิกการผูกกับ [${item.itemCode}] ${item.name}`);
      } else {
        let targetImageId = entry.isVirtualLegacy ? undefined : entry.id;
        // If virtual legacy, materialize into galleryImages first so both items share a real galleryImages doc
        if (entry.isVirtualLegacy && userProfile) {
          const created = await uploadGalleryImage({
            imageUrl: entry.imageUrl,
            fileName: entry.fileName,
            sizeKb: entry.sizeKb,
            user: userProfile,
          });
          targetImageId = created.id;
          for (const prevItem of entry.linkedItems) {
            await linkGalleryImageToItem(prevItem.id, {
              imageId: targetImageId,
              imageUrl: entry.imageUrl,
            });
          }
        }
        await linkGalleryImageToItem(item.id, {
          imageId: targetImageId,
          imageUrl: entry.imageUrl,
        });
        showToast('success', 'ผูกข้อมูลวัสดุสำเร็จ', `เชื่อมรูปภาพกับ [${item.itemCode}] ${item.name} แล้ว`);
      }
    } catch (err: unknown) {
      showToast('error', 'จัดการการผูกข้อมูลไม่สำเร็จ', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsUpdatingLink(null);
    }
  };

  const handleConfirmDeleteSingle = async () => {
    if (!entryToDelete) return;
    setIsDeletingSingle(true);
    try {
      await deleteGalleryImageAndUnlink({
        imageId: entryToDelete.id,
        linkedItemIds: entryToDelete.linkedItems.map((i) => i.id),
        isVirtualLegacy: entryToDelete.isVirtualLegacy,
      });
      showToast(
        'success',
        'ลบรูปภาพสำเร็จ',
        entryToDelete.linkedItems.length > 0
          ? `ลบรูปภาพ "${entryToDelete.fileName}" และถอดการผูกจากวัสดุ ${entryToDelete.linkedItems.length} รายการแล้ว`
          : `ลบรูปภาพ "${entryToDelete.fileName}" ออกจากไฟล์สโตร์ถาวรแล้ว`
      );
      setEntryToDelete(null);
    } catch (err: unknown) {
      showToast('error', 'ลบรูปภาพไม่สำเร็จ', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsDeletingSingle(false);
    }
  };

  const handleConfirmBulkDeleteUnlinked = async () => {
    if (unlinkedEntries.length === 0) return;
    setIsDeletingBulk(true);
    try {
      const ids = unlinkedEntries.map((e) => e.id);
      await deleteUnlinkedGalleryImages(ids);
      showToast(
        'success',
        'ล้างรูปภาพที่ไม่ผูกข้อมูลสำเร็จ',
        `ลบรูปภาพอิสระจำนวน ${ids.length} ภาพ (ประหยัดพื้นที่ ${unlinkedSizeKb} KB) เรียบร้อยแล้ว`
      );
      setIsBulkDeleteModalOpen(false);
    } catch (err: unknown) {
      showToast('error', 'ล้างรูปภาพไม่สำเร็จ', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsDeletingBulk(false);
    }
  };

  const filteredModalItems = useMemo(() => {
    const q = linkSearchQuery.trim().toLowerCase();
    return inventoryItems.filter((item) => {
      if (!q) return true;
      return (
        item.itemCode.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [inventoryItems, linkSearchQuery]);

  return (
    <div className="space-y-6">
      {/* Hidden Upload Inputs */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        multiple
        onChange={handleUploadFiles}
        className="hidden"
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleUploadFiles}
        className="hidden"
      />

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Images className="w-6 h-6 text-indigo-600" />
            แกลลอรี่ภาพในไฟล์สโตร์ (Firestore File Store)
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            ตรวจสอบการลิงค์รูปภาพกับข้อมูลวัสดุ และจัดการลบรูปภาพที่ไม่มีการผูกกับข้อมูลใดๆ เพื่อประหยัดพื้นที่ฐานข้อมูล
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {legacyUnsyncedCount > 0 && (
            <button
              type="button"
              onClick={handleSyncLegacy}
              disabled={isSyncingLegacy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-2xl transition-all cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-4 h-4 ${isSyncingLegacy ? 'animate-spin' : ''}`} />
              ซิงค์ภาพคลังเข้าไฟล์สโตร์ ({legacyUnsyncedCount})
            </button>
          )}

          {unlinkedEntries.length > 0 && (
            <button
              type="button"
              onClick={() => setIsBulkDeleteModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-2xl transition-all cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
              ลบรูปภาพที่ไม่ผูกข้อมูล ({unlinkedEntries.length})
            </button>
          )}

          <button
            type="button"
            onClick={() => cameraInputRef.current?.click()}
            disabled={isUploading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl shadow-2xs transition-all cursor-pointer disabled:opacity-60"
          >
            <Camera className="w-4 h-4 text-indigo-600" />
            ถ่ายรูปเพิ่ม
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploading}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-2xl shadow-md shadow-indigo-600/30 transition-all cursor-pointer disabled:opacity-60"
          >
            <Upload className="w-4 h-4" />
            {isUploading ? 'กำลังอัปโหลด...' : 'อัปโหลดรูปภาพใหม่'}
          </button>
        </div>
      </div>

      {/* KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs flex items-center gap-4">
          <div className="w-11 h-11 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <HardDrive className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">รูปภาพทั้งหมดในไฟล์สโตร์</div>
            <div className="text-xl font-bold text-slate-900 mt-0.5">
              {entries.length} <span className="text-xs font-medium text-slate-400">ภาพ ({totalSizeKb.toLocaleString()} KB)</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-3xl p-5 border border-slate-200/80 shadow-xs flex items-center gap-4">
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <Link2 className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">ผูกกับข้อมูลวัสดุแล้ว</div>
            <div className="text-xl font-bold text-emerald-700 mt-0.5">
              {linkedEntries.length} <span className="text-xs font-medium text-slate-400">ภาพ</span>
            </div>
          </div>
        </div>

        <div
          onClick={() => setLinkFilter(unlinkedEntries.length > 0 ? 'unlinked' : 'all')}
          className={`bg-white rounded-3xl p-5 border shadow-xs flex items-center gap-4 transition-all ${
            unlinkedEntries.length > 0
              ? 'border-amber-300 bg-amber-50/30 cursor-pointer hover:border-amber-400'
              : 'border-slate-200/80'
          }`}
        >
          <div
            className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${
              unlinkedEntries.length > 0
                ? 'bg-amber-100 text-amber-700'
                : 'bg-slate-100 text-slate-500'
            }`}
          >
            <Unlink className="w-5 h-5" />
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">ไม่มีการผูกกับข้อมูล (ลบได้)</div>
            <div className={`text-xl font-bold mt-0.5 ${unlinkedEntries.length > 0 ? 'text-amber-700' : 'text-slate-700'}`}>
              {unlinkedEntries.length}{' '}
              <span className="text-xs font-medium text-slate-400">
                ภาพ {unlinkedSizeKb > 0 ? `(${unlinkedSizeKb} KB)` : ''}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Orphaned Images Alert Banner */}
      {unlinkedEntries.length > 0 && (
        <div className="p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold">
                พบรูปภาพที่ไม่มีการผูกกับข้อมูลวัสดุจำนวน {unlinkedEntries.length} ภาพ (รวม {unlinkedSizeKb} KB)
              </div>
              <p className="text-amber-800/90 mt-0.5">
                รูปภาพเหล่านี้ไม่ได้เชื่อมโยงกับรายการวัสดุใดๆ ในคลัง (อาจเกิดจากการลบรายการวัสดุหรือถอดรูปภาพออก) สามารถตรวจสอบและลบทิ้งเพื่อคืนพื้นที่ได้
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setLinkFilter('unlinked')}
              className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-amber-800 font-semibold hover:bg-amber-100/50 transition-colors cursor-pointer"
            >
              ดูเฉพาะภาพที่ยังไม่ผูก
            </button>
            <button
              type="button"
              onClick={() => setIsBulkDeleteModalOpen(true)}
              className="px-3 py-1.5 rounded-xl bg-rose-600 text-white font-bold hover:bg-rose-700 transition-colors cursor-pointer shadow-2xs"
            >
              ลบทิ้งทั้งหมด
            </button>
          </div>
        </div>
      )}

      {/* Search & Filter Bar */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-col md:flex-row items-stretch md:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาตามชื่อไฟล์ภาพ, รหัสวัสดุ, ชื่อวัสดุ หรือหมวดหมู่..."
              className="w-full pl-10 pr-4 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50/50"
            />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap text-xs font-medium">
            <button
              type="button"
              onClick={() => setLinkFilter('all')}
              className={`px-3.5 py-2 rounded-xl border transition-all cursor-pointer ${
                linkFilter === 'all'
                  ? 'bg-indigo-600 text-white border-indigo-600 font-bold shadow-2xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              ทั้งหมด ({entries.length})
            </button>
            <button
              type="button"
              onClick={() => setLinkFilter('linked')}
              className={`px-3.5 py-2 rounded-xl border transition-all cursor-pointer ${
                linkFilter === 'linked'
                  ? 'bg-emerald-600 text-white border-emerald-600 font-bold shadow-2xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              ผูกกับวัสดุแล้ว ({linkedEntries.length})
            </button>
            <button
              type="button"
              onClick={() => setLinkFilter('unlinked')}
              className={`px-3.5 py-2 rounded-xl border transition-all cursor-pointer ${
                linkFilter === 'unlinked'
                  ? 'bg-amber-600 text-white border-amber-600 font-bold shadow-2xs'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              ไม่มีการผูกข้อมูล ({unlinkedEntries.length})
            </button>
          </div>
        </div>
      </div>

      {/* Gallery Grid */}
      {loading ? (
        <div className="bg-white rounded-3xl p-12 border border-slate-200/80 text-center">
          <div className="w-10 h-10 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <div className="text-xs text-slate-500 font-medium">กำลังโหลดข้อมูลรูปภาพจากไฟล์สโตร์...</div>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 border border-slate-200/80 text-center space-y-3">
          <div className="w-14 h-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto">
            <Images className="w-7 h-7" />
          </div>
          <div className="text-sm font-bold text-slate-700">
            {entries.length === 0
              ? 'ยังไม่มีรูปภาพในไฟล์สโตร์'
              : 'ไม่พบรูปภาพที่ตรงกับเงื่อนไขการค้นหา'}
          </div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {entries.length === 0
              ? 'คุณสามารถอัปโหลดรูปภาพที่นี่ หรือแนบรูปภาพเมื่อเพิ่มรายการวัสดุในคลัง เพื่อจัดเก็บและเชื่อมโยงในไฟล์สโตร์'
              : 'ลองปรับเปลี่ยนคำค้นหาหรือตัวกรองสถานะการผูกข้อมูล'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
          {filteredEntries.map((entry) => {
            const isLinked = entry.linkedItems.length > 0;
            const isEditingName = editingNameId === entry.id;

            return (
              <div
                key={entry.id}
                className={`bg-white rounded-3xl border overflow-hidden shadow-xs flex flex-col transition-all ${
                  isLinked
                    ? 'border-slate-200/90 hover:border-indigo-300'
                    : 'border-amber-300 bg-amber-50/10 hover:border-amber-400'
                }`}
              >
                {/* Image Thumbnail */}
                <div className="relative aspect-video bg-slate-100 overflow-hidden group">
                  <img
                    src={entry.imageUrl}
                    alt={entry.fileName}
                    onClick={() => setPreviewEntry(entry)}
                    className="w-full h-full object-cover cursor-pointer group-hover:scale-[1.02] transition-transform duration-200"
                  />

                  {/* Top Left Status Badge */}
                  <div className="absolute top-2.5 left-2.5 flex items-center gap-1.5 flex-wrap">
                    {isLinked ? (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold bg-emerald-600/90 text-white backdrop-blur-xs shadow-xs">
                        <Link2 className="w-3 h-3" />
                        ผูกข้อมูล {entry.linkedItems.length} รายการ
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl text-[11px] font-bold bg-amber-500/95 text-white backdrop-blur-xs shadow-xs">
                        <Unlink className="w-3 h-3" />
                        ไม่มีการผูกข้อมูล
                      </span>
                    )}
                    {entry.isVirtualLegacy && (
                      <span className="inline-flex items-center px-2 py-1 rounded-xl text-[10px] font-bold bg-slate-900/75 text-white backdrop-blur-xs">
                        รอซิงค์เข้าไฟล์สโตร์
                      </span>
                    )}
                  </div>

                  {/* Top Right Size Badge & Preview Trigger */}
                  <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                    <span className="px-2 py-0.5 rounded-lg text-[10px] font-mono font-bold bg-slate-900/70 text-white backdrop-blur-xs">
                      {entry.sizeKb} KB
                    </span>
                    <button
                      type="button"
                      onClick={() => setPreviewEntry(entry)}
                      className="p-1.5 rounded-lg bg-white/90 text-slate-700 hover:bg-white hover:text-indigo-600 shadow-xs transition-colors cursor-pointer"
                      title="ดูภาพขนาดใหญ่"
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Card Content */}
                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div className="space-y-3">
                    {/* File Name & Metadata */}
                    <div>
                      {isEditingName ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={editingFileName}
                            onChange={(e) => setEditingFileName(e.target.value)}
                            autoFocus
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSaveRename(entry.id);
                              if (e.key === 'Escape') setEditingNameId(null);
                            }}
                            className="flex-1 text-xs p-1.5 rounded-lg border border-indigo-300 bg-indigo-50/30 focus:outline-none focus:ring-2 focus:ring-indigo-500 font-semibold"
                          />
                          <button
                            type="button"
                            onClick={() => handleSaveRename(entry.id)}
                            disabled={isSavingName}
                            className="p-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer"
                            title="บันทึกชื่อ"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingNameId(null)}
                            className="p-1.5 rounded-lg bg-slate-200 text-slate-700 hover:bg-slate-300 cursor-pointer"
                            title="ยกเลิก"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-start justify-between gap-2">
                          <h3 className="text-sm font-bold text-slate-900 truncate" title={entry.fileName}>
                            {entry.fileName}
                          </h3>
                          {!entry.isVirtualLegacy && (
                            <button
                              type="button"
                              onClick={() => handleStartRename(entry)}
                              className="p-1 text-slate-400 hover:text-indigo-600 rounded-lg hover:bg-slate-100 shrink-0 cursor-pointer"
                              title="แก้ไขชื่อไฟล์ภาพ"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      )}
                      <div className="text-[11px] text-slate-400 mt-0.5 flex items-center justify-between gap-2">
                        <span className="truncate">อัปโหลดโดย: {entry.uploadedByName}</span>
                        {entry.createdAt && (
                          <span className="shrink-0">
                            {new Date(entry.createdAt).toLocaleDateString('th-TH', {
                              day: '2-digit',
                              month: 'short',
                              year: '2-digit',
                            })}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Linked Material Records */}
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold text-slate-600 flex items-center gap-1">
                        <Boxes className="w-3.5 h-3.5 text-indigo-500" />
                        การลิงค์กับข้อมูลวัสดุ:
                      </div>

                      {isLinked ? (
                        <div className="space-y-1.5 max-h-32 overflow-y-auto pr-0.5">
                          {entry.linkedItems.map((item) => (
                            <div
                              key={item.id}
                              className="p-2 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded shrink-0">
                                    {item.itemCode}
                                  </span>
                                  <span className="font-semibold text-slate-800 truncate">
                                    {item.name}
                                  </span>
                                </div>
                                <div className="text-[10px] text-slate-500 mt-0.5 truncate">
                                  {item.category} • คงเหลือ {item.quantity} {item.unit}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleUnlinkItem(item)}
                                disabled={isUpdatingLink === item.id}
                                className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer shrink-0 disabled:opacity-50"
                                title="ถอดการผูกข้อมูลกับวัสดุนี้"
                              >
                                <Unlink className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-2.5 rounded-xl bg-amber-50/80 border border-amber-200/80 text-[11px] text-amber-800 flex items-start gap-2">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            ไม่พบการผูกกับรายการวัสดุใดๆ (รายการวัสดุอาจถูกลบไปแล้ว) สามารถลบรูปภาพนี้ทิ้งได้
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setLinkSearchQuery('');
                        setLinkingEntry(entry);
                      }}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-colors cursor-pointer"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      ผูกข้อมูลวัสดุ
                    </button>

                    <button
                      type="button"
                      onClick={() => setEntryToDelete(entry)}
                      className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold rounded-xl transition-colors cursor-pointer ${
                        isLinked
                          ? 'text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200'
                          : 'text-white bg-rose-600 hover:bg-rose-700 shadow-2xs'
                      }`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      ลบรูปภาพ
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ==================================================== */}
      {/* MODAL: Preview Image + Data Bindings                 */}
      {/* ==================================================== */}
      {activePreviewEntry && (
        <div
          onClick={() => setPreviewEntry(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-xs no-print cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-xl w-full p-5 sm:p-6 shadow-2xl border border-slate-100 cursor-default space-y-4 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="min-w-0">
                <h3 className="text-base font-bold text-slate-900 truncate">
                  {activePreviewEntry.fileName}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  ขนาด {activePreviewEntry.sizeKb} KB • อัปโหลดโดย {activePreviewEntry.uploadedByName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewEntry(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 max-h-[50vh] flex items-center justify-center">
              <img
                src={activePreviewEntry.imageUrl}
                alt={activePreviewEntry.fileName}
                className="w-full h-full object-contain max-h-[48vh]"
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                <Link2 className="w-4 h-4 text-indigo-600" />
                รายการวัสดุที่ผูกกับรูปภาพนี้ ({activePreviewEntry.linkedItems.length} รายการ)
              </div>
              {activePreviewEntry.linkedItems.length > 0 ? (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {activePreviewEntry.linkedItems.map((item) => (
                    <div
                      key={item.id}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs"
                    >
                      <div>
                        <span className="font-mono font-bold text-indigo-700 mr-2">[{item.itemCode}]</span>
                        <span className="font-semibold text-slate-800">{item.name}</span>
                      </div>
                      <span className="text-slate-500">
                        {item.quantity} {item.unit}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  ไม่มีการผูกกับข้อมูลวัสดุใดๆ ในระบบ
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* MODAL: Link / Unlink Material Items                  */}
      {/* ==================================================== */}
      {activeLinkingEntry && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 max-h-[90vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <img
                  src={activeLinkingEntry.imageUrl}
                  alt={activeLinkingEntry.fileName}
                  className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
                />
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                    <Link2 className="w-4 h-4 text-indigo-600 shrink-0" />
                    จัดการการผูกข้อมูลวัสดุ
                  </h3>
                  <p className="text-xs text-slate-500 truncate">{activeLinkingEntry.fileName}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLinkingEntry(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-3 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={linkSearchQuery}
                  onChange={(e) => setLinkSearchQuery(e.target.value)}
                  placeholder="ค้นหารหัส หรือชื่อวัสดุเพื่อผูก/ถอดการผูก..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50/50"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto space-y-1.5 min-h-48 pr-1">
              {filteredModalItems.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-400">
                  ไม่พบรายการวัสดุในคลัง
                </div>
              ) : (
                filteredModalItems.map((item) => {
                  const isLinkedToThis = activeLinkingEntry.linkedItems.some((li) => li.id === item.id);
                  const hasOtherImage = Boolean(item.imageUrl && !isLinkedToThis);
                  const isBusy = isUpdatingLink === item.id;

                  return (
                    <div
                      key={item.id}
                      className={`p-3 rounded-2xl border flex items-center justify-between gap-3 text-xs transition-all ${
                        isLinkedToThis
                          ? 'bg-emerald-50/60 border-emerald-300'
                          : 'bg-slate-50 border-slate-200/80 hover:bg-slate-100/70'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        {item.imageUrl ? (
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="w-9 h-9 rounded-lg object-cover border border-slate-200 shrink-0"
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-lg bg-white border border-slate-200 flex items-center justify-center text-slate-300 shrink-0">
                            <Boxes className="w-4 h-4" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded shrink-0">
                              {item.itemCode}
                            </span>
                            <span className="font-bold text-slate-800 truncate">{item.name}</span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-2">
                            <span>{item.category}</span>
                            {hasOtherImage && (
                              <span className="text-amber-600 font-medium">• มีรูปอื่นผูกอยู่แล้ว</span>
                            )}
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleLinkItem(activeLinkingEntry, item)}
                        disabled={isBusy}
                        className={`px-3 py-1.5 rounded-xl font-bold transition-colors cursor-pointer shrink-0 disabled:opacity-50 ${
                          isLinkedToThis
                            ? 'bg-white border border-rose-200 text-rose-600 hover:bg-rose-50'
                            : 'bg-indigo-600 text-white hover:bg-indigo-700'
                        }`}
                      >
                        {isBusy ? 'กำลังบันทึก...' : isLinkedToThis ? 'ถอดการผูก' : hasOtherImage ? 'เปลี่ยนมาใช้ภาพนี้' : 'ผูกกับภาพนี้'}
                      </button>
                    </div>
                  );
                })
              )}
            </div>

            <div className="pt-3 mt-2 border-t border-slate-100 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setLinkingEntry(null)}
                className="px-5 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                เสร็จสิ้น
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* MODAL: Confirm Delete Image (Always shows Bindings!) */}
      {/* ==================================================== */}
      {entryToDelete && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 max-h-[90vh] flex flex-col">
            <div className="flex items-start gap-3 pb-4 border-b border-slate-100 shrink-0">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="flex-1 min-w-0">
                <h3 className="text-base font-bold text-slate-900">
                  ยืนยันการลบรูปภาพออกจากไฟล์สโตร์
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 truncate">
                  ไฟล์: {entryToDelete.fileName} ({entryToDelete.sizeKb} KB)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEntryToDelete(null)}
                disabled={isDeletingSingle}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-xl hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-4 space-y-4 overflow-y-auto">
              {/* Image Preview */}
              <div className="flex items-center gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200">
                <img
                  src={entryToDelete.imageUrl}
                  alt={entryToDelete.fileName}
                  className="w-20 h-16 rounded-xl object-cover border border-slate-200 shrink-0"
                />
                <div className="text-xs space-y-1 min-w-0">
                  <div className="font-bold text-slate-800 truncate">{entryToDelete.fileName}</div>
                  <div className="text-slate-500">ขนาดไฟล์: {entryToDelete.sizeKb} KB</div>
                  <div className="text-slate-500">
                    สถานะการผูกข้อมูล:{' '}
                    {entryToDelete.linkedItems.length > 0 ? (
                      <span className="font-bold text-rose-600">
                        ผูกอยู่กับ {entryToDelete.linkedItems.length} รายการวัสดุ
                      </span>
                    ) : (
                      <span className="font-bold text-emerald-700">ไม่มีการผูกกับข้อมูลใดๆ</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Data Binding Details */}
              {entryToDelete.linkedItems.length > 0 ? (
                <div className="p-4 rounded-2xl bg-rose-50/80 border border-rose-200 space-y-2.5">
                  <div className="flex items-start gap-2 text-xs text-rose-900 font-bold">
                    <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span>
                      พบการผูกข้อมูลวัสดุ {entryToDelete.linkedItems.length} รายการ หากยืนยันลบ รูปภาพจะถูกถอดออกจากรายการวัสดุดังกล่าวทั้งหมด:
                    </span>
                  </div>
                  <div className="space-y-1.5 max-h-40 overflow-y-auto">
                    {entryToDelete.linkedItems.map((item) => (
                      <div
                        key={item.id}
                        className="p-2.5 rounded-xl bg-white border border-rose-200/80 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <span className="font-mono font-bold text-indigo-700 mr-1.5">[{item.itemCode}]</span>
                          <span className="font-semibold text-slate-800">{item.name}</span>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            หมวด: {item.category} • ตำแหน่ง: {item.location || '-'}
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-slate-600 shrink-0">
                          {item.quantity} {item.unit}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-rose-700">
                    * ข้อมูลรายการวัสดุจะยังคงอยู่ในคลังตามปกติ เพียงแต่จะไม่มีรูปภาพแสดงในรายการ
                  </p>
                </div>
              ) : (
                <div className="p-4 rounded-2xl bg-emerald-50/80 border border-emerald-200 flex items-start gap-2.5 text-xs text-emerald-900">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <div className="font-bold">รูปภาพนี้ไม่มีการผูกกับข้อมูลวัสดุใดๆ ในระบบ</div>
                    <p className="mt-0.5 text-emerald-800">
                      สามารถลบรูปภาพนี้ออกจากไฟล์สโตร์ได้อย่างปลอดภัยโดยไม่กระทบกับข้อมูลวัสดุในคลัง
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setEntryToDelete(null)}
                disabled={isDeletingSingle}
                className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteSingle}
                disabled={isDeletingSingle}
                className="px-5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {isDeletingSingle
                  ? 'กำลังลบรูปภาพ...'
                  : entryToDelete.linkedItems.length > 0
                  ? 'ยืนยันลบรูปภาพและถอดการผูกข้อมูล'
                  : 'ยืนยันลบรูปภาพถาวร'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* MODAL: Bulk Delete Unlinked Images                   */}
      {/* ==================================================== */}
      {isBulkDeleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 max-h-[90vh] flex flex-col">
            <div className="flex items-start gap-3 pb-4 border-b border-slate-100 shrink-0">
              <div className="w-10 h-10 rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="flex-1">
                <h3 className="text-base font-bold text-slate-900">
                  ยืนยันการลบรูปภาพที่ไม่มีการผูกข้อมูลทั้งหมด
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  จำนวน {unlinkedEntries.length} ภาพ (ประหยัดพื้นที่ {unlinkedSizeKb} KB)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkDeleteModalOpen(false)}
                disabled={isDeletingBulk}
                className="text-slate-400 hover:text-slate-600 p-1 rounded-xl hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-4 space-y-3 overflow-y-auto">
              <div className="p-3 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900">
                รายการรูปภาพด้านล่างทั้งหมด <strong>ไม่มีการผูกกับข้อมูลวัสดุใดๆ</strong> ในระบบแล้ว:
              </div>

              <div className="grid grid-cols-2 gap-2.5 max-h-64 overflow-y-auto pr-1">
                {unlinkedEntries.map((entry) => (
                  <div
                    key={entry.id}
                    className="p-2 rounded-2xl border border-slate-200 bg-slate-50 flex items-center gap-2 text-xs"
                  >
                    <img
                      src={entry.imageUrl}
                      alt={entry.fileName}
                      className="w-11 h-11 rounded-lg object-cover border border-slate-200 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 truncate">{entry.fileName}</div>
                      <div className="text-[10px] text-slate-500">{entry.sizeKb} KB</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsBulkDeleteModalOpen(false)}
                disabled={isDeletingBulk}
                className="px-4 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleConfirmBulkDeleteUnlinked}
                disabled={isDeletingBulk}
                className="px-5 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl shadow-xs cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                {isDeletingBulk
                  ? 'กำลังลบรูปภาพ...'
                  : `ยืนยันลบทั้งหมด (${unlinkedEntries.length} ภาพ)`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
