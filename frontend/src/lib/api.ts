"use client";

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export function getCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const method = (options.method || "GET").toUpperCase();
  const headers = new Headers(options.headers || {});

  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }

  if (!["GET", "HEAD", "OPTIONS"].includes(method)) {
    const csrf = path.startsWith('/client-auth/') ? getCookie('sfm_csrf_client') : getCookie('sfm_csrf');
    if (csrf) headers.set("x-csrf-token", csrf);
  }

  const res = await fetch(`/api${path}`, {
    ...options,
    headers,
    credentials: "include",
    cache: "no-store",
  });

  let data: any = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }

  if (!res.ok) {
    const message =
      data?.message ??
      (Array.isArray(data?.message) ? data.message.join(" · ") : null) ??
      "Ocurrió un error. Intentá nuevamente.";
    throw new ApiError(message, res.status);
  }

  return data as T;
}
