import { createHash, randomBytes, randomInt } from 'crypto';

export function generateOpaqueToken(bytes = 48): string {
  return randomBytes(bytes).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function generateCsrfToken(): string {
  return randomBytes(32).toString('base64url');
}

/**
 * Genera un código numérico de 12 dígitos, criptográficamente aleatorio.
 * No garantiza "no consecutivo" por sí solo; el llamador debe validar/rehacer.
 */
export function generateNumericCode(length = 12): string {
  let code = '';
  for (let i = 0; i < length; i++) {
    code += String(randomInt(0, 10));
  }
  return code;
}

export function isConsecutiveNumeric(code: string): boolean {
  if (!/^\d+$/.test(code)) return false;
  // Rechaza secuencias ascendentes/descendentes simples y dígitos todos iguales.
  const allSame = /^(\d)\1+$/.test(code);
  if (allSame) return true;
  let asc = true;
  let desc = true;
  for (let i = 1; i < code.length; i++) {
    const prev = Number(code[i - 1]);
    const curr = Number(code[i]);
    if (curr !== (prev + 1) % 10) asc = false;
    if (curr !== (prev + 9) % 10) desc = false;
  }
  return asc || desc;
}

export function generateClientAccessCode(): string {
  // Reintenta hasta obtener un código no consecutivo/repetitivo.
  for (let i = 0; i < 50; i++) {
    const code = generateNumericCode(12);
    if (!isConsecutiveNumeric(code)) return code;
  }
  // Fallback extremadamente improbable.
  return generateNumericCode(12);
}
