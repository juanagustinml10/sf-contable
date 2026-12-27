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
  firstName: string;
  lastName: string;
  status: string;
};

export type ClientPortalSummary = {
  financialModulesAvailable: boolean;
  updatedAt: string;
  totals: Array<{ currency: string; pending: number; totalPaid: number; overdueCount: number; overdueAmount: number; nextDue: PortalInstallment | null }>;
  contact: { whatsappUrl: string | null };
  sections: {
    operations: Array<{ id: string; saleDate: string; finalPrice: number; currency: string; status: string; type: string; totalPaid: number; balance: number; downPaymentAgreed: number; downPaymentPaid: number; financedAmount: number; installmentsCount: number; paidInstallments: number; progress: number; motorcycle: { brand: string; model: string; year: number | null; photoUrl: string | null } }>;
    installments: PortalInstallment[];
    payments: Array<{ id: string; operationId: string; operationLabel: string; receiptNumber: string; paidAt: string; collectedAt: string | null; amount: number; currency: string; method: string; status: string; purpose: string; checkStatus: string | null; installmentNumbers: number[]; receiptUrl: string | null }>;
    debts: PortalInstallment[];
  };
};

export type PortalInstallment = { id: string; operationId: string; operationLabel: string; number: number; dueDate: string; amount: number; surchargeAmount: number; totalAmount: number; paidAmount: number; balance: number; currency: string; status: string; overdue: boolean };
