/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  addDoc,
  getDocFromServer,
  getDocsFromServer,
  deleteField,
  Timestamp,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import {
  checkAndReportFirestoreError,
  checkDatabaseConnectivity,
  reportSystemIssue,
} from './systemStatus';
import {
  WorkOrder,
  InventoryItem,
  InventoryTransaction,
  Property,
  UserProfile,
  UserRole,
  TicketStatus,
  AuditLog,
  RepairCategory,
  GalleryImage,
} from '../types';

// ============================================================================
// Standard Error Handling (Firebase Skill Standard)
// ============================================================================
export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  checkAndReportFirestoreError(error);
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: null,
      email: null,
      emailVerified: null,
      isAnonymous: null,
      tenantId: null,
      providerInfo: [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

// ============================================================================
// Validate Connection to Firestore
// ============================================================================
export async function testConnection(): Promise<boolean> {
  const status = await checkDatabaseConnectivity();
  return status === 'online';
}

// ============================================================================
// Base System Constants (No Hardcoded Credentials - DB Only)
// ============================================================================
export const PRIMARY_ADMIN_UID = 'user-admin-primary';

// Role hierarchy rank from lowest to highest:
// 1. resident = ผู้ใช้งาน (ระดับสิทธิ์น้อยสุด)
// 2. staff = ช่างซ่อม / เจ้าหน้าที่ (ระดับสิทธิ์กลาง)
// 3. admin = ผู้ดูแลระบบ (ระดับสิทธิ์มากสุด)
export const ROLE_RANK_ASC: Record<UserRole, number> = {
  resident: 1,
  staff: 2,
  admin: 3,
};

export function sortUsersByRoleAndProperty(
  users: UserProfile[],
  properties: Property[]
): UserProfile[] {
  return [...users].sort((a, b) => {
    // 1. ระดับสิทธิ์ (บทบาท) เรียงจากน้อยไปหามาก: resident (1) -> staff (2) -> admin (3)
    const rankA = ROLE_RANK_ASC[a.role] ?? 99;
    const rankB = ROLE_RANK_ASC[b.role] ?? 99;
    if (rankA !== rankB) {
      return rankA - rankB;
    }

    // 2. หอพักที่อนุญาตให้เข้าถึง เรียงจากน้อยไปหามาก
    // (นับจำนวนหอพักที่เข้าถึงได้จากน้อยไปหามาก และเรียงตามรหัสหอพัก)
    const countA = a.role === 'admin' || a.role === 'staff' ? 999 : (a.propertyIds?.length || 0);
    const countB = b.role === 'admin' || b.role === 'staff' ? 999 : (b.propertyIds?.length || 0);

    if (countA !== countB) {
      return countA - countB;
    }

    const propNamesA = properties
      .filter((p) => a.propertyIds?.includes(p.id))
      .map((p) => p.code || p.name)
      .sort()
      .join(', ');
    const propNamesB = properties
      .filter((p) => b.propertyIds?.includes(p.id))
      .map((p) => p.code || p.name)
      .sort()
      .join(', ');

    const propComp = propNamesA.localeCompare(propNamesB, 'th');
    if (propComp !== 0) {
      return propComp;
    }

    // 3. ชื่อ - นามสกุล เรียง ก-ฮ
    return (a.displayName || '').localeCompare(b.displayName || '', 'th');
  });
}

export const DEFAULT_REPAIR_CATEGORIES: RepairCategory[] = [
  { id: 'plumbing', name: 'ระบบประปา / สุขภัณฑ์ / ท่อตัน', isDefault: true, sortOrder: 0 },
  { id: 'electrical', name: 'ระบบไฟฟ้า / หลอดไฟ / สวิตช์', isDefault: true, sortOrder: 1 },
  { id: 'aircon', name: 'เครื่องปรับอากาศ / แอร์', isDefault: true, sortOrder: 2 },
  { id: 'furniture', name: 'เฟอร์นิเจอร์ / ประตู / ลูกบิด / หน้าต่าง', isDefault: true, sortOrder: 3 },
  { id: 'appliance', name: 'เครื่องใช้ไฟฟ้าส่วนกลาง', isDefault: true, sortOrder: 4 },
  { id: 'structural', name: 'โครงสร้าง / ผนัง / ฝ้าเพดาน / หลังคา', isDefault: true, sortOrder: 5 },
  { id: 'sanitary', name: 'ความสะอาด / ขยะ / สิ่งแวดล้อม', isDefault: true, sortOrder: 6 },
  { id: 'other', name: 'อื่นๆ', isDefault: true, sortOrder: 7 },
];

export const DEFAULT_INVENTORY_CATEGORIES = ['งานประปา', 'งานไฟฟ้า', 'งานเครื่องปรับอากาศ', 'งานเฟอร์นิเจอร์', 'งานสีและโครงสร้าง', 'งานสุขภัณฑ์'];

// In-memory cache for fast sync
let cachedRepairCategories: RepairCategory[] = [...DEFAULT_REPAIR_CATEGORIES];
let cachedInventoryCategories: string[] = [...DEFAULT_INVENTORY_CATEGORIES];

export function generateTicketCode(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const randomSuffix = Math.floor(1000 + Math.random() * 9000);
  return `MC-${year}${month}-${randomSuffix}`;
}

export function normalizeTimestampValue(val: unknown): string {
  if (!val) return '';
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof (val as { toDate?: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return String(val);
}

export function normalizeDocTimestamps<T extends Record<string, any>>(data: T): T {
  const copy: Record<string, any> = { ...data };
  for (const key of ['createdAt', 'updatedAt', 'closedAt', 'timestamp', 'expiresAt']) {
    if (copy[key] !== undefined && copy[key] !== null) {
      copy[key] = normalizeTimestampValue(copy[key]);
    }
  }
  return copy as T;
}

export function cleanForFirestore<T>(input: T): T {
  if (input === null || input === undefined) {
    return input;
  }
  if (Array.isArray(input)) {
    return input.map((item) => cleanForFirestore(item)) as unknown as T;
  }
  if (typeof input === 'object') {
    if (
      input instanceof Date ||
      (input as any)._methodName ||
      typeof (input as any).isEqual === 'function' ||
      (input.constructor && input.constructor.name === 'FieldValue')
    ) {
      return input;
    }
    const output: Record<string, any> = {};
    for (const [key, val] of Object.entries(input)) {
      if (val !== undefined) {
        output[key] = cleanForFirestore(val);
      }
    }
    return output as T;
  }
  return input;
}

export async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  let timer: any;
  const timeoutPromise = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), timeoutMs);
  });
  try {
    const res = await Promise.race([promise, timeoutPromise]);
    clearTimeout(timer);
    return res;
  } catch (err) {
    clearTimeout(timer);
    return fallback;
  }
}

// Compatibility helper for authContext
export function getStoredUsers(): UserProfile[] {
  return [];
}

export function saveStoredUsers(_users: UserProfile[]): void {
  // Stored directly in Firestore
}

export function getStoredProperties(): Property[] {
  return [];
}

export function saveStoredProperties(_props: Property[]): void {
  // Stored directly in Firestore
}

// ============================================================================
// Properties Service (Direct Firebase Cloud Firestore)
// ============================================================================

