"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { AdminMeResponse, AdminUser, ClientSessionInfo } from "@/types/auth";

type AdminAuthContextValue = {
  user: AdminUser | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  can: (permission: string) => boolean;
};

type ClientAuthContextValue = {
  client: ClientSessionInfo | null;
  loading: boolean;
  login: (code: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AdminAuthContext = createContext<AdminAuthContextValue | undefined>(undefined);
const ClientAuthContext = createContext<ClientAuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [adminUser, setAdminUser] = useState<AdminUser | null>(null);
  const [adminLoading, setAdminLoading] = useState(true);
  const [clientUser, setClientUser] = useState<ClientSessionInfo | null>(null);
  const [clientLoading, setClientLoading] = useState(true);

  const refreshAdmin = useCallback(async () => {
    try {
      const data = await apiFetch<AdminMeResponse>("/auth/me");
      setAdminUser(data.user);
    } catch {
      setAdminUser(null);
    } finally {
      setAdminLoading(false);
    }
  }, []);

  const refreshClient = useCallback(async () => {
    try {
      const data = await apiFetch<{ client: ClientSessionInfo }>("/client-auth/me");
      setClientUser(data.client);
    } catch {
      setClientUser(null);
    } finally {
      setClientLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshAdmin();
    refreshClient();
  }, [refreshAdmin, refreshClient]);

  const loginAdmin = useCallback(async (email: string, password: string) => {
    const data = await apiFetch<AdminMeResponse>("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    setAdminUser(data.user);
  }, []);

  const logoutAdmin = useCallback(async () => {
    try {
      await apiFetch("/auth/logout", { method: "POST" });
    } finally {
      setAdminUser(null);
    }
  }, []);

  const loginClient = useCallback(async (code: string) => {
    const data = await apiFetch<{ client: ClientSessionInfo }>("/client-auth/login", {
      method: "POST",
      body: JSON.stringify({ code }),
    });
    setClientUser(data.client);
  }, []);

  const logoutClient = useCallback(async () => {
    try {
      await apiFetch("/client-auth/logout", { method: "POST" });
    } finally {
      setClientUser(null);
    }
  }, []);

  const can = useCallback(
    (permission: string) => {
      if (!adminUser) return false;
      if (adminUser.role.code === "ADMIN") return true;
      return adminUser.permissions.includes(permission);
    },
    [adminUser],
  );

  return (
    <AdminAuthContext.Provider
      value={{ user: adminUser, loading: adminLoading, login: loginAdmin, logout: logoutAdmin, can }}
    >
      <ClientAuthContext.Provider
        value={{ client: clientUser, loading: clientLoading, login: loginClient, logout: logoutClient }}
      >
        {children}
      </ClientAuthContext.Provider>
    </AdminAuthContext.Provider>
  );
}

export function useAdminAuth() {
  const ctx = useContext(AdminAuthContext);
  if (!ctx) throw new Error("useAdminAuth debe usarse dentro de AuthProvider");
  return ctx;
}

export function useClientAuth() {
  const ctx = useContext(ClientAuthContext);
  if (!ctx) throw new Error("useClientAuth debe usarse dentro de AuthProvider");
  return ctx;
}
