/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export type UserRole = 'admin' | 'staff' | 'resident';

export interface UserProfile {
  uid: string;
  displayName: string; // ชื่อ - นามสกุลจริง *
  role: UserRole; // ระดับสิทธิ์ (บทบาท) *
  propertyIds: string[]; // หอพักที่อนุญาตให้เข้าถึง *
  phone?: string; // เบอร์โทรศัพท์ติดต่อ
  password?: string; // รหัสผ่านสำหรับเข้าสู่ระบบบัญชีผู้ใช้งาน
  isActive: boolean; // สถานะการใช้งาน
  username?: string; // ชื่อผู้ใช้ (สำหรับระบบหลัก เช่น admin)
  email?: string;
  roomId?: string;
  building?: string;
  floor?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface BuildingRoomConfig {
  name: string;
  floors: number[];
  rooms: string[];
}

export interface Property {
  id: string;
  code: string; // รหัสหอพัก (เช่น PK-01)
  name: string; // ชื่อหอพัก
  residentSelfWithdrawEnabled?: boolean; // สิทธิ์เบิกของใช้สำหรับผู้พักอาศัย
  isActive?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface RepairCategory {
  id: string;
  name: string;
  isDefault?: boolean;
  sortOrder?: number;
  createdAt?: string;
  updatedAt?: string;
}

export type TicketCategory =
  | 'electrical' // ระบบไฟฟ้า
  | 'plumbing' // ระบบประปา/สุขภัณฑ์
  | 'aircon' // เครื่องปรับอากาศ
  | 'furniture' // เฟอร์นิเจอร์/ประตูหน้าต่าง
  | 'appliance' // เครื่องใช้ไฟฟ้าส่วนกลาง
  | 'structural' // โครงสร้าง/ผนัง/ฝ้าเพดาน
  | 'sanitary' // ความสะอาด/ขยะ
  | 'other' // อื่นๆ
  | string;

export type TicketStatus =
  | 'pending' // รอรับงาน
  | 'accepted' // รับงานแล้ว
  | 'in_progress' // กำลังดำเนินการ
  | 'waiting_parts' // รอวัสดุ/อะไหล่
  | 'external_contractor' // ส่งช่างภายนอก
  | 'completed' // ซ่อมเสร็จแล้ว
  | 'cancelled'; // ยกเลิก

export interface MaterialUsed {
  itemId: string;
  itemCode: string;
  itemName: string;
  quantity: number;
  unit: string;
  withdrawnAt: string;
  withdrawnByName: string;
}

export interface ExternalContractorDetail {
  contractorName: string;
  detail: string;
  reason: string;
  sentDate: string;
  cost: number;
  outcome?: string;
  contactPhone?: string;
  updatedAt: string;
}

export interface WorkOrder {
  id: string; // Ticket code, e.g. MC-202610-0001
  docId: string; // Firestore document ID
  propertyId: string;
  building: string;
  floor: string;
  room: string;
  requesterUid: string;
  requesterName: string;
  requesterPhone: string;
  title: string;
  category: TicketCategory;
  description: string;
  images: string[]; // Max 2 base64 data URLs compressed to <= 150KB each
  status: TicketStatus;
  technicianUid?: string;
  technicianName?: string;
  inspectionNotes?: string;
  actionTaken?: string;
  materialsUsed: MaterialUsed[];
  externalContractor?: ExternalContractorDetail;
  closedAt?: string;
  closedByUid?: string;
  closedByName?: string;
  createdAt: string; // ISO 8601 string or timestamp
  updatedAt: string;
  expiresAt?: string; // Estimated expiration date (createdAt + 365 days)
}

export interface WorkOrderEvent {
  id: string;
  ticketId: string;
  status: TicketStatus;
  note: string;
  performedByUid: string;
  performedByName: string;
  timestamp: string;
}

export interface InventoryItem {
  id: string;
  propertyId: string;
  itemCode: string;
  name: string;
  category: string;
  unit: string;
  quantity: number;
  minQuantity: number;
  location: string;
  isActive: boolean;
  imageUrl?: string; // Compressed base64 data URL (<=150KB) stored in Firestore
  imageId?: string; // Reference to galleryImages document ID in Firestore File Store
  createdAt: string;
  updatedAt: string;
}

export interface GalleryImage {
  id: string;
  imageUrl: string;
  fileName: string;
  sizeKb: number;
  uploadedByUid: string;
  uploadedByName: string;
  createdAt: string;
  updatedAt: string;
}

export type InventoryTransactionType =
  | 'receive' // รับเข้าคลัง
  | 'withdraw_work_order' // ช่างเบิกใช้ในใบงาน
  | 'withdraw_general' // เบิกวัสดุนอกเหนือจากงานซ่อม
  | 'withdraw_resident' // ผู้พักอาศัยเบิกไม่มีใบงาน
  | 'return' // คืนวัสดุ
  | 'adjustment'; // ปรับปรุงยอดตรวจนับ

export interface InventoryTransaction {
  id: string;
  propertyId: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  type: InventoryTransactionType;
  quantity: number;
  previousQuantity: number;
  newQuantity: number;
  ticketId: string | null;
  reason: string;
  requesterUid?: string;
  requesterName?: string;
  requesterRoom?: string;
  performedByUid: string;
  performedByName: string;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  propertyId: string;
  action: string;
  targetType: string;
  targetId: string;
  details: string;
  performedByUid: string;
  performedByName: string;
  timestamp: string;
}

export interface FirebaseConfigState {
  apiKey: string;
  authDomain: string;
  projectId: string;
  firestoreDatabaseId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
}