export async function fetchProperties(userProfile?: UserProfile | null): Promise<Property[]> {
  if (!db) {
    return [];
  }
  if (userProfile && userProfile.isActive === false) {
    return [];
  }
  const colPath = 'properties';
  const filterValidProp = (p: Property) =>
    p.id !== 'prop-main-01' &&
    p.code !== 'DORM-01' &&
    !p.name?.includes('หอพักหลัก') &&
    !p.name?.includes('Main Dormitory') &&
    p.id !== 'prop-chula-01' &&
    p.id !== 'prop-silom-02';

  try {
    if (userProfile?.role === 'resident') {
      const assignedIds = Array.from(new Set((userProfile.propertyIds || []).filter(Boolean)));
      if (assignedIds.length === 0) return [];
      const snaps = await Promise.all(
        assignedIds.map((pid) =>
          withTimeout(getDoc(doc(db!, colPath, pid)), 4000, null).catch(() => null)
        )
      );
      return snaps
        .filter((s): s is NonNullable<typeof s> => Boolean(s && s.exists()))
        .map((d) => normalizeDocTimestamps({ ...d.data(), id: d.id } as Property))
        .filter(filterValidProp);
    }

    const colRef = collection(db, colPath);
    const snapshot = await withTimeout(getDocs(colRef), 5000, null);
    if (snapshot && !snapshot.empty) {
      const remoteProps = snapshot.docs.map((d) =>
        normalizeDocTimestamps({ ...d.data(), id: d.id } as Property)
      );
      return remoteProps.filter(filterValidProp);
    }

    return [];
  } catch (err) {
    console.error('Failed to fetch properties from database:', err);
    checkAndReportFirestoreError(err);
    return [];
  }
}

export async function saveProperty(property: Property, isNew = false): Promise<void> {
  if (!db) return;
  const docPath = `properties/${property.id}`;
  try {
    const docRef = doc(db, 'properties', property.id);
    if (isNew) {
      await setDoc(
        docRef,
        cleanForFirestore({
          id: property.id,
          code: property.code,
          name: property.name,
          residentSelfWithdrawEnabled: Boolean(property.residentSelfWithdrawEnabled),
          isActive: property.isActive !== false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    } else {
      await updateDoc(
        docRef,
        cleanForFirestore({
          code: property.code,
          name: property.name,
          residentSelfWithdrawEnabled: Boolean(property.residentSelfWithdrawEnabled),
          isActive: property.isActive !== false,
          updatedAt: serverTimestamp(),
        })
      );
    }
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, docPath);
  }
}

export async function deleteProperty(propertyId: string): Promise<void> {
  if (!db) return;
  const docPath = `properties/${propertyId}`;
  try {
    const docRef = doc(db, 'properties', propertyId);
    await deleteDoc(docRef);
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, docPath);
  }
}

// ============================================================================
// Users Service (Direct Database Only - No Hardcoded Credential Fallbacks)
// ============================================================================

export async function fetchUserProfileFromServer(uid: string): Promise<UserProfile | null> {
  if (!db) {
    reportSystemIssue('offline', 'ไม่พบการเชื่อมต่อฐานข้อมูลในระบบ');
    throw new Error('ไม่สามารถเชื่อมต่อฐานข้อมูลระบบได้');
  }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    reportSystemIssue('offline', 'อุปกรณ์ไม่ได้เชื่อมต่ออินเทอร์เน็ต');
    throw new Error('ระบบอยู่ในสถานะออฟไลน์');
  }

  try {
    const docRef = doc(db, 'users', uid);
    const snap = await Promise.race([
      getDocFromServer(docRef),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('client is offline (server read timeout)')), 7000)
      ),
    ]);

    if (!snap.exists()) {
      return null;
    }

    return normalizeDocTimestamps({ ...snap.data(), uid: snap.id } as UserProfile);
  } catch (err) {
    const issue = checkAndReportFirestoreError(err);
    if (issue === 'quota_exceeded') {
      throw new Error('โควต้าการใช้งานฐานข้อมูลประจำวันเต็มแล้ว');
    }
    if (issue === 'offline') {
      throw new Error('ไม่สามารถเชื่อมต่อฐานข้อมูลระบบได้ (Offline)');
    }
    throw err;
  }
}

export async function fetchUsersList(propertyId?: string): Promise<UserProfile[]> {
  if (!db) {
    reportSystemIssue('offline', 'ไม่พบการเชื่อมต่อฐานข้อมูลในระบบ');
    return [];
  }
  const colPath = 'users';
  try {
    const colRef = collection(db, colPath);
    const snap = await Promise.race([
      getDocsFromServer(colRef),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('client is offline (server list timeout)')), 7000)
      ),
    ]);

    let remoteUsers: UserProfile[] = [];
    if (snap && !snap.empty) {
      remoteUsers = snap.docs.map((d) =>
        normalizeDocTimestamps({ ...d.data(), uid: d.id } as UserProfile)
      );
    }

    if (propertyId) {
      remoteUsers = remoteUsers.filter((u) => u.propertyIds?.includes(propertyId));
    }
    return remoteUsers;
  } catch (err) {
    console.error('Failed to fetch users list from database:', err);
    checkAndReportFirestoreError(err);
    return [];
  }
}

export function subscribeUsersList(
  callback: (users: UserProfile[]) => void,
  onError?: (error: unknown) => void
): () => void {
  if (!db) {
    reportSystemIssue('offline', 'ไม่พบการเชื่อมต่อฐานข้อมูลในระบบ');
    callback([]);
    onError?.(new Error('Database not configured'));
    return () => {};
  }
  const colPath = 'users';
  try {
    const colRef = collection(db, colPath);
    const unsubscribe = onSnapshot(
      colRef,
      (snapshot) => {
        const list = snapshot.docs.map((d) =>
          normalizeDocTimestamps({ ...d.data(), uid: d.id } as UserProfile)
        );
        callback(list);
      },
      (error) => {
        console.warn('Users snapshot warning:', error);
        checkAndReportFirestoreError(error);
        callback([]);
        onError?.(error);
      }
    );
    return unsubscribe;
  } catch (err) {
    console.error('Failed to subscribe users list from database:', err);
    checkAndReportFirestoreError(err);
    callback([]);
    onError?.(err);
    return () => {};
  }
}

export async function createUserProfile(
  user: Omit<UserProfile, 'createdAt' | 'updatedAt'>
): Promise<void> {
  if (!db) return;
  const docPath = `users/${user.uid}`;
  try {
    const docRef = doc(db, 'users', user.uid);
    const cleanEmail = (user.email || '').trim().toLowerCase();
    const cleanPayload = cleanForFirestore({
      uid: user.uid,
      displayName: user.displayName.trim(),
      role: user.role,
      propertyIds: user.propertyIds || [],
      phone: user.phone?.trim() || '',
      isActive: user.isActive !== false,
      ...(user.password !== undefined && user.password !== '' ? { password: user.password } : {}),
      ...(cleanEmail ? { email: cleanEmail } : {}),
      ...(user.username ? { username: user.username } : {}),
      ...(user.building ? { building: user.building } : {}),
      ...(user.floor ? { floor: user.floor } : {}),
      ...(user.roomId ? { roomId: user.roomId } : {}),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(docRef, cleanPayload);
  } catch (e) {
    handleFirestoreError(e, OperationType.CREATE, docPath);
  }
}

export async function saveUserProfile(user: UserProfile): Promise<void> {
  if (!db) return;
  const docPath = `users/${user.uid}`;
  try {
    const docRef = doc(db, 'users', user.uid);
    const existingSnap = await getDoc(docRef);
    if (!existingSnap.exists()) {
      await createUserProfile(user);
    } else {
      await updateUserProfile(user.uid, {
        displayName: user.displayName,
        role: user.role,
        propertyIds: user.propertyIds,
        phone: user.phone || '',
        isActive: user.isActive !== false,
        ...(user.password && user.password.trim() !== '' ? { password: user.password.trim() } : {}),
        ...(user.email ? { email: user.email.trim().toLowerCase() } : {}),
      });
    }
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, docPath);
  }
}

export async function updateUserProfile(uid: string, updates: Partial<UserProfile>): Promise<void> {
  if (!db) return;
  const docPath = `users/${uid}`;
  try {
    const docRef = doc(db, 'users', uid);
    const { uid: _u, createdAt: _c, ...safeUpdates } = updates;
    if (safeUpdates.password !== undefined && safeUpdates.password.trim() === '') {
      delete safeUpdates.password;
    }
    const dataToUpdate = cleanForFirestore({
      ...safeUpdates,
      ...(safeUpdates.displayName ? { displayName: safeUpdates.displayName.trim() } : {}),
      ...(safeUpdates.email ? { email: safeUpdates.email.trim().toLowerCase() } : {}),
      updatedAt: serverTimestamp(),
    });
    await updateDoc(docRef, dataToUpdate);
  } catch (e) {
    handleFirestoreError(e, OperationType.UPDATE, docPath);
  }
}

export async function deleteUserProfile(uid: string): Promise<void> {
  if (!db) return;
  const docPath = `users/${uid}`;
  try {
    const docRef = doc(db, 'users', uid);
    await deleteDoc(docRef);
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, docPath);
  }
}

