export type ModuleStatus = "demo" | "planned";

export type NavItem = {
  label: string;
  href: string;
  icon: string; // lucide icon name key, resolved in component
  permission?: string;
  status?: ModuleStatus;
};

export type NavGroup = {
  label: string;
  items: NavItem[];
};

export type DemoStat = {
  label: string;
  value: string;
  detail: string;
  trend?: "up" | "down" | "neutral";
};

export type DemoMovement = {
  id: string;
  date: string;
  description: string;
  category: string;
  type: "income" | "expense";
  amount: number;
  account: string;
};

export type DemoInstallment = {
  id: string;
  client: string;
  motorcycle: string;
  dueDate: string;
  amount: number;
  status: "pending" | "overdue" | "due_soon";
};

export type DemoDeadline = {
  id: string;
  description: string;
  dueDate: string;
  amount: number;
  type: "provider" | "tax" | "service" | "other";
};
