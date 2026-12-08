/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  Boxes,
  Search,
  PlusCircle,
  PackagePlus,
  SlidersHorizontal,
  AlertTriangle,
  PackageMinus,
  History,
  FolderPlus,
  Trash2,
  X,
  Plus,
  Tag,
  Edit2,
  Check,
  Image as ImageIcon,
  Upload,
  Eye,
  Camera,
  CheckCircle2,
  Images,
} from 'lucide-react';
import { useAuth } from '../lib/authContext';
import { useToast } from '../components/Toast';
import { ConfirmModal } from '../components/ConfirmModal';
import {
  subscribeInventory,
  receiveInventoryItem,
  adjustInventoryItem,
  createInventoryItem,
  updateInventoryItem,
  deleteInventoryItem,
  deleteInventoryItemImage,
  getStoredCategories,
  saveStoredCategories,
  subscribeInventoryCategories,
  updateInventoryCategory,
  deleteInventoryCategory,
  subscribeGalleryImages,
  uploadGalleryImage,
  DEFAULT_INVENTORY_CATEGORIES,
} from '../lib/firestoreService';
import { InventoryItem, GalleryImage } from '../types';
import { isAdmin, isStaff, isResident, canResidentSelfWithdraw } from '../lib/permissions';
import { ResidentWithdrawModal } from '../components/ResidentWithdrawModal';
import { compressImage } from '../lib/imageCompression';

interface InventoryPageProps {
  onNavigateTransactions: () => void;
  onNavigateMaterialWithdraw?: () => void;
}