// ============================================================================
// Work Orders Service (Real-time Firebase Cloud Firestore)
// ============================================================================

export function subscribeWorkOrders(
  propertyId: string,
  user: UserProfile | null,
  callback: (orders: WorkOrder[]) => void
): () => void {
  if (!db || !user) {
    callback([]);
    return () => {};
  }

  const isStaffOrAdmin = user.role === 'admin' || user.role === 'staff';
  if (!isStaffOrAdmin && (!propertyId || propertyId === 'all')) {
    callback([]);
    return () => {};
  }

  const colPath = 'workOrders';
  try {
    const colRef = collection(db, colPath);
    let q;

    if (user.role === 'resident') {
      q = query(
        colRef,
        where('propertyId', '==', propertyId),
        where('requesterUid', '==', user.uid)
      );
    } else if (!propertyId || propertyId === 'all') {
      q = query(colRef);
    } else {
      q = query(colRef, where('propertyId', '==', propertyId));
    }

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const orders = snapshot.docs.map((d) =>
          normalizeDocTimestamps({ ...d.data(), docId: d.id } as WorkOrder)
        );
        orders.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        callback(orders);
      },
      (error) => {
        console.error('WorkOrders snapshot error:', error);
        checkAndReportFirestoreError(error);
        callback([]);
      }
    );

    return unsubscribe;
  } catch (err) {
    console.error('Failed to setup WorkOrders snapshot:', err);
    checkAndReportFirestoreError(err);
    callback([]);
    return () => {};
  }
}

export function subscribeWorkOrderById(
  workOrderId: string,
  callback: (order: WorkOrder | null) => void
): () => void {
  if (!db || !workOrderId) {
    callback(null);
    return () => {};
  }

  try {
    const docRef = doc(db, 'workOrders', workOrderId);
    const unsubscribe = onSnapshot(
      docRef,
      (snapshot) => {
        if (snapshot.exists()) {
          callback(
            normalizeDocTimestamps({ ...snapshot.data(), docId: snapshot.id } as WorkOrder)
          );
        } else {
          callback(null);
        }
      },
      (error) => {
        console.error('WorkOrder detail snapshot error:', error);
        checkAndReportFirestoreError(error);
        callback(null);
      }
    );
    return unsubscribe;
  } catch (err) {
    console.error('Failed to setup WorkOrder detail snapshot:', err);
    checkAndReportFirestoreError(err);
    callback(null);
    return () => {};
  }
}

export async function createWorkOrder(
  data: Omit<WorkOrder, 'docId' | 'id' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  if (!db) {
    throw new Error('ไม่สามารถเชื่อมต่อฐานข้อมูลระบบได้');
  }

  const ticketId = generateTicketCode();
  const now = new Date();
  const createdAt = now.toISOString();
  const expiresDate = new Date(now.getTime() + 365 * 24 * 60 * 60 * 1000);
  const expiresAt = expiresDate.toISOString();

  const fullOrder: WorkOrder = {
    ...data,
    id: ticketId,
    docId: ticketId,
    status: 'pending',
    materialsUsed: [],
    createdAt,
    updatedAt: createdAt,
    expiresAt,
  };

  const docPath = `workOrders/${ticketId}`;
  try {
    const docRef = doc(db, 'workOrders', ticketId);
    await setDoc(
      docRef,
      cleanForFirestore({
        ...fullOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    const eventRef = collection(db, 'workOrders', ticketId, 'events');
    await addDoc(
      eventRef,
      cleanForFirestore({
        ticketId,
        status: 'pending',
        note: 'สร้างใบแจ้งซ่อมเข้าระบบ',
        performedByUid: data.requesterUid,
        performedByName: data.requesterName,
        timestamp: serverTimestamp(),
      })
    );

    return ticketId;
  } catch (e) {
    handleFirestoreError(e, OperationType.WRITE, docPath);
    return ticketId;
  }
}

export async function updateWorkOrderStatus(
  workOrder: WorkOrder,
  newStatus: TicketStatus,
  note: string,
  user: UserProfile,
  extraUpdates: Partial<WorkOrder> = {}
): Promise<void> {
  if (!db) {
    throw new Error('ไม่สามารถเชื่อมต่อฐานข้อมูลระบบได้');
  }

  const docPath = `workOrders/${workOrder.id}`;
  try {
    const docRef = doc(db, 'workOrders', workOrder.id);
    const { closedAt: _closedAt, closedByUid, closedByName, ...restUpdates } = extraUpdates;

    const statusFields =
      newStatus === 'completed'
        ? {
            closedAt: serverTimestamp(),
            closedByUid: closedByUid || workOrder.closedByUid || user.uid,
            closedByName: closedByName || workOrder.closedByName || user.displayName,
          }
        : workOrder.closedAt || workOrder.closedByUid || workOrder.closedByName
        ? {
            closedAt: deleteField(),
            closedByUid: deleteField(),
            closedByName: deleteField(),
          }
        : {};

    await updateDoc(
      docRef,
      cleanForFirestore({
        ...restUpdates,
        ...statusFields,
        status: newStatus,
        updatedAt: serverTimestamp(),
      })
    );

    const eventRef = collection(db, 'workOrders', workOrder.id, 'events');
    await addDoc(
      eventRef,
      cleanForFirestore({
        ticketId: workOrder.id,
        status: newStatus,
        note: note.trim() || `เปลี่ยนสถานะใบงานเป็น ${newStatus}`,
        performedByUid: user.uid,
        performedByName: user.displayName,
        timestamp: serverTimestamp(),
      })
    );
  } catch (e) {
    handleFirestoreError(e, OperationType.UPDATE, docPath);
  }
}

export async function deleteWorkOrder(
  workOrder: WorkOrder,
  user: UserProfile
): Promise<void> {
  if (!db) {
    throw new Error('ไม่สามารถเชื่อมต่อฐานข้อมูลระบบได้');
  }
  if (user.role !== 'admin' && user.role !== 'staff') {
    throw new Error('เฉพาะผู้ดูแลระบบและเจ้าหน้าที่เท่านั้นที่มีสิทธิ์ลบใบแจ้งซ่อม');
  }

  const docPath = `workOrders/${workOrder.id}`;
  try {
    // Delete subcollection events first so no orphaned event documents remain
    try {
      const eventsSnap = await getDocs(collection(db, 'workOrders', workOrder.id, 'events'));
      if (!eventsSnap.empty) {
        await Promise.all(eventsSnap.docs.map((d) => deleteDoc(d.ref)));
      }
    } catch (evErr) {
      console.warn('Could not clean up work order events:', evErr);
    }

    await deleteDoc(doc(db, 'workOrders', workOrder.id));

    await createAuditLog({
      propertyId: workOrder.propertyId,
      action: 'delete_work_order',
      targetType: 'workOrder',
      targetId: workOrder.id,
      details: `ลบใบแจ้งซ่อม ${workOrder.id} (ห้อง ${workOrder.room}: ${workOrder.description || workOrder.title})`,
      performedByUid: user.uid,
      performedByName: user.displayName,
    });
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, docPath);
  }
}

// ============================================================================
// Inventory Service (Direct Firebase Cloud Firestore with Atomic Transactions)
// ============================================================================

export function subscribeInventory(
  propertyId: string,
  callback: (items: InventoryItem[]) => void
): () => void {
  if (!db || !propertyId) {
    callback([]);
    return () => {};
  }

  const colPath = 'inventoryItems';
  try {
    const colRef = collection(db, colPath);
    const q =
      propertyId === 'all'
        ? query(colRef)
        : query(colRef, where('propertyId', '==', propertyId));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const items = snapshot.docs.map((d) =>
          normalizeDocTimestamps({ ...d.data(), id: d.id } as InventoryItem)
        );
        items.sort((a, b) => (a.itemCode || '').localeCompare(b.itemCode || '', 'th'));
        callback(items);
      },
      (error) => {
        console.error('Inventory snapshot error:', error);
        checkAndReportFirestoreError(error);
        callback([]);
      }
    );

    return unsubscribe;
  } catch (err) {
    console.error('Failed to setup inventory snapshot:', err);
    checkAndReportFirestoreError(err);
    callback([]);
    return () => {};
  }
}

