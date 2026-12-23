"use client";

import { CheckCircle2, AlertCircle, X } from "lucide-react";

type StatusMessageProps = {
  type: "success" | "error";
  message: string;
  onClose?: () => void;
};

export function StatusMessage({ type, message, onClose }: StatusMessageProps) {
  const isSuccess = type === "success";
  return (
    <div
      className={`flex items-start gap-2 rounded-lg border px-4 py-3 text-sm ${
        isSuccess
          ? "border-green-200 bg-green-50 text-green-800"
          : "border-red-200 bg-red-50 text-red-800"
      }`}
      role={isSuccess ? "status" : "alert"}
    >
      {isSuccess ? (
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
      ) : (
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      )}
      <span className="flex-1 leading-5">{message}</span>
      {onClose && (
        <button type="button" onClick={onClose} className="rounded p-0.5 hover:bg-black/5" aria-label="Cerrar aviso">
          <X className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