export const InventoryPage: React.FC<InventoryPageProps> = ({
  onNavigateTransactions,
  onNavigateMaterialWithdraw,
}) => {
  const { userProfile, activeProperty, activePropertyId, accessibleProperties } = useAuth();
  const { showToast } = useToast();

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Search & filter
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [stockStatusFilter, setStockStatusFilter] = useState<'all' | 'low' | 'out'>('all');

  // Categories state
  const [customCategories, setCustomCategories] = useState<string[]>(() => getStoredCategories());
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [newCatInput, setNewCatInput] = useState('');
  const [editingCategoryOldName, setEditingCategoryOldName] = useState<string | null>(null);
  const [editingCategoryNewName, setEditingCategoryNewName] = useState('');
  const [isUpdatingCategory, setIsUpdatingCategory] = useState(false);
  const [categoryToDelete, setCategoryToDelete] = useState<string | null>(null);
  const [isDeleteCategoryModalOpen, setIsDeleteCategoryModalOpen] = useState(false);
  const [isDeletingCategory, setIsDeletingCategory] = useState(false);

  // Add Item Modal
  const [isAddItemModalOpen, setIsAddItemModalOpen] = useState(false);
  const [newItemCode, setNewItemCode] = useState('');
  const [newItemName, setNewItemName] = useState('');
  const [newItemCategory, setNewItemCategory] = useState('งานประปา');
  const [isAddingNewCatInline, setIsAddingNewCatInline] = useState(false);
  const [inlineCatName, setInlineCatName] = useState('');
  const [newItemUnit, setNewItemUnit] = useState('ชิ้น');
  const [newItemQuantity, setNewItemQuantity] = useState(10);
  const [newItemMinQuantity, setNewItemMinQuantity] = useState(5);
  const [newItemLocation, setNewItemLocation] = useState('');
  const [newItemImage, setNewItemImage] = useState<string | null>(null);
  const [newItemImageId, setNewItemImageId] = useState<string | undefined>(undefined);
  const [newItemImageSizeKb, setNewItemImageSizeKb] = useState<number | null>(null);
  const [isCompressingAddImage, setIsCompressingAddImage] = useState(false);

  // Edit Item Modal (แก้ไขข้อมูลและรูปภาพใน Firestore)
  const [isEditItemModalOpen, setIsEditItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [editItemCode, setEditItemCode] = useState('');
  const [editItemName, setEditItemName] = useState('');
  const [editItemCategory, setEditItemCategory] = useState('');
  const [editItemUnit, setEditItemUnit] = useState('');
  const [editItemMinQuantity, setEditItemMinQuantity] = useState(5);
  const [editItemLocation, setEditItemLocation] = useState('');
  const [editItemImage, setEditItemImage] = useState<string | null>(null);
  const [editItemImageId, setEditItemImageId] = useState<string | undefined>(undefined);
  const [editItemImageSizeKb, setEditItemImageSizeKb] = useState<number | null>(null);
  const [isCompressingEditImage, setIsCompressingEditImage] = useState(false);
  const [isSavingEditItem, setIsSavingEditItem] = useState(false);
  const [isDeletingItemImage, setIsDeletingItemImage] = useState(false);

  // Gallery Picker Modal state
  const [galleryImages, setGalleryImages] = useState<GalleryImage[]>([]);
  const [galleryPickerTarget, setGalleryPickerTarget] = useState<'add' | 'edit' | null>(null);
  const [galleryPickerSearch, setGalleryPickerSearch] = useState('');

  // Preview Image Modal
  const [previewImageItem, setPreviewImageItem] = useState<InventoryItem | null>(null);

  // Modals for Actions
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);
  const [isResidentWithdrawOpen, setIsResidentWithdrawOpen] = useState(false);
  const [selectedItemForAction, setSelectedItemForAction] = useState<InventoryItem | null>(null);

  // Delete Item Modal
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<InventoryItem | null>(null);
  const [isDeletingItem, setIsDeletingItem] = useState(false);

  // Receive Form
  const [receiveQuantity, setReceiveQuantity] = useState(1);
  const [receiveReason, setReceiveReason] = useState('');

  // Adjust Form
  const [adjustNewQuantity, setAdjustNewQuantity] = useState(0);
  const [adjustReason, setAdjustReason] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);

  // File and Camera input refs
  const addImageFileInputRef = useRef<HTMLInputElement>(null);
  const addCameraInputRef = useRef<HTMLInputElement>(null);
  const editImageFileInputRef = useRef<HTMLInputElement>(null);
  const editCameraInputRef = useRef<HTMLInputElement>(null);

  // Real-time categories sync with Firestore
  useEffect(() => {
    const unsub = subscribeInventoryCategories((cats) => {
      setCustomCategories(cats);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    setLoading(true);

    const unsubscribe = subscribeInventory('all', (inv) => {
      setItems(inv);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    const unsubGallery = subscribeGalleryImages((imgs) => {
      setGalleryImages(imgs);
    });
    return () => unsubGallery();
  }, []);

  // Combined categories list (Guaranteed to include งานประปา, งานไฟฟ้า, plus custom, plus from items)
  const allCategories = Array.from(
    new Set([...DEFAULT_INVENTORY_CATEGORIES, ...customCategories, ...items.map((i) => i.category)])
  ).filter(Boolean);

  const filteredItems = items.filter((item) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const match =
        item.name.toLowerCase().includes(q) ||
        item.itemCode.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.location.toLowerCase().includes(q);
      if (!match) return false;
    }

    if (categoryFilter !== 'all' && item.category !== categoryFilter) {
      return false;
    }

    if (stockStatusFilter === 'low' && item.quantity > item.minQuantity) {
      return false;
    }
    if (stockStatusFilter === 'out' && item.quantity > 0) {
      return false;
    }

    return true;
  });

  // KPI Calculations
  const totalItemsCount = items.length;
  const lowStockCount = items.filter((i) => i.quantity <= i.minQuantity && i.quantity > 0).length;
  const outOfStockCount = items.filter((i) => i.quantity === 0).length;

  // ----------------------------------------------------
  // Category Management Handlers (แก้ไขและลบหมวดหมู่)
  // ----------------------------------------------------
  const handleAddCategory = (catName: string) => {
    const clean = catName.trim();
    if (!clean) {
      showToast('error', 'กรุณาระบุชื่อหมวดหมู่');
      return;
    }
    if (allCategories.some((c) => c.toLowerCase() === clean.toLowerCase())) {
      showToast('error', 'หมวดหมู่นี้มีอยู่ในระบบแล้ว');
      return;
    }

    const updated = [...customCategories, clean];
    setCustomCategories(updated);
    saveStoredCategories(updated);
    setNewCatInput('');
    showToast('success', 'เพิ่มหมวดหมู่สำเร็จ', `เพิ่มหมวดหมู่ "${clean}" แล้ว`);
  };

  const handleStartEditCategory = (catName: string) => {
    setEditingCategoryOldName(catName);
    setEditingCategoryNewName(catName);
  };

  const handleCancelEditCategory = () => {
    setEditingCategoryOldName(null);
    setEditingCategoryNewName('');
  };

  const handleSaveEditCategory = async () => {
    if (!editingCategoryOldName) return;
    const cleanNew = editingCategoryNewName.trim();
    if (!cleanNew) {
      showToast('error', 'กรุณาระบุชื่อหมวดหมู่');
      return;
    }
    if (cleanNew === editingCategoryOldName) {
      handleCancelEditCategory();
      return;
    }
    if (allCategories.some((c) => c.toLowerCase() === cleanNew.toLowerCase() && c !== editingCategoryOldName)) {
      showToast('error', 'มีหมวดหมู่นี้อยู่ในระบบแล้ว', `ชื่อ "${cleanNew}" ซ้ำกับหมวดหมู่อื่น`);
      return;
    }

    setIsUpdatingCategory(true);
    try {
      await updateInventoryCategory(editingCategoryOldName, cleanNew);
      setCustomCategories((prev) => prev.map((c) => (c === editingCategoryOldName ? cleanNew : c)));
      showToast('success', 'แก้ไขหมวดหมู่สำเร็จ', `อัปเดตเป็น "${cleanNew}" และปรับปรุงข้อมูลพัสดุในฐานข้อมูลเรียบร้อย`);
      handleCancelEditCategory();
    } catch (err: unknown) {
      showToast('error', 'แก้ไขหมวดหมู่ไม่สำเร็จ', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsUpdatingCategory(false);
    }
  };

  const handleOpenDeleteCategory = (catName: string) => {
    setCategoryToDelete(catName);
    setIsDeleteCategoryModalOpen(true);
  };

  const handleConfirmDeleteCategory = async () => {
    if (!categoryToDelete) return;
    setIsDeletingCategory(true);
    try {
      await deleteInventoryCategory(categoryToDelete, 'อื่นๆ');
      setCustomCategories((prev) => prev.filter((c) => c !== categoryToDelete));
      showToast('success', 'ลบหมวดหมู่สำเร็จ', `ลบหมวดหมู่ "${categoryToDelete}" และย้ายพัสดุที่เกี่ยวข้องไปยังหมวดหมู่อื่นๆ เรียบร้อย`);
      setIsDeleteCategoryModalOpen(false);
      setCategoryToDelete(null);
    } catch (err: unknown) {
      showToast('error', 'ลบหมวดหมู่ไม่สำเร็จ', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsDeletingCategory(false);
    }
  };

  // ----------------------------------------------------
  // Add New Item & Image Handlers
  // ----------------------------------------------------
  const handleOpenAddItem = () => {
    const prefix = newItemCategory.includes('ประปา')
      ? 'MAT-PL'
      : newItemCategory.includes('ไฟฟ้า')
      ? 'MAT-EL'
      : 'MAT-GEN';
    const nextNum = String(items.length + 1).padStart(3, '0');
    setNewItemCode(`${prefix}-${nextNum}`);
    setNewItemName('');
    setNewItemCategory(allCategories[0] || 'งานประปา');
    setIsAddingNewCatInline(false);
    setInlineCatName('');
    setNewItemUnit('ชิ้น');
    setNewItemQuantity(10);
    setNewItemMinQuantity(5);
    setNewItemLocation('');
    setNewItemImage(null);
    setNewItemImageId(undefined);
    setNewItemImageSizeKb(null);
    setIsAddItemModalOpen(true);
  };

  const handleAddImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsCompressingAddImage(true);
    try {
      const res = await compressImage(file);
      setNewItemImage(res.dataUrl);
      setNewItemImageId(undefined);
      setNewItemImageSizeKb(res.sizeKb);
      showToast('success', 'ประมวลผลรูปภาพสำเร็จ', `ขนาดรูป ${res.sizeKb} KB (พร้อมจัดเก็บในฐานข้อมูลระบบ)`);
    } catch (err: unknown) {
      showToast('error', 'ไม่สามารถอัปโหลดรูปภาพได้', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsCompressingAddImage(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleRemoveAddImage = () => {
    setNewItemImage(null);
    setNewItemImageId(undefined);
    setNewItemImageSizeKb(null);
  };

  const handleSaveInlineCategory = () => {
    const clean = inlineCatName.trim();
    if (!clean) return;
    if (!allCategories.includes(clean)) {
      const updated = [...customCategories, clean];
      setCustomCategories(updated);
      saveStoredCategories(updated);
    }
    setNewItemCategory(clean);
    setIsAddingNewCatInline(false);
    setInlineCatName('');
    showToast('success', 'เพิ่มหมวดหมู่แล้ว', `เลือกหมวดหมู่ "${clean}"`);
  };

  const handleSubmitAddItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userProfile) {
      showToast('error', 'กรุณาเข้าสู่ระบบก่อนทำรายการ');
      return;
    }

    const cleanCode = newItemCode.trim().toUpperCase();
    const cleanName = newItemName.trim();
    const cleanCategory = isAddingNewCatInline && inlineCatName.trim() ? inlineCatName.trim() : newItemCategory;

    if (!cleanCode || !cleanName) {
      showToast('error', 'กรุณาระบุรหัสและชื่อวัสดุ');
      return;
    }

    if (items.some((i) => i.itemCode.toUpperCase() === cleanCode)) {
      showToast('error', 'รหัสพัสดุนี้มีอยู่แล้วในคลังกลาง', `รหัส "${cleanCode}" ถูกใช้งานแล้ว`);
      return;
    }

    if (cleanCategory && !allCategories.includes(cleanCategory)) {
      const nextCats = [...customCategories, cleanCategory];
      setCustomCategories(nextCats);
      saveStoredCategories(nextCats);
    }

    setIsAddItemModalOpen(false);

    try {
      await createInventoryItem({
        item: {
          propertyId: 'central',
          itemCode: cleanCode,
          name: cleanName,
          category: cleanCategory,
          unit: newItemUnit.trim() || 'ชิ้น',
          quantity: Math.max(0, Number(newItemQuantity) || 0),
          minQuantity: Math.max(0, Number(newItemMinQuantity) || 0),
          location: newItemLocation.trim() || 'คลังพัสดุกลาง',
          imageUrl: newItemImage || undefined,
          imageId: newItemImageId,
          isActive: true,
        },
        user: userProfile,
      });

      showToast('success', 'เพิ่มรายการวัสดุสำเร็จ', `[${cleanCode}] ${cleanName} จัดเก็บลงคลังกลางในฐานข้อมูลระบบเรียบร้อยแล้ว`);
    } catch (err: unknown) {
      showToast('error', 'เกิดข้อผิดพลาดในการบันทึก', err instanceof Error ? err.message : 'Error');
    }
  };

  // ----------------------------------------------------
  // Edit Item & Image Handlers (แก้ไขและลบรูปภาพจาก Firestore)
  // ----------------------------------------------------
  const handleOpenEditItem = (item: InventoryItem) => {
    setEditingItem(item);
    setEditItemCode(item.itemCode);
    setEditItemName(item.name);
    setEditItemCategory(item.category || allCategories[0] || 'งานประปา');
    setEditItemUnit(item.unit || 'ชิ้น');
    setEditItemMinQuantity(item.minQuantity ?? 5);
    setEditItemLocation(item.location || '');
    setEditItemImage(item.imageUrl || null);
    setEditItemImageId(item.imageId);
    setEditItemImageSizeKb(null);
    setIsEditItemModalOpen(true);
  };

  const handleEditImageFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsCompressingEditImage(true);
    try {
      const res = await compressImage(file);
      setEditItemImage(res.dataUrl);
      setEditItemImageId(undefined);
      setEditItemImageSizeKb(res.sizeKb);
      showToast('success', 'เปลี่ยนรูปภาพสำเร็จ', `ขนาดรูป ${res.sizeKb} KB (คลิก "บันทึกการแก้ไข" เพื่ออัปเดตลงฐานข้อมูลระบบ)`);
    } catch (err: unknown) {
      showToast('error', 'ไม่สามารถอัปโหลดรูปภาพได้', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsCompressingEditImage(false);
      if (e.target) e.target.value = '';
    }
  };

  const handleDeleteImageFromDatabase = async () => {
    if (!editingItem) return;
    setIsDeletingItemImage(true);
    try {
      await deleteInventoryItemImage(editingItem.id);
      setEditItemImage(null);
      setEditItemImageId(undefined);
      setEditItemImageSizeKb(null);
      setEditingItem((prev) => (prev ? { ...prev, imageUrl: undefined, imageId: undefined } : null));
      showToast('success', 'ถอดรูปภาพออกจากรายการวัสดุแล้ว', 'รูปภาพยังคงอยู่ในเมนูแกลลอรี่ภาพ (ไฟล์สโตร์) หากต้องการลบถาวรสามารถลบได้จากแกลลอรี่');
    } catch (err: unknown) {
      showToast('error', 'ถอดรูปภาพไม่สำเร็จ', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsDeletingItemImage(false);
    }
  };

  const handleSubmitEditItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;

    const cleanCode = editItemCode.trim().toUpperCase();
    const cleanName = editItemName.trim();
    if (!cleanCode || !cleanName) {
      showToast('error', 'กรุณาระบุรหัสและชื่อวัสดุ');
      return;
    }

    // Check duplicate code (excluding self)
    if (items.some((i) => i.id !== editingItem.id && i.itemCode.toUpperCase() === cleanCode)) {
      showToast('error', 'รหัสพัสดุนี้มีอยู่แล้วในคลังกลาง', `รหัส "${cleanCode}" ถูกใช้งานแล้ว`);
      return;
    }

    setIsSavingEditItem(true);
    try {
      const updates: Partial<InventoryItem> = {
        itemCode: cleanCode,
        name: cleanName,
        category: editItemCategory,
        unit: editItemUnit.trim() || 'ชิ้น',
        minQuantity: Math.max(0, Number(editItemMinQuantity) || 0),
        location: editItemLocation.trim() || 'คลังพัสดุกลาง',
      };

      if (editItemImage) {
        updates.imageUrl = editItemImage;
        if (editItemImageId) {
          updates.imageId = editItemImageId;
        } else if (editItemImage !== editingItem.imageUrl && userProfile) {
          const uploaded = await uploadGalleryImage({
            imageUrl: editItemImage,
            fileName: `${cleanCode} - ${cleanName}`.slice(0, 150),
            sizeKb: editItemImageSizeKb ?? undefined,
            user: userProfile,
          });
          updates.imageId = uploaded.id;
        }
      }

      await updateInventoryItem(editingItem.id, updates);

      showToast('success', 'แก้ไขข้อมูลพัสดุสำเร็จ', `อัปเดต [${cleanCode}] ${cleanName} ในฐานข้อมูลเรียบร้อยแล้ว`);
      setIsEditItemModalOpen(false);
      setEditingItem(null);
    } catch (err: unknown) {
      showToast('error', 'แก้ไขข้อมูลไม่สำเร็จ', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsSavingEditItem(false);
    }
  };

  // ----------------------------------------------------
  // Delete Item Handlers
  // ----------------------------------------------------
  const handleOpenDeleteItem = (item: InventoryItem) => {
    setItemToDelete(item);
    setIsDeleteModalOpen(true);
  };

  const handleConfirmDeleteItem = async () => {
    if (!itemToDelete) return;
    setIsDeletingItem(true);
    try {
      await deleteInventoryItem(itemToDelete.id, userProfile);
      showToast('success', 'ลบรายการพัสดุสำเร็จ', `นำ [${itemToDelete.itemCode}] ${itemToDelete.name} ออกจากระบบแล้ว`);
      setIsDeleteModalOpen(false);
      setItemToDelete(null);
    } catch (err: unknown) {
      showToast('error', 'ลบไม่สำเร็จ', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsDeletingItem(false);
    }
  };

  // ----------------------------------------------------
  // Stock Receive & Adjust Handlers
  // ----------------------------------------------------
  const handleOpenReceive = (item: InventoryItem) => {
    setSelectedItemForAction(item);
    setReceiveQuantity(10);
    setReceiveReason('รับพัสดุเข้าคลังประจำงวด');
    setIsReceiveModalOpen(true);
  };

  const handleOpenAdjust = (item: InventoryItem) => {
    setSelectedItemForAction(item);
    setAdjustNewQuantity(item.quantity);
    setAdjustReason('ตรวจนับพัสดุจริงประจำสัปดาห์');
    setIsAdjustModalOpen(true);
  };

  const handleSubmitReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItemForAction || !userProfile) return;

    if (receiveQuantity <= 0) {
      showToast('error', 'จำนวนต้องมากกว่า 0');
      return;
    }

    setIsSubmitting(true);
    try {
      await receiveInventoryItem({
        propertyId: selectedItemForAction.propertyId || activeProperty?.id || accessibleProperties[0]?.id || 'central',
        itemId: selectedItemForAction.id,
        quantity: receiveQuantity,
        reason: receiveReason.trim(),
        user: userProfile,
      });

      showToast('success', 'บันทึกการรับพัสดุสำเร็จ', `เพิ่ม ${selectedItemForAction.name} จำนวน ${receiveQuantity} ${selectedItemForAction.unit}`);
      setIsReceiveModalOpen(false);
    } catch (err: unknown) {
      showToast('error', 'เกิดข้อผิดพลาด', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitAdjust = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItemForAction || !userProfile) return;

    if (adjustNewQuantity < 0) {
      showToast('error', 'จำนวนคงเหลือต้องไม่ติดลบ');
      return;
    }

    setIsSubmitting(true);
    try {
      await adjustInventoryItem({
        propertyId: selectedItemForAction.propertyId || activeProperty?.id || accessibleProperties[0]?.id || 'central',
        itemId: selectedItemForAction.id,
        newQuantity: adjustNewQuantity,
        reason: adjustReason.trim(),
        user: userProfile,
      });

      showToast('success', 'ปรับปรุงยอดตรวจนับสำเร็จ', `ปรับยอด ${selectedItemForAction.name} เป็น ${adjustNewQuantity} ${selectedItemForAction.unit}`);
      setIsAdjustModalOpen(false);
    } catch (err: unknown) {
      showToast('error', 'เกิดข้อผิดพลาด', err instanceof Error ? err.message : 'Error');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header and Actions */}
      <div className="flex flex-col gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-2">
            <Boxes className="w-6 h-6 text-indigo-600 shrink-0" />
            คลังวัสดุและอะไหล่กลาง (Inventory Management)
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            คลังวัสดุส่วนกลางใช้ร่วมกันทุกหอพัก • จัดการรายการวัสดุ หมวดหมู่งานซ่อม และควบคุมยอดสต็อกอย่างแม่นยำ
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {(isAdmin(userProfile) || isStaff(userProfile)) && (
            <>
              <button
                onClick={handleOpenAddItem}
                className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-2xl shadow-md shadow-indigo-600/30 transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                เพิ่มรายการวัสดุ
              </button>

              {onNavigateMaterialWithdraw && (
                <button
                  onClick={onNavigateMaterialWithdraw}
                  className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-2xl shadow-2xs transition-all whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <PackageMinus className="w-4 h-4 text-amber-600" />
                  เบิกนอกงานซ่อม
                </button>
              )}

              <button
                onClick={() => setIsCategoryModalOpen(true)}
                className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl shadow-2xs transition-all whitespace-nowrap shrink-0 cursor-pointer"
                title="จัดการหมวดหมู่วัสดุ"
              >
                <FolderPlus className="w-4 h-4 text-indigo-600" />
                จัดการหมวดหมู่
              </button>
            </>
          )}

          {canResidentSelfWithdraw(userProfile, activeProperty) && (
            <button
              onClick={() => setIsResidentWithdrawOpen(true)}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-xs transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <PackageMinus className="w-4 h-4" />
              เบิกวัสดุของใช้
            </button>
          )}

          {(isAdmin(userProfile) || isStaff(userProfile)) && (
            <button
              onClick={onNavigateTransactions}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-slate-700 bg-white hover:bg-slate-50 border border-slate-200 rounded-2xl shadow-2xs transition-all whitespace-nowrap shrink-0 cursor-pointer"
            >
              <History className="w-4 h-4 text-slate-500" />
              ประวัติเบิก-รับ
            </button>
          )}
        </div>
      </div>

      {/* KPI Stats Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">จำนวนรายการพัสดุ</span>
            <Boxes className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-slate-900">{totalItemsCount} รายการ</div>
          <div className="text-[11px] text-slate-400 mt-1">
            ใน {allCategories.length} หมวดหมู่งานซ่อม
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">พัสดุใกล้หมด (Alert)</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-amber-600">{lowStockCount} รายการ</div>
          <div className="text-[11px] text-slate-400 mt-1">ต่ำกว่าเกณฑ์ขั้นต่ำที่กำหนด</div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">หมดสต็อก (Out)</span>
            <AlertTriangle className="w-4 h-4 text-rose-500" />
          </div>
          <div className="mt-2 text-2xl font-bold text-rose-600">{outOfStockCount} รายการ</div>
          <div className="text-[11px] text-slate-400 mt-1">ต้องสั่งซื้อเข้าคลังเร่งด่วน</div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3.5 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ค้นหาชื่อพัสดุ, รหัสสินค้า, ตำแหน่งจัดเก็บ..."
              className="w-full pl-10 pr-4 py-2.5 text-xs sm:text-sm rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50/50"
            />
          </div>

          <div className="flex gap-2">
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="text-xs py-2.5 px-3 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">หมวดหมู่: ทั้งหมด ({allCategories.length})</option>
              {allCategories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>

            <select
              value={stockStatusFilter}
              onChange={(e) => setStockStatusFilter(e.target.value as any)}
              className="text-xs py-2.5 px-3 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
            >
              <option value="all">สถานะสต็อก: ทั้งหมด</option>
              <option value="low">ใกล้หมดสต็อก</option>
              <option value="out">หมดสต็อก</option>
            </select>
          </div>
        </div>
      </div>

      {/* Inventory Table */}
      <div className="bg-white rounded-3xl border border-slate-200/80 shadow-xs overflow-hidden">
        {filteredItems.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <Boxes className="w-12 h-12 mx-auto mb-2 opacity-40 text-slate-300" />
            <p className="text-sm font-medium">ไม่พบรายการพัสดุตรงตามเงื่อนไข</p>
            {(isAdmin(userProfile) || isStaff(userProfile)) && (
              <button
                onClick={handleOpenAddItem}
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-indigo-600 bg-indigo-50 hover:bg-indigo-100 rounded-xl transition-all cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                คลิกเพื่อเพิ่มรายการวัสดุแรก
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200/80 font-semibold text-slate-600 uppercase tracking-wider">
                <tr>
                  <th className="p-4 w-16 text-center">รูปภาพ</th>
                  <th className="p-4">รหัสพัสดุ</th>
                  <th className="p-4">ชื่อวัสดุ / อะไหล่</th>
                  <th className="p-4">หมวดหมู่</th>
                  <th className="p-4">ตำแหน่งจัดเก็บ</th>
                  <th className="p-4 text-right">ยอดคงเหลือ</th>
                  <th className="p-4 text-right">เกณฑ์ขั้นต่ำ</th>
                  <th className="p-4 text-center">สถานะ</th>
                  {(isAdmin(userProfile) || isStaff(userProfile)) && (
                    <th className="p-4 text-right">การจัดการ</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800 font-medium">
                {filteredItems.map((item) => {
                  const isOut = item.quantity === 0;
                  const isLow = item.quantity <= item.minQuantity && !isOut;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="p-3 text-center">
                        {item.imageUrl ? (
                          <div
                            onClick={() => setPreviewImageItem(item)}
                            className="w-11 h-11 mx-auto rounded-xl overflow-hidden border border-slate-200/90 shadow-2xs group relative cursor-pointer bg-slate-100"
                            title="คลิกเพื่อดูรูปภาพขนาดใหญ่"
                          >
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="w-full h-full object-cover group-hover:scale-110 transition-transform"
                            />
                            <div className="absolute inset-0 bg-slate-900/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white">
                              <Eye className="w-4 h-4" />
                            </div>
                          </div>
                        ) : (
                          <div
                            onClick={() => (isAdmin(userProfile) || isStaff(userProfile)) && handleOpenEditItem(item)}
                            className={`w-11 h-11 mx-auto rounded-xl border border-dashed border-slate-200 flex items-center justify-center text-slate-300 bg-slate-50 ${
                              isAdmin(userProfile) || isStaff(userProfile)
                                ? 'hover:border-indigo-300 hover:text-indigo-500 cursor-pointer'
                                : ''
                            }`}
                            title={isAdmin(userProfile) || isStaff(userProfile) ? 'คลิกเพื่อเพิ่มรูปภาพ' : 'ไม่มีรูปภาพ'}
                          >
                            <ImageIcon className="w-4 h-4" />
                          </div>
                        )}
                      </td>
                      <td className="p-4 font-mono font-bold text-indigo-700">
                        {item.itemCode}
                      </td>
                      <td className="p-4 font-semibold text-slate-900">
                        {item.name}
                      </td>
                      <td className="p-4 text-slate-500">
                        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-medium border border-slate-200">
                          <Tag className="w-3 h-3 text-slate-400" />
                          {item.category}
                        </span>
                      </td>
                      <td className="p-4 text-slate-500">{item.location || '-'}</td>
                      <td className="p-4 text-right font-extrabold text-sm">
                        <span className={isOut ? 'text-rose-600' : isLow ? 'text-amber-600' : 'text-slate-900'}>
                          {item.quantity} {item.unit}
                        </span>
                      </td>
                      <td className="p-4 text-right text-slate-500">
                        {item.minQuantity} {item.unit}
                      </td>
                      <td className="p-4 text-center">
                        {isOut ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            หมดสต็อก
                          </span>
                        ) : isLow ? (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            ใกล้หมด
                          </span>
                        ) : (
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">
                            ปกติ
                          </span>
                        )}
                      </td>

                      {(isAdmin(userProfile) || isStaff(userProfile)) && (
                        <td className="p-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleOpenEditItem(item)}
                              title="แก้ไขข้อมูลและรูปภาพพัสดุ"
                              className="p-1.5 rounded-lg text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors cursor-pointer"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenReceive(item)}
                              title="รับพัสดุเข้าคลัง"
                              className="px-2.5 py-1.5 rounded-lg text-indigo-700 bg-indigo-50 hover:bg-indigo-100 font-semibold flex items-center gap-1 cursor-pointer"
                            >
                              <PackagePlus className="w-3.5 h-3.5" /> รับเข้า
                            </button>
                            {isAdmin(userProfile) && (
                              <button
                                type="button"
                                onClick={() => handleOpenAdjust(item)}
                                title="ปรับปรุงยอดตรวจนับ"
                                className="px-2.5 py-1.5 rounded-lg text-slate-700 bg-slate-100 hover:bg-slate-200 font-semibold flex items-center gap-1 cursor-pointer"
                              >
                                <SlidersHorizontal className="w-3.5 h-3.5" /> ปรับยอด
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenDeleteItem(item)}
                              title="ลบรายการพัสดุ"
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ==================================================== */}
      {/* MODAL: เพิ่มรายการวัสดุใหม่ (Add Inventory Item)     */}
      {/* ==================================================== */}
      {isAddItemModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-indigo-600" />
                เพิ่มรายการวัสดุและอะไหล่ใหม่
              </h3>
              <button
                onClick={() => setIsAddItemModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-5">
              กำหนดรหัส ชื่อ หมวดหมู่งานซ่อม และยอดตั้งต้นของวัสดุ
            </p>

            <form onSubmit={handleSubmitAddItem} className="space-y-4">
              {/* 1. หมวดหมู่งานซ่อม * */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    หมวดหมู่งานซ่อม <span className="text-rose-500">*</span>
                  </label>
                  {!isAddingNewCatInline && (
                    <button
                      type="button"
                      onClick={() => setIsAddingNewCatInline(true)}
                      className="text-[11px] text-indigo-600 hover:text-indigo-800 font-medium flex items-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" /> เพิ่มหมวดหมู่ใหม่
                    </button>
                  )}
                </div>

                {isAddingNewCatInline ? (
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={inlineCatName}
                      onChange={(e) => setInlineCatName(e.target.value)}
                      placeholder="พิมพ์ชื่อหมวดหมู่ใหม่ เช่น งานแอร์, งานสี"
                      className="flex-1 text-xs p-2.5 rounded-xl border border-indigo-300 bg-indigo-50/40 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleSaveInlineCategory}
                      className="px-3 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl cursor-pointer"
                    >
                      บันทึก
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAddingNewCatInline(false);
                        setInlineCatName('');
                      }}
                      className="px-3 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                  </div>
                ) : (
                  <select
                    value={newItemCategory}
                    onChange={(e) => {
                      if (e.target.value === '__add_new__') {
                        setIsAddingNewCatInline(true);
                      } else {
                        setNewItemCategory(e.target.value);
                      }
                    }}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  >
                    {allCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                    <option value="__add_new__">+ เพิ่มหมวดหมู่ใหม่...</option>
                  </select>
                )}
              </div>

              {/* 2. รหัสพัสดุ * */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  รหัสพัสดุ <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={newItemCode}
                  onChange={(e) => setNewItemCode(e.target.value)}
                  placeholder="เช่น MAT-PL-001"
                  required
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-mono uppercase focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              {/* 3. ชื่อวัสดุ / อะไหล่ * */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ชื่อวัสดุ / อะไหล่ <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={newItemName}
                  onChange={(e) => setNewItemName(e.target.value)}
                  placeholder="เช่น ก๊อกน้ำอ่างล้างหน้า, หลอดไฟ LED 9W"
                  required
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              {/* 4. รูปภาพวัสดุและอะไหล่ (จัดเก็บบน Cloud Firestore) ให้เลือกรูปภาพ หรือ ถ่ายรูป */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    รูปภาพวัสดุและอะไหล่ (จัดเก็บบนฐานข้อมูลระบบ)
                  </label>
                  <span className="text-[11px] text-indigo-600 font-medium">
                    เลือกรูปภาพ หรือ ถ่ายรูป
                  </span>
                </div>

                {/* Hidden File Inputs: หนึ่งอันสำหรับเลือกไฟล์/แกลเลอรี อีกอันสำหรับเปิดกล้องถ่ายภาพ */}
                <input
                  ref={addImageFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleAddImageFile}
                  className="hidden"
                />
                <input
                  ref={addCameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleAddImageFile}
                  className="hidden"
                />

                {newItemImage ? (
                  <div className="relative rounded-2xl border border-slate-200 bg-slate-50 p-3.5 flex items-center gap-3">
                    <img
                      src={newItemImage}
                      alt="รูปวัสดุตัวอย่าง"
                      className="w-16 h-16 rounded-xl object-cover border border-slate-200 shadow-2xs shrink-0"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        แนบรูปภาพพัสดุแล้ว
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {newItemImageSizeKb ? `ขนาด ${newItemImageSizeKb} KB (บีบอัดแล้ว)` : 'พร้อมจัดเก็บลงฐานข้อมูลระบบ'}
                      </div>
                      <div className="flex items-center gap-2 mt-2 flex-wrap">
                        <button
                          type="button"
                          onClick={() => addImageFileInputRef.current?.click()}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 px-2 py-0.5 rounded cursor-pointer transition-colors"
                        >
                          <Upload className="w-3 h-3" /> เลือกรูปภาพใหม่
                        </button>
                        <span className="text-slate-300">•</span>
                        <button
                          type="button"
                          onClick={() => addCameraInputRef.current?.click()}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50 px-2 py-0.5 rounded cursor-pointer transition-colors"
                        >
                          <Camera className="w-3 h-3" /> ถ่ายรูปใหม่
                        </button>
                        <span className="text-slate-300">•</span>
                        <button
                          type="button"
                          onClick={handleRemoveAddImage}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-600 hover:text-rose-800 hover:bg-rose-50 px-2 py-0.5 rounded cursor-pointer transition-colors"
                        >
                          <Trash2 className="w-3 h-3" /> ลบรูปภาพ
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-4">
                    {isCompressingAddImage ? (
                      <div className="flex items-center justify-center gap-2 py-3 text-xs text-indigo-600 font-medium">
                        <span className="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                        กำลังประมวลผลและบีบอัดรูปภาพ...
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => addImageFileInputRef.current?.click()}
                            className="flex flex-col sm:flex-row items-center justify-center gap-2 p-2.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 text-slate-700 hover:text-indigo-700 transition-all cursor-pointer shadow-2xs group"
                          >
                            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100 flex items-center justify-center shrink-0">
                              <Upload className="w-3.5 h-3.5" />
                            </div>
                            <div className="text-center sm:text-left">
                              <span className="block text-xs font-bold">เลือกไฟล์ภาพ</span>
                              <span className="hidden sm:block text-[10px] text-slate-400">จากอุปกรณ์</span>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => addCameraInputRef.current?.click()}
                            className="flex flex-col sm:flex-row items-center justify-center gap-2 p-2.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 text-slate-700 hover:text-indigo-700 transition-all cursor-pointer shadow-2xs group"
                          >
                            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100 flex items-center justify-center shrink-0">
                              <Camera className="w-3.5 h-3.5" />
                            </div>
                            <div className="text-center sm:text-left">
                              <span className="block text-xs font-bold">ถ่ายรูป</span>
                              <span className="hidden sm:block text-[10px] text-slate-400">เปิดกล้องสด</span>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setGalleryPickerSearch('');
                              setGalleryPickerTarget('add');
                            }}
                            className="flex flex-col sm:flex-row items-center justify-center gap-2 p-2.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 text-slate-700 hover:text-indigo-700 transition-all cursor-pointer shadow-2xs group"
                          >
                            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100 flex items-center justify-center shrink-0">
                              <Images className="w-3.5 h-3.5" />
                            </div>
                            <div className="text-center sm:text-left">
                              <span className="block text-xs font-bold">จากแกลลอรี่</span>
                              <span className="hidden sm:block text-[10px] text-slate-400">ไฟล์สโตร์ ({galleryImages.length})</span>
                            </div>
                          </button>
                        </div>

                        <p className="text-[10px] text-center text-slate-400">
                          จัดเก็บบนฐานข้อมูลระบบ (ระบบบีบอัดรูปอัตโนมัติฟรี ไม่เกิน 150 KB)
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 5. หน่วยนับ *, 6. จำนวนเริ่มต้น *, 7. จุดเตือนขั้นต่ำ (ลบ ราคา/หน่วย ออก) */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    หน่วยนับ <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={newItemUnit}
                    onChange={(e) => setNewItemUnit(e.target.value)}
                    placeholder="ชิ้น, อัน, หลอด, กล่อง"
                    required
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    จำนวนเริ่มต้น <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={newItemQuantity}
                    onChange={(e) => setNewItemQuantity(parseInt(e.target.value) || 0)}
                    required
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    จุดเตือนขั้นต่ำ
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={newItemMinQuantity}
                    onChange={(e) => setNewItemMinQuantity(parseInt(e.target.value) || 0)}
                    placeholder="5"
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ตำแหน่งจัดเก็บในคลัง <span className="text-slate-400 font-normal">(ไม่บังคับ)</span>
                </label>
                <input
                  type="text"
                  value={newItemLocation}
                  onChange={(e) => setNewItemLocation(e.target.value)}
                  placeholder="เช่น ตู้ A ชั้น 2, ชั้นวางหน้าห้องช่าง"
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddItemModalOpen(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs cursor-pointer"
                >
                  บันทึกรายการวัสดุ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* MODAL: จัดการหมวดหมู่วัสดุ (Manage Categories)       */}
      {/* ==================================================== */}
      {isCategoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-slate-100">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <FolderPlus className="w-5 h-5 text-indigo-600" />
                จัดการหมวดหมู่วัสดุและอะไหล่
              </h3>
              <button
                onClick={() => setIsCategoryModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-5">
              กำหนดหมวดหมู่งานซ่อม (เริ่มต้น: งานประปา, งานไฟฟ้า และเพิ่มหมวดหมู่ใหม่ได้ตามต้องการ)
            </p>

            {/* Quick add category input */}
            <div className="mb-4">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                เพิ่มหมวดหมู่ใหม่
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newCatInput}
                  onChange={(e) => setNewCatInput(e.target.value)}
                  placeholder="เช่น งานเครื่องปรับอากาศ, งานสี"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddCategory(newCatInput);
                    }
                  }}
                  className="flex-1 text-xs p-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => handleAddCategory(newCatInput)}
                  className="inline-flex items-center gap-1 px-4 py-2.5 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl cursor-pointer shadow-xs"
                >
                  <Plus className="w-4 h-4" /> เพิ่ม
                </button>
              </div>
            </div>

            {/* Categories List */}
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                รายการหมวดหมู่ทั้งหมดในระบบ ({allCategories.length})
              </label>
              <div className="max-h-60 overflow-y-auto space-y-1.5 p-2 rounded-2xl bg-slate-50 border border-slate-200/80">
                {allCategories.map((cat) => {
                  const isDefault = DEFAULT_INVENTORY_CATEGORIES.includes(cat);
                  const countInCat = items.filter((i) => i.category === cat).length;
                  const isEditingThis = editingCategoryOldName === cat;

                  return (
                    <div
                      key={cat}
                      className="p-2.5 rounded-xl bg-white border border-slate-200/80 text-xs transition-all hover:border-indigo-200"
                    >
                      {isEditingThis ? (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={editingCategoryNewName}
                            onChange={(e) => setEditingCategoryNewName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveEditCategory();
                              } else if (e.key === 'Escape') {
                                handleCancelEditCategory();
                              }
                            }}
                            autoFocus
                            className="flex-1 text-xs p-1.5 rounded-lg border border-indigo-400 bg-indigo-50/30 focus:ring-2 focus:ring-indigo-500 focus:outline-none font-medium"
                          />
                          <button
                            type="button"
                            onClick={handleSaveEditCategory}
                            disabled={isUpdatingCategory}
                            className="p-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 cursor-pointer shadow-2xs"
                            title="บันทึกการแก้ไข"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={handleCancelEditCategory}
                            disabled={isUpdatingCategory}
                            className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200 cursor-pointer"
                            title="ยกเลิก"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-2 min-w-0">
                            <Tag className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                            <span className="font-semibold text-slate-800 truncate">{cat}</span>
                            {isDefault && (
                              <span className="text-[10px] font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.2 rounded shrink-0">
                                เริ่มต้น
                              </span>
                            )}
                            <span className="text-[11px] text-slate-400 shrink-0">
                              ({countInCat} รายการ)
                            </span>
                          </div>

                          <div className="flex items-center gap-1 shrink-0 ml-2">
                            <button
                              type="button"
                              onClick={() => handleStartEditCategory(cat)}
                              className="text-slate-400 hover:text-indigo-600 p-1.5 rounded-lg hover:bg-indigo-50 transition-colors cursor-pointer"
                              title="แก้ไขชื่อหมวดหมู่นี้"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleOpenDeleteCategory(cat)}
                              className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors cursor-pointer"
                              title="ลบหมวดหมู่นี้"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end pt-4 mt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setIsCategoryModalOpen(false)}
                className="px-5 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* MODAL: Receive Stock Modal                           */}
      {/* ==================================================== */}
      {isReceiveModalOpen && selectedItemForAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100">
            <h3 className="text-base font-bold text-slate-900 mb-1 flex items-center gap-2">
              <PackagePlus className="w-5 h-5 text-indigo-600" />
              รับพัสดุเข้าคลัง
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              [{selectedItemForAction.itemCode}] {selectedItemForAction.name} (คงเหลือปัจจุบัน: {selectedItemForAction.quantity} {selectedItemForAction.unit})
            </p>

            <form onSubmit={handleSubmitReceive} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  จำนวนที่รับเข้า ({selectedItemForAction.unit}) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="1"
                  value={receiveQuantity}
                  onChange={(e) => setReceiveQuantity(parseInt(e.target.value) || 1)}
                  required
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  แหล่งที่มา / เลขที่ใบสั่งซื้อ / เหตุผล <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={receiveReason}
                  onChange={(e) => setReceiveReason(e.target.value)}
                  placeholder="เช่น ใบสั่งซื้อ PO-2026-015, ซื้อเพิ่มประจำงวด"
                  required
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsReceiveModalOpen(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-xl"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs"
                >
                  {isSubmitting ? 'กำลังบันทึก...' : 'บันทึกรับเข้าคลัง'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* MODAL: Adjust Stock Modal                            */}
      {/* ==================================================== */}
      {isAdjustModalOpen && selectedItemForAction && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-100">
            <h3 className="text-base font-bold text-slate-900 mb-1 flex items-center gap-2">
              <SlidersHorizontal className="w-5 h-5 text-amber-600" />
              ปรับปรุงยอดตรวจนับจริง
            </h3>
            <p className="text-xs text-slate-500 mb-4">
              [{selectedItemForAction.itemCode}] {selectedItemForAction.name} (ยอดในระบบปัจจุบัน: {selectedItemForAction.quantity} {selectedItemForAction.unit})
            </p>

            <form onSubmit={handleSubmitAdjust} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ยอดคงเหลือจริงที่ตรวจนับได้ ({selectedItemForAction.unit}) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="number"
                  min="0"
                  value={adjustNewQuantity}
                  onChange={(e) => setAdjustNewQuantity(parseInt(e.target.value) || 0)}
                  required
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  เหตุผลในการปรับยอด <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                  placeholder="เช่น ปรับลดยอดพัสดุชำรุดเสียหาย, ตรวจนับสต็อกประจำเดือน"
                  required
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsAdjustModalOpen(false)}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-xl"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 text-xs font-bold text-white bg-amber-600 hover:bg-amber-700 rounded-xl shadow-xs"
                >
                  {isSubmitting ? 'กำลังปรับยอด...' : 'ยืนยันปรับปรุงยอด'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* MODAL: แก้ไขข้อมูลและรูปภาพพัสดุ (Edit Inventory Item)*/}
      {/* ==================================================== */}
      {isEditItemModalOpen && editingItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                <Edit2 className="w-5 h-5 text-indigo-600" />
                แก้ไขข้อมูลและรูปภาพพัสดุ
              </h3>
              <button
                onClick={() => {
                  setIsEditItemModalOpen(false);
                  setEditingItem(null);
                }}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-5">
              แก้ไขรายละเอียด จุดเตือนขั้นต่ำ และจัดการรูปภาพในฐานข้อมูลระบบ
            </p>

            <form onSubmit={handleSubmitEditItem} className="space-y-4">
              {/* 1. หมวดหมู่งานซ่อม * */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  หมวดหมู่งานซ่อม <span className="text-rose-500">*</span>
                </label>
                <select
                  value={editItemCategory}
                  onChange={(e) => setEditItemCategory(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 bg-white focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                >
                  {allCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              {/* 2. รหัสพัสดุ * */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  รหัสพัสดุ <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={editItemCode}
                  onChange={(e) => setEditItemCode(e.target.value)}
                  required
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 font-mono uppercase focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              {/* 3. ชื่อวัสดุ / อะไหล่ * */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ชื่อวัสดุ / อะไหล่ <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={editItemName}
                  onChange={(e) => setEditItemName(e.target.value)}
                  required
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              {/* 4. รูปภาพวัสดุและอะไหล่ (จัดเก็บบน Cloud Firestore) ให้เลือกรูปภาพ หรือ ถ่ายรูป */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    รูปภาพวัสดุและอะไหล่ (จัดเก็บบนฐานข้อมูลระบบ)
                  </label>
                  <span className="text-[11px] text-indigo-600 font-medium">
                    เลือกรูปภาพ หรือ ถ่ายรูป
                  </span>
                </div>

                <input
                  ref={editImageFileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleEditImageFile}
                  className="hidden"
                />
                <input
                  ref={editCameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleEditImageFile}
                  className="hidden"
                />

                {editItemImage ? (
                  <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 space-y-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={editItemImage}
                        alt={editItemName}
                        className="w-20 h-20 rounded-xl object-cover border border-slate-200 shadow-2xs shrink-0"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          มีรูปภาพในระบบ
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          {editItemImageSizeKb ? `ขนาดใหม่ ${editItemImageSizeKb} KB` : 'จัดเก็บอยู่บนฐานข้อมูลระบบ'}
                        </div>
                        <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                          <button
                            type="button"
                            onClick={() => editImageFileInputRef.current?.click()}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg border border-indigo-200 transition-colors cursor-pointer"
                          >
                            <Upload className="w-3 h-3" /> เลือกรูปภาพใหม่
                          </button>
                          <button
                            type="button"
                            onClick={() => editCameraInputRef.current?.click()}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg border border-indigo-200 transition-colors cursor-pointer"
                          >
                            <Camera className="w-3 h-3" /> ถ่ายรูปใหม่
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setGalleryPickerSearch('');
                              setGalleryPickerTarget('edit');
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 px-2.5 py-1 rounded-lg border border-indigo-200 transition-colors cursor-pointer"
                          >
                            <Images className="w-3 h-3" /> เลือกจากแกลลอรี่
                          </button>
                          <button
                            type="button"
                            onClick={handleDeleteImageFromDatabase}
                            disabled={isDeletingItemImage}
                            className="inline-flex items-center gap-1 text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 rounded-lg border border-rose-200 transition-colors cursor-pointer disabled:opacity-60"
                          >
                            <Trash2 className="w-3 h-3" />
                            {isDeletingItemImage ? 'กำลังถอดรูปภาพ...' : 'ถอดรูปภาพออกจากรายการนี้'}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/80 p-4">
                    {isCompressingEditImage ? (
                      <div className="flex items-center justify-center gap-2 py-3 text-xs text-indigo-600 font-medium">
                        <span className="w-4 h-4 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
                        กำลังประมวลผลและบีบอัดรูปภาพ...
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <button
                            type="button"
                            onClick={() => editImageFileInputRef.current?.click()}
                            className="flex flex-col sm:flex-row items-center justify-center gap-2 p-2.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 text-slate-700 hover:text-indigo-700 transition-all cursor-pointer shadow-2xs group"
                          >
                            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100 flex items-center justify-center shrink-0">
                              <Upload className="w-3.5 h-3.5" />
                            </div>
                            <div className="text-center sm:text-left">
                              <span className="block text-xs font-bold">เลือกไฟล์ภาพ</span>
                              <span className="hidden sm:block text-[10px] text-slate-400">จากอุปกรณ์</span>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => editCameraInputRef.current?.click()}
                            className="flex flex-col sm:flex-row items-center justify-center gap-2 p-2.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 text-slate-700 hover:text-indigo-700 transition-all cursor-pointer shadow-2xs group"
                          >
                            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100 flex items-center justify-center shrink-0">
                              <Camera className="w-3.5 h-3.5" />
                            </div>
                            <div className="text-center sm:text-left">
                              <span className="block text-xs font-bold">ถ่ายรูป</span>
                              <span className="hidden sm:block text-[10px] text-slate-400">เปิดกล้องสด</span>
                            </div>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setGalleryPickerSearch('');
                              setGalleryPickerTarget('edit');
                            }}
                            className="flex flex-col sm:flex-row items-center justify-center gap-2 p-2.5 rounded-xl bg-white border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 text-slate-700 hover:text-indigo-700 transition-all cursor-pointer shadow-2xs group"
                          >
                            <div className="w-7 h-7 rounded-lg bg-indigo-50 text-indigo-600 group-hover:bg-indigo-100 flex items-center justify-center shrink-0">
                              <Images className="w-3.5 h-3.5" />
                            </div>
                            <div className="text-center sm:text-left">
                              <span className="block text-xs font-bold">จากแกลลอรี่</span>
                              <span className="hidden sm:block text-[10px] text-slate-400">ไฟล์สโตร์ ({galleryImages.length})</span>
                            </div>
                          </button>
                        </div>

                        <p className="text-[10px] text-center text-slate-400">
                          จัดเก็บบนฐานข้อมูลระบบ (ระบบบีบอัดภาพให้อัตโนมัติฟรี ไม่เกิน 150 KB)
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* 5. หน่วยนับ *, 6. จุดเตือนขั้นต่ำ (ลบ ราคา/หน่วย ออก) */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    หน่วยนับ <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={editItemUnit}
                    onChange={(e) => setEditItemUnit(e.target.value)}
                    required
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    จุดเตือนขั้นต่ำ
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={editItemMinQuantity}
                    onChange={(e) => setEditItemMinQuantity(parseInt(e.target.value) || 0)}
                    className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ตำแหน่งจัดเก็บในคลัง <span className="text-slate-400 font-normal">(ไม่บังคับ)</span>
                </label>
                <input
                  type="text"
                  value={editItemLocation}
                  onChange={(e) => setEditItemLocation(e.target.value)}
                  placeholder="เช่น ตู้ A ชั้น 2, ชั้นวางหน้าห้องช่าง"
                  className="w-full text-xs p-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditItemModalOpen(false);
                    setEditingItem(null);
                  }}
                  disabled={isSavingEditItem}
                  className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={isSavingEditItem}
                  className="px-5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow-xs cursor-pointer disabled:opacity-60"
                >
                  {isSavingEditItem ? 'กำลังบันทึกลงฐานข้อมูล...' : 'บันทึกการแก้ไข'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* MODAL: ดูรูปภาพขนาดใหญ่ (Preview Image Modal)         */}
      {/* ==================================================== */}
      {previewImageItem && previewImageItem.imageUrl && (
        <div
          onClick={() => setPreviewImageItem(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/80 backdrop-blur-xs no-print cursor-pointer animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-3xl max-w-lg w-full p-5 shadow-2xl border border-slate-100 cursor-default space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <span className="text-xs font-mono font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded-md">
                  {previewImageItem.itemCode}
                </span>
                <h3 className="text-base font-bold text-slate-900 mt-1">
                  {previewImageItem.name}
                </h3>
              </div>
              <button
                onClick={() => setPreviewImageItem(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl overflow-hidden bg-slate-100 border border-slate-200/80 max-h-[60vh] flex items-center justify-center">
              <img
                src={previewImageItem.imageUrl}
                alt={previewImageItem.name}
                className="w-full h-full object-contain max-h-[55vh]"
              />
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 pt-1">
              <div>
                หมวดหมู่: <span className="font-semibold text-slate-800">{previewImageItem.category}</span>
              </div>
              <div>
                คงเหลือ: <span className="font-bold text-indigo-700 text-sm">{previewImageItem.quantity} {previewImageItem.unit}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================== */}
      {/* MODAL: ยืนยันการลบหมวดหมู่ (Delete Category Modal)   */}
      {/* ==================================================== */}
      <ConfirmModal
        isOpen={isDeleteCategoryModalOpen}
        title="ยืนยันการลบหมวดหมู่วัสดุ"
        message={`คุณต้องการลบหมวดหมู่ "${categoryToDelete}" หรือไม่? หากมีรายการพัสดุในหมวดหมู่นี้ ระบบจะปรับเปลี่ยนหมวดหมู่ของพัสดุเป็น 'อื่นๆ' ในฐานข้อมูลระบบให้โดยอัตโนมัติ`}
        confirmText="ลบหมวดหมู่"
        cancelText="ยกเลิก"
        isDestructive={true}
        isLoading={isDeletingCategory}
        onConfirm={handleConfirmDeleteCategory}
        onClose={() => {
          setIsDeleteCategoryModalOpen(false);
          setCategoryToDelete(null);
        }}
      />

      {/* Delete Item Confirmation Modal */}
      <ConfirmModal
        isOpen={isDeleteModalOpen}
        title="ยืนยันการลบรายการวัสดุ"
        message={`คุณต้องการลบรายการพัสดุ "[${itemToDelete?.itemCode}] ${itemToDelete?.name}" ออกจากระบบใช่หรือไม่?`}
        confirmText="ลบรายการ"
        cancelText="ยกเลิก"
        isDestructive={true}
        isLoading={isDeletingItem}
        onConfirm={handleConfirmDeleteItem}
        onClose={() => {
          setIsDeleteModalOpen(false);
          setItemToDelete(null);
        }}
      />

      {/* Resident Self Withdraw Modal */}
      <ResidentWithdrawModal
        isOpen={isResidentWithdrawOpen}
        onClose={() => setIsResidentWithdrawOpen(false)}
        inventoryItems={items}
      />

      {/* Gallery Image Picker Modal (เลือกภาพจากไฟล์สโตร์) */}
      {galleryPickerTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs no-print">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl border border-slate-100 max-h-[88vh] flex flex-col">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 shrink-0">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Images className="w-5 h-5 text-indigo-600" />
                  เลือกรูปภาพจากแกลลอรี่ (ไฟล์สโตร์)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  เลือกรูปภาพที่มีอยู่ในฐานข้อมูลไฟล์สโตร์เพื่อเชื่อมโยงกับรายการวัสดุนี้
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGalleryPickerTarget(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-xl hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="py-3 shrink-0">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={galleryPickerSearch}
                  onChange={(e) => setGalleryPickerSearch(e.target.value)}
                  placeholder="ค้นหาตามชื่อไฟล์ภาพ..."
                  className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50/50"
                />
              </div>
            </div>

            <div className="flex-1 overflow-y-auto min-h-48">
              {galleryImages.filter((g) =>
                !galleryPickerSearch.trim() ||
                g.fileName.toLowerCase().includes(galleryPickerSearch.trim().toLowerCase())
              ).length === 0 ? (
                <div className="p-10 text-center text-xs text-slate-400">
                  ไม่พบรูปภาพในแกลลอรี่ไฟล์สโตร์
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pr-1">
                  {galleryImages
                    .filter(
                      (g) =>
                        !galleryPickerSearch.trim() ||
                        g.fileName.toLowerCase().includes(galleryPickerSearch.trim().toLowerCase())
                    )
                    .map((img) => {
                      const linkedCount = items.filter(
                        (it) => it.imageId === img.id || (!it.imageId && it.imageUrl === img.imageUrl)
                      ).length;

                      return (
                        <button
                          key={img.id}
                          type="button"
                          onClick={() => {
                            if (galleryPickerTarget === 'add') {
                              setNewItemImage(img.imageUrl);
                              setNewItemImageId(img.id);
                              setNewItemImageSizeKb(img.sizeKb);
                            } else {
                              setEditItemImage(img.imageUrl);
                              setEditItemImageId(img.id);
                              setEditItemImageSizeKb(img.sizeKb);
                            }
                            setGalleryPickerTarget(null);
                            showToast('success', 'เลือกรูปภาพจากแกลลอรี่แล้ว', img.fileName);
                          }}
                          className="text-left rounded-2xl border border-slate-200 hover:border-indigo-500 overflow-hidden bg-white hover:shadow-md transition-all cursor-pointer group"
                        >
                          <div className="aspect-video bg-slate-100 relative overflow-hidden">
                            <img
                              src={img.imageUrl}
                              alt={img.fileName}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                            <span className="absolute top-1.5 right-1.5 px-1.5 py-0.5 rounded bg-slate-900/70 text-white text-[10px] font-mono">
                              {img.sizeKb} KB
                            </span>
                          </div>
                          <div className="p-2.5">
                            <div className="text-xs font-bold text-slate-800 truncate">{img.fileName}</div>
                            <div className="text-[10px] text-slate-500 mt-0.5">
                              {linkedCount > 0 ? `ผูกอยู่ ${linkedCount} วัสดุ` : 'ยังไม่ได้ผูกข้อมูล'}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                </div>
              )}
            </div>

            <div className="pt-3 mt-2 border-t border-slate-100 flex justify-end shrink-0">
              <button
                type="button"
                onClick={() => setGalleryPickerTarget(null)}
                className="px-4 py-2 text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