export interface WithdrawItemRequest {
  itemId: string;
  quantity: number;
}

export async function withdrawMultipleInventoryItemsAtomic(params: {
  propertyId: string;
  items: WithdrawItemRequest[];
  ticketId: string | null;
  workOrder?: WorkOrder | null;
  reason: string;
  type: 'withdraw_work_order' | 'withdraw_general' | 'withdraw_resident';
  requesterUid?: string;
  requesterName?: string;
  requesterRoom?: string;
  user: UserProfile;
}): Promise<Array<{ itemId: string; itemCode: string; itemName: string; quantity: number; unit: string }>> {
  const {
    propertyId,
    items,
    ticketId,
    workOrder,
    reason,
    type,
    requesterUid,
    requesterName,
    requesterRoom,
    user,
  } = params;

  if (!db) {
    throw new Error('ไม่สามารถเชื่อมต่อฐานข้อมูลระบบได้');
  }

  // Merge duplicate itemId entries if any
  const mergedMap = new Map<string, number>();
  for (const entry of items) {
    if (!entry.itemId || entry.quantity <= 0) {
      throw new Error('จำนวนที่เบิกต้องมากกว่า 0');
    }
    mergedMap.set(entry.itemId, (mergedMap.get(entry.itemId) || 0) + entry.quantity);
  }

  const mergedItems = Array.from(mergedMap.entries()).map(([itemId, quantity]) => ({
    itemId,
    quantity,
  }));

  if (mergedItems.length === 0) {
    throw new Error('กรุณาเลือกรายการพัสดุอย่างน้อย 1 รายการ');
  }

  const firestore = db;
  const txColRef = collection(firestore, 'inventoryTransactions');
  const withdrawnSummary: Array<{
    itemId: string;
    itemCode: string;
    itemName: string;
    quantity: number;
    unit: string;
  }> = [];

  try {
    await runTransaction(firestore, async (transaction) => {
    // 1. ALL READS FIRST (Firestore transaction requirement)
    const itemRefs = mergedItems.map((entry) => doc(firestore, 'inventoryItems', entry.itemId));
    const itemSnapshots = await Promise.all(itemRefs.map((ref) => transaction.get(ref)));

    const woDocRef = ticketId && workOrder ? doc(firestore, 'workOrders', workOrder.id) : null;
    const woSnap = woDocRef ? await transaction.get(woDocRef) : null;

    // 2. VALIDATIONS
    const preparedItems: Array<{
      ref: ReturnType<typeof doc>;
      data: InventoryItem;
      quantity: number;
      previousQuantity: number;
      newQuantity: number;
    }> = [];

    for (let i = 0; i < mergedItems.length; i++) {
      const entry = mergedItems[i];
      const snap = itemSnapshots[i];
      if (!snap.exists()) {
        throw new Error('ไม่พบข้อมูลวัสดุบางรายการในฐานข้อมูลระบบ');
      }

      const itemData = snap.data() as InventoryItem;
      if (itemData.quantity < entry.quantity) {
        throw new Error(
          `สต็อก "${itemData.name}" ไม่เพียงพอ! คงเหลือเพียง ${itemData.quantity} ${itemData.unit} (ต้องการเบิก ${entry.quantity})`
        );
      }

      preparedItems.push({
        ref: itemRefs[i],
        data: itemData,
        quantity: entry.quantity,
        previousQuantity: itemData.quantity,
        newQuantity: itemData.quantity - entry.quantity,
      });
    }

    if (woDocRef && (!woSnap || !woSnap.exists())) {
      throw new Error('ไม่พบใบแจ้งซ่อมนี้ในระบบ');
    }

    // 3. ALL WRITES
    const nowIso = new Date().toISOString();
    const newMaterialEntries = preparedItems.map((p) => ({
      itemId: p.data.id || p.ref.id,
      itemCode: p.data.itemCode,
      itemName: p.data.name,
      quantity: p.quantity,
      unit: p.data.unit,
      withdrawnAt: nowIso,
      withdrawnByName: user.displayName,
    }));

    for (const p of preparedItems) {
      const itemId = p.data.id || p.ref.id;
      const txDocRef = doc(txColRef);

      transaction.update(p.ref, {
        quantity: p.newQuantity,
        updatedAt: serverTimestamp(),
      });

      transaction.set(txDocRef, {
        id: txDocRef.id,
        propertyId: propertyId || p.data.propertyId || 'central',
        itemId,
        itemCode: p.data.itemCode,
        itemName: p.data.name,
        type,
        quantity: p.quantity,
        previousQuantity: p.previousQuantity,
        newQuantity: p.newQuantity,
        ticketId,
        reason,
        requesterUid: requesterUid || null,
        requesterName: requesterName || null,
        requesterRoom: requesterRoom || null,
        performedByUid: user.uid,
        performedByName: user.displayName,
        createdAt: serverTimestamp(),
      });

      withdrawnSummary.push({
        itemId,
        itemCode: p.data.itemCode,
        itemName: p.data.name,
        quantity: p.quantity,
        unit: p.data.unit,
      });
    }

    if (woDocRef && woSnap) {
      const woData = woSnap.data() as WorkOrder;
      const existingMaterials = Array.isArray(woData.materialsUsed) ? woData.materialsUsed : [];
      const updatedMaterials = [...existingMaterials, ...newMaterialEntries];

      transaction.update(woDocRef, {
        materialsUsed: updatedMaterials,
        updatedAt: serverTimestamp(),
      });
    }
    });
  } catch (err) {
    checkAndReportFirestoreError(err);
    throw err;
  }

  // Record timeline event for work order withdrawal
  if (ticketId && workOrder && withdrawnSummary.length > 0) {
    try {
      const itemsText = withdrawnSummary
        .map((s) => `${s.itemName} x${s.quantity} ${s.unit}`)
        .join(', ');
      const note = `เบิกพัสดุ ${withdrawnSummary.length} รายการ: ${itemsText}`.slice(0, 950);
      await addDoc(
        collection(firestore, 'workOrders', workOrder.id, 'events'),
        cleanForFirestore({
          ticketId: workOrder.id,
          status: workOrder.status,
          note,
          performedByUid: user.uid,
          performedByName: user.displayName,
          timestamp: serverTimestamp(),
        })
      );
    } catch (evErr) {
      console.warn('Could not append material withdrawal event:', evErr);
    }
  }

  return withdrawnSummary;
}

export async function withdrawInventoryItemAtomic(params: {
  propertyId: string;
  itemId: string;
  quantity: number;
  ticketId: string | null;
  workOrder?: WorkOrder | null;
  reason: string;
  type: 'withdraw_work_order' | 'withdraw_general' | 'withdraw_resident';
  requesterUid?: string;
  requesterName?: string;
  requesterRoom?: string;
  user: UserProfile;
}): Promise<void> {
  const { itemId, quantity, ...rest } = params;
  await withdrawMultipleInventoryItemsAtomic({
    ...rest,
    items: [{ itemId, quantity }],
  });
}

