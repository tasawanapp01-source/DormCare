/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import { UserProfile, Property } from '../types';
import {
  fetchProperties,
  fetchUserProfileFromServer,
  uploadSystemDataToDatabase,
  UploadSystemDataResult,
} from './firestoreService';
import {
  checkDatabaseConnectivity,
  checkAndReportFirestoreError,
  initNetworkListeners,
} from './systemStatus';
import { canAccessProperty } from './permissions';

const SESSION_UID_KEY = 'dormcare_session_uid';

interface AuthContextType {
  userProfile: UserProfile | null;
  activeProperty: Property | null;
  activePropertyId: string;
  properties: Property[];
  accessibleProperties: Property[];
  isLoading: boolean;
  login: (uid: string, pass: string) => Promise<void>;
  logout: () => Promise<void>;
  switchProperty: (propertyId: string) => void;
  refreshUserData: () => Promise<void>;
  syncSystemData: () => Promise<UploadSystemDataResult>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [properties, setProperties] = useState<Property[]>([]);
  const [activePropertyId, setActivePropertyId] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const hydrateAuthorizedSession = useCallback(async (profile: UserProfile) => {
    setUserProfile(profile);

    if (profile.role === 'admin') {
      uploadSystemDataToDatabase('admin').catch((err) => {
        console.warn('Initial system data sync note:', err);
      });
    }

    const props = await fetchProperties(profile);
    setProperties(props);

    const allowed = props.filter((p) => canAccessProperty(profile, p.id));
    setActivePropertyId((prev) =>
      allowed.some((p) => p.id === prev) ? prev : (allowed[0]?.id || '')
    );
  }, []);

  useEffect(() => {
    let mounted = true;
    const cleanupNetwork = initNetworkListeners();

    const initSession = async () => {
      try {
        const status = await checkDatabaseConnectivity();
        if (status !== 'online') {
          if (mounted) {
            setUserProfile(null);
            setProperties([]);
            setActivePropertyId('');
          }
          return;
        }

        const savedUid = localStorage.getItem(SESSION_UID_KEY);
        if (!savedUid) {
          if (mounted) {
            setUserProfile(null);
            setProperties([]);
            setActivePropertyId('');
          }
          return;
        }

        const loadedProfile = await fetchUserProfileFromServer(savedUid);

        if (!loadedProfile || loadedProfile.isActive === false) {
          localStorage.removeItem(SESSION_UID_KEY);
          if (mounted) {
            setUserProfile(null);
            setProperties([]);
            setActivePropertyId('');
          }
          return;
        }

        if (mounted) {
          await hydrateAuthorizedSession(loadedProfile);
        }
      } catch (err) {
        console.warn('Session restoration note:', err);
        const issue = checkAndReportFirestoreError(err);
        if (!issue) {
          localStorage.removeItem(SESSION_UID_KEY);
        }
        if (mounted) {
          setUserProfile(null);
          setProperties([]);
          setActivePropertyId('');
        }
      } finally {
        if (mounted) {
          setIsLoading(false);
        }
      }
    };

    initSession();

    return () => {
      mounted = false;
      cleanupNetwork();
    };
  }, [hydrateAuthorizedSession]);

  const login = async (uid: string, pass: string) => {
    const cleanUid = uid.trim();
    const cleanPass = pass.trim();

    if (!cleanUid) {
      throw new Error('กรุณาเลือกบัญชีผู้ใช้งานจากรายชื่อ');
    }
    if (!cleanPass) {
      throw new Error('กรุณากรอกรหัสผ่าน');
    }

    const status = await checkDatabaseConnectivity();
    if (status === 'offline') {
      throw new Error('ระบบอยู่ในสถานะออฟไลน์ ไม่สามารถตรวจสอบรหัสผ่านได้');
    }
    if (status === 'quota_exceeded') {
      throw new Error('โควต้าการใช้งานฐานข้อมูลประจำวันเต็มแล้ว');
    }

    const matched = await fetchUserProfileFromServer(cleanUid);

    if (!matched) {
      throw new Error('ไม่พบบัญชีผู้ใช้งานนี้ในฐานข้อมูลระบบ กรุณาติดต่อผู้ดูแลระบบ');
    }

    if (matched.isActive === false) {
      throw new Error('บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ');
    }

    if (!matched.password) {
      throw new Error('บัญชีนี้ยังไม่ได้กำหนดรหัสผ่านในฐานข้อมูล กรุณาติดต่อผู้ดูแลระบบเพื่อตั้งรหัสผ่าน');
    }

    if (matched.password !== cleanPass) {
      throw new Error('รหัสผ่านไม่ถูกต้อง กรุณาตรวจสอบรหัสผ่านอีกครั้ง');
    }

    localStorage.setItem(SESSION_UID_KEY, matched.uid);
    await hydrateAuthorizedSession(matched);
  };

  const logout = async () => {
    localStorage.removeItem(SESSION_UID_KEY);
    setUserProfile(null);
    setProperties([]);
    setActivePropertyId('');
  };

  const switchProperty = (propertyId: string) => {
    if (!userProfile || !canAccessProperty(userProfile, propertyId)) {
      return;
    }
    setActivePropertyId(propertyId);
  };

  const refreshUserData = async () => {
    try {
      if (!userProfile) return;
      const resolvedProfile = await fetchUserProfileFromServer(userProfile.uid);
      if (!resolvedProfile || resolvedProfile.isActive === false) {
        await logout();
        return;
      }
      setUserProfile(resolvedProfile);
      const props = await fetchProperties(resolvedProfile);
      setProperties(props);
      const allowed = props.filter((p) => canAccessProperty(resolvedProfile, p.id));
      setActivePropertyId((prev) =>
        allowed.some((p) => p.id === prev) ? prev : (allowed[0]?.id || '')
      );
    } catch (err) {
      console.warn('refreshUserData note:', err);
      checkAndReportFirestoreError(err);
    }
  };

  const syncSystemData = async (): Promise<UploadSystemDataResult> => {
    const result = await uploadSystemDataToDatabase(userProfile?.role || 'resident');
    await refreshUserData();
    return result;
  };

  const accessibleProperties = userProfile
    ? properties.filter((p) => canAccessProperty(userProfile, p.id))
    : [];
  const activeProperty =
    accessibleProperties.find((p) => p.id === activePropertyId) ||
    accessibleProperties[0] ||
    null;
  const resolvedActivePropertyId = activeProperty?.id || '';

  return (
    <AuthContext.Provider
      value={{
        userProfile,
        activeProperty,
        activePropertyId: resolvedActivePropertyId,
        properties,
        accessibleProperties,
        isLoading,
        login,
        logout,
        switchProperty,
        refreshUserData,
        syncSystemData,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
