'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api-client';

export interface User {
  id: string;
  email: string;
  name: string;
  createdAt?: string;
  onboardedAt?: string | null;
  onboardingStep?: number;
  emailVerifiedAt?: string | null;
  plan?: 'free' | 'plus' | 'pro';
  passwordSet?: boolean;
  totpEnabled?: boolean;
  emailOtpEnabled?: boolean;
  preferences?: {
    useCases?: string[];
    aiSummaries?: boolean;
    defaultView?: 'cards' | 'list';
    organization?: string;
    roleTitle?: string;
    theme?: 'light' | 'dark' | 'system';
    language?: string;
    timezone?: string;
    workspaceName?: string;
    notifications?: { sharing?: boolean; tasks?: boolean; product?: boolean };
  };
}

export interface ProfileUpdate {
  name?: string;
  onboarded?: boolean;
  onboardingStep?: number;
  firstNotebook?: string;
  preferences?: NonNullable<User['preferences']>;
}

export interface LoginOutcome {
  mfaRequired?: boolean;
  methods?: Array<'totp' | 'email' | 'recovery'>;
}

interface AuthContextType {
  user: User | null;
  isLoading: boolean;
  login: (email: string, password: string, reactivate?: boolean) => Promise<LoginOutcome>;
  register: (email: string, password: string, name: string, plan?: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateProfile: (update: ProfileUpdate) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshUser = async () => {
    try {
      const data = await apiFetch<{ user: User | null }>('/api/v1/auth/me');
      setUser(data.user);
    } catch {
      setUser(null);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    refreshUser();
  }, []);

  const login = async (email: string, password: string, reactivate?: boolean): Promise<LoginOutcome> => {
    const data = await apiFetch<{ user?: User } & LoginOutcome>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password, ...(reactivate ? { reactivate: true } : {}) }),
    });
    if (data.mfaRequired) return { mfaRequired: true, methods: data.methods };
    // The login response is a short profile; load the full one (onboarding state, plan, preferences).
    await refreshUser();
    return {};
  };

  const register = async (email: string, password: string, name: string, plan?: string) => {
    await apiFetch('/api/v1/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, name, ...(plan ? { plan } : {}) }),
    });
    await refreshUser();
  };

  const updateProfile = async (update: ProfileUpdate) => {
    const data = await apiFetch<{ user: User }>('/api/v1/auth/me', {
      method: 'PATCH',
      body: JSON.stringify(update),
    });
    setUser(data.user);
  };

  const logout = async () => {
    try {
      await apiFetch('/api/v1/auth/logout', { method: 'POST' });
    } finally {
      setUser(null);
    }
  };

  return (
    <AuthContext.Provider value={{ user, isLoading, login, register, logout, refreshUser, updateProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

