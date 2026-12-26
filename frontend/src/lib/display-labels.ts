const labels: Record<string, string> = {
  CASH: 'Efectivo', BANK_TRANSFER: 'Transferencia', BANK: 'Banco', CHECK: 'Cheque', CHECK_WALLET: 'Cartera de cheques',
  PENDING: 'Pendiente', CONFIRMED: 'Confirmado', PENDING_COLLECTION: 'Pendiente de acreditación', VOIDED: 'Anulado', CANCELED: 'Anulado', CANCELLED: 'Anulada', REVERSED: 'Revertido',
  PARTIALLY_PAID: 'Pago parcial', PAID: 'Pagada', OVERDUE: 'Vencida', CLEARED: 'Acreditado', REJECTED: 'Rechazado', DEPOSITED: 'Depositado', DELIVERED: 'Entregado', RECEIVED: 'Recibido', ISSUED: 'Emitido', OPEN: 'Abierto',
  ACTIVE: 'Activo', INACTIVE: 'Archivado', AVAILABLE: 'Disponible', RESERVED: 'Reservada', SOLD: 'Vendida', NEW: 'Nueva', USED: 'Usada', FINANCED: 'Financiada',
  INCOME: 'Ingreso', EXPENSE: 'Gasto', OPENING: 'Incluida en saldo inicial', LINKED: 'Vinculada a un movimiento', POSTED: 'Movimiento registrado',
  PAYMENT: 'Cobro', PURCHASE: 'Compra', MANUAL: 'Registro manual', REVERSAL: 'Reversión', TRANSFER: 'Transferencia', MOTORCYCLE_COST: 'Costo de una moto',
  SALE_COLLECTION: 'Cobro de venta', SALE_DOWN_PAYMENT: 'Anticipo de venta', INSTALLMENT_COLLECTION: 'Cobro de cuota', MOTORCYCLE_PURCHASE: 'Compra de moto',
  MANUAL_INCOME: 'Ingreso', MANUAL_EXPENSE: 'Gasto', OPERATING_EXPENSE: 'Gasto', ACCOUNT_PAYABLE_PAYMENT: 'Pago de deuda', OPENING_BALANCE: 'Saldo inicial',
  FINANCIAL_MOVEMENT_CREATED: 'Movimiento registrado', FINANCIAL_MOVEMENT_VOIDED: 'Movimiento revertido', CHECK_CREATED: 'Cheque registrado', CHECK_STATUS_CHANGED: 'Estado actualizado',
};
export function displayLabel(value: string | null | undefined) { return value ? labels[value] || 'Registrado' : 'Sin indicar'; }
export function currencyLabel(value: string | null | undefined) {
  if (value === 'ARS') return 'Pesos';
  if (value === 'USD') return 'Dólares';
  return value || 'Sin indicar';
}
export function roleLabel(value: string | null | undefined) {
  if (value === 'ADMIN') return 'Administrador';
  if (value === 'EMPLEADO') return 'Empleado';
  if (value === 'CONSULTA') return 'Consulta';
  return value || 'Sin indicar';
}
