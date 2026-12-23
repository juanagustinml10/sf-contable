export type AdminUser = {
  id: string;
  name: string;
  email: string;
  status: string;
  role: { code: string; name: string };
  permissions: string[];
};

export type AdminMeResponse = {
  user: AdminUser;
  csrfToken: string | null;
};

export type RoleInfo = {
  id: string;
  code: string;
  name: string;
  description: string | null;
  permissions: Array<{ permissionId: string; permission: { code: string; name: string; module: string } }>;
};

export type ManagedUser = {
  id: string;
  name: string;
  email: string;
  status: "ACTIVE" | "INACTIVE";
  role: { id: string; code: string; name: string };
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ClientSessionInfo = {
  id: string;
  publicCode: string;
  firstName: string;
  lastName: string;
  documentNumber: string;
  phone: string | null;
  address: string | null;
  status: string;
  createdAt: string;
};

export type ClientPortalSummary = {
  financialModulesAvailable: boolean;
  sections: {
    operations: Array<{ id: string; saleNumber: string; saleDate: string; finalPrice: number; currency: string; status: string; type: string; totalPaid: number; balance: number; motorcycle?: { brand: string; model: string; year: number | null } | null }>;
    installments: Array<{ id: string; saleId: string; saleNumber: string; number: number; dueDate: string; totalAmount: number; paidAmount: number; balance: number; currency: string; status: string }>;
    payments: Array<{ id: string; receiptNumber: string; paidAt: string; amount: number; currency: string; method: string; status: string; sale?: { saleNumber: string } }>;
    debts: Array<{ installmentId: string; saleNumber: string; number: number; dueDate: string; balance: number; currency: string; status: string }>;
  };
};