export async function receiveInventoryItem(params: {
  propertyId: string;
  itemId: string;
  quantity: number;
  reason: string;
  user: UserProfile;
}): Promise<void> {
  const { propertyId, itemId, quantity, reason, user } = params;

  if (!db) {
    throw new Error('ไม่สามารถเชื่อมต่อฐานข้อมูลระบบได้');
  }

  const firestore = db;
  const itemRef = doc(firestore, 'inventoryItems', itemId);
  const txColRef = collection(firestore, 'inventoryTransactions');
  const txRef = doc(txColRef);

  try {
    await runTransaction(firestore, async (transaction) => {
      const snap = await transaction.get(itemRef);
      if (!snap.exists()) throw new Error('ไม่พบข้อมูลวัสดุในฐานข้อมูลระบบ');
      const data = snap.data() as InventoryItem;
      const prev = data.quantity;
      const next = prev + quantity;

      transaction.update(itemRef, {
        quantity: next,
        updatedAt: serverTimestamp(),
      });

      transaction.set(txRef, {
        id: txRef.id,
        propertyId,
        itemId,
        itemCode: data.itemCode,
        itemName: data.name,
        type: 'receive',
        quantity,
        previousQuantity: prev,
        newQuantity: next,
        ticketId: null,
        reason,
        performedByUid: user.uid,
        performedByName: user.displayName,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    checkAndReportFirestoreError(err);
    throw err;
  }
}

export async function adjustInventoryItem(params: {
  propertyId: string;
  itemId: string;
  newQuantity: number;
  reason: string;
  user: UserProfile;
}): Promise<void> {
  const { propertyId, itemId, newQuantity, reason, user } = params;

  if (newQuantity < 0) {
    throw new Error('จำนวนสต็อกคงเหลือต้องไม่ติดลบ');
  }
  if (!db) {
    throw new Error('ไม่สามารถเชื่อมต่อฐานข้อมูลระบบได้');
  }

  const firestore = db;
  const itemRef = doc(firestore, 'inventoryItems', itemId);
  const txColRef = collection(firestore, 'inventoryTransactions');
  const txRef = doc(txColRef);

  try {
    await runTransaction(firestore, async (transaction) => {
      const snap = await transaction.get(itemRef);
      if (!snap.exists()) throw new Error('ไม่พบข้อมูลวัสดุในฐานข้อมูลระบบ');
      const data = snap.data() as InventoryItem;
      const prev = data.quantity;
      const diff = newQuantity - prev;

      transaction.update(itemRef, {
        quantity: newQuantity,
        updatedAt: serverTimestamp(),
      });

      transaction.set(txRef, {
        id: txRef.id,
        propertyId,
        itemId,
        itemCode: data.itemCode,
        itemName: data.name,
        type: 'adjustment',
        quantity: Math.abs(diff),
        previousQuantity: prev,
        newQuantity,
        ticketId: null,
        reason: `${reason} (ปรับจาก ${prev} เป็น ${newQuantity})`,
        performedByUid: user.uid,
        performedByName: user.displayName,
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    checkAndReportFirestoreError(err);
    throw err;
  }
}

export function estimateBase64SizeKb(dataUrl: string): number {
  if (!dataUrl) return 0;
  return Math.max(1, Math.round((dataUrl.length * 3) / 4 / 1024));
}

export async function createInventoryItem(params: {
  item: Omit<InventoryItem, 'id' | 'createdAt' | 'updatedAt'>;
  user: UserProfile;
}): Promise<InventoryItem> {
  const { item, user } = params;
  if (!db) {
    throw new Error('ไม่สามารถเชื่อมต่อฐานข้อมูลระบบได้');
  }

  const newItemId = `item-${Date.now()}`;
  const nowIso = new Date().toISOString();

  let resolvedImageId = item.imageId;
  if (item.imageUrl && !resolvedImageId) {
    const uploaded = await uploadGalleryImage({
      imageUrl: item.imageUrl,
      fileName: `${item.itemCode} - ${item.name}`.slice(0, 150),
      user,
    });
    resolvedImageId = uploaded.id;
  }

  const newItem: InventoryItem = {
    ...item,
    ...(resolvedImageId ? { imageId: resolvedImageId } : {}),
    id: newItemId,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  try {
    const docRef = doc(db, 'inventoryItems', newItemId);
    await setDoc(
      docRef,
      cleanForFirestore({
        ...newItem,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );

    if (newItem.quantity > 0) {
      const txColRef = collection(db, 'inventoryTransactions');
      const txRef = doc(txColRef);
      await setDoc(
        txRef,
        cleanForFirestore({
          id: txRef.id,
          propertyId: newItem.propertyId,
          itemId: newItem.id,
          itemCode: newItem.itemCode,
          itemName: newItem.name,
          type: 'receive',
          quantity: newItem.quantity,
          previousQuantity: 0,
          newQuantity: newItem.quantity,
          ticketId: null,
          reason: 'ยอดยกมา / เพิ่มรายการวัสดุใหม่เข้าคลัง',
          performedByUid: user.uid,
          performedByName: user.displayName,
          createdAt: serverTimestamp(),
        })
      );
    }

    return newItem;
  } catch (err) {
    checkAndReportFirestoreError(err);
    throw err;
  }
}

export async function updateInventoryItem(
  itemId: string,
  updates: Partial<InventoryItem>
): Promise<void> {
  if (!db) return;
  const docPath = `inventoryItems/${itemId}`;
  try {
    const docRef = doc(db, 'inventoryItems', itemId);
    const { id: _id, propertyId: _pid, createdAt: _ca, ...safeUpdates } = updates;
    await updateDoc(
      docRef,
      cleanForFirestore({
        ...safeUpdates,
        updatedAt: serverTimestamp(),
      })
    );
  } catch (e) {
    handleFirestoreError(e, OperationType.UPDATE, docPath);
  }
}

export async function deleteInventoryItemImage(itemId: string): Promise<void> {
  if (!db) return;
  const docPath = `inventoryItems/${itemId}`;
  try {
    const docRef = doc(db, 'inventoryItems', itemId);
    await updateDoc(docRef, {
      imageUrl: deleteField(),
      imageId: deleteField(),
      updatedAt: serverTimestamp(),
    });
  } catch (e) {
    handleFirestoreError(e, OperationType.UPDATE, docPath);
  }
}

export async function deleteInventoryItem(itemId: string, user?: UserProfile | null): Promise<void> {
  if (!db) return;
  const docPath = `inventoryItems/${itemId}`;
  try {
    const docRef = doc(db, 'inventoryItems', itemId);
    const snap = await getDoc(docRef);
    if (snap.exists()) {
      const data = snap.data() as InventoryItem;
      if (data.imageUrl && !data.imageId) {
        // Preserve legacy item image in Firestore File Store so user can review/delete orphaned image in Gallery
        const gallerySnap = await getDocs(collection(db, 'galleryImages'));
        const alreadyExists = gallerySnap.docs.some((d) => d.data()?.imageUrl === data.imageUrl);
        if (!alreadyExists) {
          const imgId = `img-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
          await setDoc(
            doc(db, 'galleryImages', imgId),
            cleanForFirestore({
              id: imgId,
              imageUrl: data.imageUrl,
              fileName: `${data.itemCode || 'MAT'} - ${data.name || 'วัสดุ'}`.slice(0, 150),
              sizeKb: estimateBase64SizeKb(data.imageUrl),
              uploadedByUid: user?.uid || 'system',
              uploadedByName: user?.displayName || 'ระบบ',
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            })
          );
        }
      }
    }
    await deleteDoc(docRef);
  } catch (e) {
    handleFirestoreError(e, OperationType.DELETE, docPath);
  }
}

// ============================================================================
// Gallery Images (Firestore File Store)
// ============================================================================

export function subscribeGalleryImages(callback: (images: GalleryImage[]) => void): () => void {
  if (!db) {
    callback([]);
    return () => {};
  }

  try {
    const colRef = collection(db, 'galleryImages');
    const unsub = onSnapshot(
      colRef,
      (snapshot) => {
        const list = snapshot.docs.map((d) =>
          normalizeDocTimestamps({ ...d.data(), id: d.id } as GalleryImage)
        );
        list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        callback(list);
      },
      (err) => {
        console.warn('Gallery images snapshot error:', err);
        checkAndReportFirestoreError(err);
      }
    );
    return unsub;
  } catch (e) {
    console.warn('Failed to listen to galleryImages:', e);
    checkAndReportFirestoreError(e);
    return () => {};
  }
}

export async function uploadGalleryImage(params: {
  imageUrl: string;
  fileName: string;
  sizeKb?: number;
  user: UserProfile;
}): Promise<GalleryImage> {
  if (!db) {
    throw new Error('ไม่สามารถเชื่อมต่อฐานข้อมูลระบบได้');
  }
  const id = `img-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
  const cleanName = (params.fileName || `image-${Date.now()}`).trim().slice(0, 150);
  const sizeKb = typeof params.sizeKb === 'number' ? params.sizeKb : estimateBase64SizeKb(params.imageUrl);
  const nowIso = new Date().toISOString();

  const record: GalleryImage = {
    id,
    imageUrl: params.imageUrl,
    fileName: cleanName || 'unnamed-image.jpg',
    sizeKb,
    uploadedByUid: params.user.uid,
    uploadedByName: params.user.displayName || 'ผู้ใช้งาน',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  try {
    await setDoc(
      doc(db, 'galleryImages', id),
      cleanForFirestore({
        ...record,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
    );
    return record;
  } catch (err) {
    checkAndReportFirestoreError(err);
    throw err;
  }
}

export async function updateGalleryImageName(imageId: string, fileName: string): Promise<void> {
  if (!db) return;
  const clean = fileName.trim().slice(0, 150);
  if (!clean) throw new Error('ชื่อไฟล์ต้องไม่เว้นว่าง');
  const docPath = `galleryImages/${imageId}`;
  try {
    await updateDoc(doc(db, 'galleryImages', imageId), {
      fileName: clean,
      updatedAt: serverTimestamp(),
    });
  } catch (e) {
    handleFirestoreError(e, OperationType.UPDATE, docPath);
  }
}

export async function linkGalleryImageToItem(
  itemId: string,
  image: { imageId?: string; imageUrl: string }
): Promise<void> {
  if (!db) return;
  const docPath = `inventoryItems/${itemId}`;
  try {
    await updateDoc(
      doc(db, 'inventoryItems', itemId),
      cleanForFirestore({
        imageUrl: image.imageUrl,
        ...(image.imageId ? { imageId: image.imageId } : {}),
        updatedAt: serverTimestamp(),
      })
    );
  } catch (e) {
    handleFirestoreError(e, OperationType.UPDATE, docPath);
  }
}

export async function unlinkGalleryImageFromItem(itemId: string): Promise<void> {
  return deleteInventoryItemImage(itemId);
}

export async function deleteGalleryImageAndUnlink(params: {
  imageId: string;
  linkedItemIds: string[];
  isVirtualLegacy?: boolean;
}): Promise<void> {
  if (!db) return;
  const { imageId, linkedItemIds, isVirtualLegacy } = params;
  try {
    const batch = writeBatch(db);
    for (const itemId of linkedItemIds) {
      batch.update(doc(db, 'inventoryItems', itemId), {
        imageUrl: deleteField(),
        imageId: deleteField(),
        updatedAt: serverTimestamp(),
      });
    }
    if (!isVirtualLegacy) {
      batch.delete(doc(db, 'galleryImages', imageId));
    }
    await batch.commit();
  } catch (err) {
    checkAndReportFirestoreError(err);
    throw err;
  }
}

export async function deleteUnlinkedGalleryImages(imageIds: string[]): Promise<void> {
  if (!db || imageIds.length === 0) return;
  try {
    const batch = writeBatch(db);
    for (const id of imageIds) {
      batch.delete(doc(db, 'galleryImages', id));
    }
    await batch.commit();
  } catch (err) {
    checkAndReportFirestoreError(err);
    throw err;
  }
}

export async function syncLegacyInventoryImagesToGallery(
  items: InventoryItem[],
  existingImages: GalleryImage[],
  user: UserProfile
): Promise<number> {
  if (!db) return 0;
  const urlToImageId = new Map<string, string>();
  const existingIds = new Set<string>();
  for (const img of existingImages) {
    existingIds.add(img.id);
    if (!urlToImageId.has(img.imageUrl)) {
      urlToImageId.set(img.imageUrl, img.id);
    }
  }

  let syncedCount = 0;
  const batch = writeBatch(db);
  let hasBatchWrites = false;

  for (const item of items) {
    if (!item.imageUrl) continue;
    const alreadyLinkedById = Boolean(item.imageId && existingIds.has(item.imageId));
    if (alreadyLinkedById) continue;

    let targetImageId = urlToImageId.get(item.imageUrl);
    if (!targetImageId) {
      targetImageId = `img-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}-${syncedCount}`;
      urlToImageId.set(item.imageUrl, targetImageId);
      existingIds.add(targetImageId);
      batch.set(
        doc(db, 'galleryImages', targetImageId),
        cleanForFirestore({
          id: targetImageId,
          imageUrl: item.imageUrl,
          fileName: `${item.itemCode} - ${item.name}`.slice(0, 150),
          sizeKb: estimateBase64SizeKb(item.imageUrl),
          uploadedByUid: user.uid,
          uploadedByName: user.displayName || 'ผู้ใช้งาน',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      syncedCount++;
      hasBatchWrites = true;
    }

    if (item.imageId !== targetImageId) {
      batch.update(doc(db, 'inventoryItems', item.id), {
        imageId: targetImageId,
        updatedAt: serverTimestamp(),
      });
      hasBatchWrites = true;
    }
  }

  if (hasBatchWrites) {
    await batch.commit();
  }

  return syncedCount;
}

export async function fetchTransactions(propertyId: string = 'all'): Promise<InventoryTransaction[]> {
  if (!db || !propertyId) return [];
  try {
    const colRef = collection(db, 'inventoryTransactions');
    const q = propertyId === 'all' ? query(colRef) : query(colRef, where('propertyId', '==', propertyId));
    const snap = await getDocs(q);
    const list = snap.docs.map((d) =>
      normalizeDocTimestamps({ ...d.data(), id: d.id } as InventoryTransaction)
    );
    list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
    return list;
  } catch (err) {
    console.error('Failed to fetch transactions from database:', err);
    checkAndReportFirestoreError(err);
    return [];
  }
}

export function subscribeTransactions(
  propertyId: string = 'all',
  callback: (txs: InventoryTransaction[]) => void
): () => void {
  if (!db || !propertyId) {
    callback([]);
    return () => {};
  }
  try {
    const colRef = collection(db, 'inventoryTransactions');
    const q = propertyId === 'all' ? query(colRef) : query(colRef, where('propertyId', '==', propertyId));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs.map((d) =>
          normalizeDocTimestamps({ ...d.data(), id: d.id } as InventoryTransaction)
        );
        list.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
        callback(list);
      },
      (error) => {
        console.error('Transactions snapshot error:', error);
        checkAndReportFirestoreError(error);
        callback([]);
      }
    );
    return unsubscribe;
  } catch (err) {
    console.error('Failed to subscribe transactions from database:', err);
    checkAndReportFirestoreError(err);
    callback([]);
    return () => {};
  }
}

// ============================================================================
// Categories Management (Direct Firebase Cloud Firestore)
// ============================================================================

export function getStoredCategories(): string[] {
  return cachedInventoryCategories;
}

export function saveStoredCategories(categories: string[]): void {
  cachedInventoryCategories = categories;
  if (!db) return;
  const docRef = doc(db, 'systemConfig', 'inventoryCategories');
  setDoc(docRef, cleanForFirestore({ categories, updatedAt: serverTimestamp() })).catch(() => {});
}

export function subscribeInventoryCategories(callback: (cats: string[]) => void): () => void {
  callback(cachedInventoryCategories);
  if (!db) return () => {};

  try {
    const docRef = doc(db, 'systemConfig', 'inventoryCategories');
    const unsub = onSnapshot(
      docRef,
      (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (data && Array.isArray(data.categories) && data.categories.length > 0) {
            cachedInventoryCategories = data.categories;
            callback(data.categories);
            return;
          }
        }
        callback(cachedInventoryCategories);
      },
      (err) => {
        console.warn('Inventory categories snapshot error:', err);
        checkAndReportFirestoreError(err);
      }
    );
    return unsub;
  } catch (e) {
    console.warn('Failed to listen to inventoryCategories:', e);
    checkAndReportFirestoreError(e);
    return () => {};
  }
}

export async function updateInventoryCategory(
  oldCategory: string,
  newCategory: string
): Promise<void> {
  const cleanOld = oldCategory.trim();
  const cleanNew = newCategory.trim();
  if (!cleanNew || cleanOld === cleanNew) return;

  cachedInventoryCategories = cachedInventoryCategories.map((c) =>
    c === cleanOld ? cleanNew : c
  );
  saveStoredCategories(cachedInventoryCategories);

  if (!db) return;
  try {
    const colRef = collection(db, 'inventoryItems');
    const q = query(colRef, where('category', '==', cleanOld));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const updates = snap.docs.map((d) =>
        updateDoc(d.ref, {
          category: cleanNew,
          updatedAt: serverTimestamp(),
        })
      );
      await Promise.all(updates);
    }
  } catch (err) {
    console.error('Failed to update category across items in Firestore:', err);
  }
}

export async function deleteInventoryCategory(
  categoryToDelete: string,
  fallbackCategory: string = 'อื่นๆ'
): Promise<void> {
  const cleanTarget = categoryToDelete.trim();
  cachedInventoryCategories = cachedInventoryCategories.filter((c) => c !== cleanTarget);
  if (!cachedInventoryCategories.includes(fallbackCategory)) {
    cachedInventoryCategories.push(fallbackCategory);
  }
  saveStoredCategories(cachedInventoryCategories);

  if (!db) return;
  try {
    const colRef = collection(db, 'inventoryItems');
    const q = query(colRef, where('category', '==', cleanTarget));
    const snap = await getDocs(q);
    if (!snap.empty) {
      const updates = snap.docs.map((d) =>
        updateDoc(d.ref, {
          category: fallbackCategory,
          updatedAt: serverTimestamp(),
        })
      );
      await Promise.all(updates);
    }
  } catch (err) {
    console.error('Failed to reassign category for deleted items in Firestore:', err);
  }
}

export function sortRepairCategories(cats: RepairCategory[]): RepairCategory[] {
  const defaultIndexMap = new Map(DEFAULT_REPAIR_CATEGORIES.map((c, idx) => [c.id, idx]));
  return [...cats].sort((a, b) => {
    const orderA =
      typeof a.sortOrder === 'number'
        ? a.sortOrder
        : defaultIndexMap.has(a.id)
          ? defaultIndexMap.get(a.id)!
          : 1000;
    const orderB =
      typeof b.sortOrder === 'number'
        ? b.sortOrder
        : defaultIndexMap.has(b.id)
          ? defaultIndexMap.get(b.id)!
          : 1000;
    if (orderA !== orderB) return orderA - orderB;
    const timeA = a.createdAt || '';
    const timeB = b.createdAt || '';
    if (timeA !== timeB) return timeA.localeCompare(timeB);
    return a.name.localeCompare(b.name, 'th');
  });
}

export function getStoredRepairCategories(): RepairCategory[] {
  return cachedRepairCategories;
}

export function saveStoredRepairCategories(cats: RepairCategory[]): void {
  cachedRepairCategories = sortRepairCategories(cats);
}

export function subscribeRepairCategories(callback: (cats: RepairCategory[]) => void): () => void {
  callback(sortRepairCategories(cachedRepairCategories));

  if (!db) return () => {};

  try {
    const colRef = collection(db, 'repairCategories');
    const unsub = onSnapshot(
      colRef,
      async (snapshot) => {
        if (!snapshot.empty) {
          const remoteCats = sortRepairCategories(
            snapshot.docs.map((d) =>
              normalizeDocTimestamps({ ...d.data(), id: d.id } as RepairCategory)
            )
          );
          cachedRepairCategories = remoteCats;
          callback(remoteCats);
        } else {
          // Return defaults immediately; seeding is handled by staff/admin sync
          cachedRepairCategories = [...DEFAULT_REPAIR_CATEGORIES];
          callback(DEFAULT_REPAIR_CATEGORIES);
        }
      },
      (err) => {
        console.warn('Repair categories snapshot error:', err);
        checkAndReportFirestoreError(err);
      }
    );
    return unsub;
  } catch (e) {
    console.warn('Failed to listen to repairCategories:', e);
    checkAndReportFirestoreError(e);
    return () => {};
  }
}

export async function createRepairCategory(name: string): Promise<RepairCategory> {
  const cleanName = name.trim();
  const id = `cat-${Date.now()}`;
  const maxOrder = cachedRepairCategories.reduce(
    (max, c, idx) => Math.max(max, typeof c.sortOrder === 'number' ? c.sortOrder : idx),
    -1
  );
  const newCat: RepairCategory = {
    id,
    name: cleanName,
    isDefault: false,
    sortOrder: maxOrder + 1,
    createdAt: new Date().toISOString(),
  };

  cachedRepairCategories = sortRepairCategories([...cachedRepairCategories, newCat]);

  if (db) {
    try {
      const docRef = doc(db, 'repairCategories', id);
      await setDoc(docRef, cleanForFirestore(newCat));
    } catch (err) {
      console.error('Firestore createRepairCategory error:', err);
      checkAndReportFirestoreError(err);
      throw err;
    }
  }

  return newCat;
}

export async function updateRepairCategory(id: string, newName: string): Promise<void> {
  cachedRepairCategories = cachedRepairCategories.map((c) =>
    c.id === id ? { ...c, name: newName.trim() } : c
  );

  if (db) {
    try {
      const docRef = doc(db, 'repairCategories', id);
      await updateDoc(docRef, { name: newName.trim(), updatedAt: serverTimestamp() });
    } catch (err) {
      console.error('Firestore updateRepairCategory error:', err);
      checkAndReportFirestoreError(err);
      throw err;
    }
  }
}

export async function reorderRepairCategories(orderedCategories: RepairCategory[]): Promise<RepairCategory[]> {
  const normalized = orderedCategories.map((cat, index) => ({
    ...cat,
    sortOrder: index,
  }));

  cachedRepairCategories = normalized;

  if (db) {
    try {
      const batch = writeBatch(db);
      for (let i = 0; i < normalized.length; i++) {
        const cat = normalized[i];
        const docRef = doc(db, 'repairCategories', cat.id);
        batch.set(
          docRef,
          cleanForFirestore({
            id: cat.id,
            name: cat.name,
            isDefault: Boolean(cat.isDefault),
            sortOrder: i,
            ...(cat.createdAt ? {} : { createdAt: new Date().toISOString() }),
            updatedAt: serverTimestamp(),
          }),
          { merge: true }
        );
      }
      await batch.commit();
    } catch (err) {
      console.error('Firestore reorderRepairCategories error:', err);
      checkAndReportFirestoreError(err);
      throw err;
    }
  }

  return normalized;
}

export async function deleteRepairCategory(id: string): Promise<void> {
  cachedRepairCategories = cachedRepairCategories.filter((c) => c.id !== id);

  if (db) {
    try {
      const docRef = doc(db, 'repairCategories', id);
      await deleteDoc(docRef);
    } catch (err) {
      console.error('Firestore deleteRepairCategory error:', err);
      checkAndReportFirestoreError(err);
      throw err;
    }
  }
}

export async function resetRepairCategoriesToDefault(): Promise<RepairCategory[]> {
  cachedRepairCategories = [...DEFAULT_REPAIR_CATEGORIES];
  if (db) {
    for (const cat of DEFAULT_REPAIR_CATEGORIES) {
      await setDoc(doc(db, 'repairCategories', cat.id), cleanForFirestore(cat));
    }
  }
  return DEFAULT_REPAIR_CATEGORIES;
}

export function getCategoryDisplayName(categoryKey: string, customCategories?: RepairCategory[]): string {
  if (!categoryKey) return '-';
  const list = customCategories && customCategories.length > 0 ? customCategories : cachedRepairCategories;
  const found = list.find((c) => c.id === categoryKey || c.name === categoryKey);
  if (found) return found.name;

  const legacyMap: Record<string, string> = {
    plumbing: 'ระบบประปา / สุขภัณฑ์ / ท่อตัน',
    electrical: 'ระบบไฟฟ้า / หลอดไฟ / สวิตช์',
    aircon: 'เครื่องปรับอากาศ / แอร์',
    furniture: 'เฟอร์นิเจอร์ / ประตู / ลูกบิด / หน้าต่าง',
    appliance: 'เครื่องใช้ไฟฟ้าส่วนกลาง',
    structural: 'โครงสร้าง / ผนัง / ฝ้าเพดาน / หลังคา',
    sanitary: 'ความสะอาด / ขยะ / สิ่งแวดล้อม',
    other: 'อื่นๆ',
  };

  return legacyMap[categoryKey] || categoryKey;
}

// ============================================================================
// Audit Log Service (Direct Firebase Cloud Firestore)
// ============================================================================

export async function createAuditLog(log: Omit<AuditLog, 'id' | 'timestamp'>): Promise<void> {
  if (!db) return;
  try {
    const colRef = collection(db, 'auditLogs');
    await addDoc(
      colRef,
      cleanForFirestore({
        ...log,
        timestamp: serverTimestamp(),
      })
    );
  } catch (e) {
    console.warn('Audit log write error:', e);
  }
}

// ============================================================================
// System Baseline Initializer & Cleaner
// ============================================================================

export interface UploadSystemDataResult {
  success: boolean;
  uploadedAdmin: boolean;
  uploadedProperty: boolean;
  uploadedCategoriesCount: number;
  uploadedInventoryCategoriesCount: number;
  cleanedMockOrdersCount: number;
  cleanedMockItemsCount: number;
  message: string;
  syncedAt: string;
}

export async function uploadSystemDataToDatabase(
  callerRole: UserRole = 'admin'
): Promise<UploadSystemDataResult> {
  const syncedAt = new Date().toISOString();

  if (!db) {
    reportSystemIssue('offline', 'ไม่พบการเชื่อมต่อฐานข้อมูลระบบ');
    return {
      success: false,
      uploadedAdmin: false,
      uploadedProperty: false,
      uploadedCategoriesCount: 0,
      uploadedInventoryCategoriesCount: 0,
      cleanedMockOrdersCount: 0,
      cleanedMockItemsCount: 0,
      message: 'ไม่พบการเชื่อมต่อฐานข้อมูลระบบ',
      syncedAt,
    };
  }

  if (callerRole === 'resident') {
    return {
      success: false,
      uploadedAdmin: false,
      uploadedProperty: false,
      uploadedCategoriesCount: 0,
      uploadedInventoryCategoriesCount: 0,
      cleanedMockOrdersCount: 0,
      cleanedMockItemsCount: 0,
      message: 'เฉพาะผู้ดูแลระบบหรือเจ้าหน้าที่เท่านั้นที่สามารถซิงค์ข้อมูลระบบได้',
      syncedAt,
    };
  }

  try {
    // 1. Seed missing Standard Repair Categories to database
    for (const cat of DEFAULT_REPAIR_CATEGORIES) {
      const catRef = doc(db, 'repairCategories', cat.id);
      const catSnap = await getDoc(catRef);
      if (!catSnap.exists()) {
        await setDoc(
          catRef,
          cleanForFirestore({
            id: cat.id,
            name: cat.name,
            isDefault: Boolean(cat.isDefault),
            sortOrder: cat.sortOrder ?? 0,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    // 2. Seed Standard Inventory Categories to database if missing
    const invCatRef = doc(db, 'systemConfig', 'inventoryCategories');
    const invCatSnap = await getDoc(invCatRef);
    if (!invCatSnap.exists() || !Array.isArray(invCatSnap.data()?.categories)) {
      await setDoc(
        invCatRef,
        cleanForFirestore({
          categories: DEFAULT_INVENTORY_CATEGORIES,
          updatedAt: serverTimestamp(),
        })
      );
    }

    let cleanedMockOrdersCount = 0;
    let cleanedMockItemsCount = 0;
    const uploadedAdmin = false;

    // 3. Admin-only system status & legacy mock cleanup (accounts & passwords stay strictly in DB)
    if (callerRole === 'admin') {
      try {
        await deleteDoc(doc(db, 'properties', 'prop-main-01'));
      } catch (_) {}

      const statusRef = doc(db, 'systemConfig', 'status');
      await setDoc(
        statusRef,
        cleanForFirestore({
          systemName: 'DormCare Dormitory Maintenance & Inventory System',
          systemVersion: '2.5.0',
          initializedAt: syncedAt,
          lastSyncedAt: syncedAt,
          hasMockData: false,
          adminUsername: 'admin',
          status: 'active',
          databaseBound: true,
          updatedAt: serverTimestamp(),
        })
      );

      const legacyMockPropIds = ['prop-main-01', 'prop-chula-01', 'prop-silom-02'];
      for (const mockId of legacyMockPropIds) {
        try {
          await deleteDoc(doc(db, 'properties', mockId));
        } catch (_) {}
      }

      const legacyMockWoIds = [
        'wo-doc-001',
        'wo-doc-002',
        'wo-doc-003',
        'wo-doc-004',
        'MC-202610-0001',
        'MC-202610-0002',
        'MC-202610-0003',
        'MC-202610-0004',
      ];
      for (const mockWoId of legacyMockWoIds) {
        try {
          await deleteDoc(doc(db, 'workOrders', mockWoId));
        } catch (_) {}
      }
      cleanedMockOrdersCount = legacyMockWoIds.length;

      const legacyMockItemIds = ['item-001', 'item-002', 'item-003', 'item-004', 'item-005'];
      for (const mockItemId of legacyMockItemIds) {
        try {
          await deleteDoc(doc(db, 'inventoryItems', mockItemId));
        } catch (_) {}
      }
      cleanedMockItemsCount = legacyMockItemIds.length;

      const legacyMockTxIds = ['tx-001', 'tx-002', 'tx-003'];
      for (const mockTxId of legacyMockTxIds) {
        try {
          await deleteDoc(doc(db, 'inventoryTransactions', mockTxId));
        } catch (_) {}
      }
    }

    return {
      success: true,
      uploadedAdmin,
      uploadedProperty: false,
      uploadedCategoriesCount: DEFAULT_REPAIR_CATEGORIES.length,
      uploadedInventoryCategoriesCount: DEFAULT_INVENTORY_CATEGORIES.length,
      cleanedMockOrdersCount,
      cleanedMockItemsCount,
      message: 'ซิงค์ข้อมูลพื้นฐานกับฐานข้อมูลระบบเรียบร้อย ปราศจากข้อมูลจำลอง',
      syncedAt,
    };
  } catch (error) {
    console.error('Error uploading baseline data:', error);
    checkAndReportFirestoreError(error);
    return {
      success: false,
      uploadedAdmin: false,
      uploadedProperty: false,
      uploadedCategoriesCount: 0,
      uploadedInventoryCategoriesCount: 0,
      cleanedMockOrdersCount: 0,
      cleanedMockItemsCount: 0,
      message: `เกิดข้อผิดพลาดในการเชื่อมต่อฐานข้อมูล: ${error instanceof Error ? error.message : String(error)}`,
      syncedAt,
    };
  }
}
