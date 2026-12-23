export type ClientStatus = "ACTIVE" | "INACTIVE";

export type ClientRow = {
  id: string;
  publicCode: string;
  firstName: string;
  lastName: string;
  documentNumber: string;
  phone: string;
  address: string;
  email: string | null;
  status: ClientStatus;
  archivedAt: string | null;
  accessCodeActive: boolean;
  accessCodeVersion: number;
  accessCodeLastGeneratedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Paginated<T> = {
  items: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
};

export type CurrencyTotals = {
  currency: string;
  totalPaid: number;
  pendingBalance: number;
  paidInstallments: number;
  pendingInstallments: number;
  overdueInstallments: number;
};

export type ClientOperation = {
  kind: "SALE" | "PAYMENT";
  id: string;
  number: string;
  date: string;
  currency: string;
  amount: number;
  status: string;
  description: string;
};

export type ClientDetailResponse = {
  client: ClientRow;
  financialDataAvailable: boolean;
  financialModulesPending: boolean;
  totalsByCurrency: CurrencyTotals[];
  motorcycles: Array<{
    saleId: string;
    saleNumber: string;
    saleDate: string;
    finalPrice: number;
    currency: string;
    saleStatus: string;
    motorcycle: {
      id: string;
      internalCode: string;
      brand: string;
      model: string;
      year: number | null;
      plate: string | null;
      condition: string;
    } | null;
  }>;
  operations: ClientOperation[];
  nextDueDates: Array<{
    id: string;
    saleNumber: string;
    number: number;
    dueDate: string;
    amount: number;
    currency: string;
    status: string;
  }>;
};

export type SupplierRow = {
  id: string;
  name: string;
  cuit: string | null;
  phone: string;
  address: string | null;
  email: string | null;
  contactName: string | null;
  notes: string | null;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type SupplierDetailResponse = {
  supplier: SupplierRow;
  financialModulePending: boolean;
  totalsByCurrency: Array<{ currency: string; totalPurchases: number; pendingDebt: number }>;
  motorcyclesPurchased: Array<{
    purchaseId: string;
    purchaseDate: string;
    totalAmount: number;
    currency: string;
    description: string;
    motorcycle: {
      id: string;
      internalCode: string;
      brand: string;
      model: string;
      year: number | null;
      plate: string | null;
    } | null;
  }>;
  paymentsMade: unknown[];
  nextDueDates: Array<{
    id: string;
    description: string;
    dueDate: string;
    amount: number;
    currency: string;
    status: string;
  }>;
};
