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

export type MotorcycleStatus = "AVAILABLE" | "RESERVED" | "SOLD" | "INACTIVE";

export type MotorcycleRow = {
  id: string;
  internalCode: string;
  brand: string;
  model: string;
  year: number | null;
  color: string | null;
  displacement: string | null;
  plate: string | null;
  chassisNumber: string | null;
  engineNumber: string | null;
  condition: string;
  status: MotorcycleStatus;
  purchasePrice: number | null;
  salePrice: number;
  currency: "ARS" | "USD";
  entryDate: string;
  purchaseDate: string | null;
  supplierId: string | null;
  supplier: { id: string; name: string } | null;
  hasPhoto: boolean;
  photoUrl: string | null;
  notes: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type MotorcycleStats = {
  available: number;
  reserved: number;
  sold: number;
  archived: number;
  knownCapitalByCurrency: Array<{ currency: string; amount: number }>;
  availableWithUnknownCost: number;
};

export type MotorcycleListResponse = {
  items: MotorcycleRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  stats: MotorcycleStats;
};

export type MotorcycleDetailResponse = {
  saleOperation: { id: string; saleNumber: string; finalPrice: number; totalCollected: number; grossProfit: number | null; currency: string } | null;
  motorcycle: MotorcycleRow;
  estimatedGrossProfit: {
    amount: number;
    currency: string;
    comparable: boolean;
    notes: string;
  } | null;
  additionalExpenses: Array<{ id: string; description: string; amount: number; currency: string; occurredAt: string; reversed: boolean; movementId: string | null }>;
  purchases: Array<{
    id: string;
    description: string;
    totalAmount: number;
    currency: string;
    purchaseDate: string;
    status: string;
  }>;
  financialMovements: Array<{
    id: string;
    type: string;
    direction: string;
    amount: number;
    currency: string;
    occurredAt: string;
    status: string;
  }>;
  saleRelationReady: boolean;
  history: Array<{
    before: Record<string, string | number | boolean | null> | null;
    after: Record<string, string | number | boolean | null> | null;
    id: string;
    action: string;
    summary: string;
    createdAt: string;
    actorName: string;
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
  totalPaidByCurrency: Array<{ currency: string; amount: number }>;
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
  paymentsMade: Array<{ id: string; amount: number; currency: string; paidAt: string; description: string; accountName: string }>;
  nextDueDates: Array<{
    id: string;
    description: string;
    dueDate: string;
    amount: number;
    currency: string;
    status: string;
  }>;
};
