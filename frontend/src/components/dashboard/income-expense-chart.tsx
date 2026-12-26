"use client";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { formatMoney } from "@/lib/utils";

type Point = {
  month: string;
  ingresos: number;
  egresos: number;
};

export function IncomeExpenseChart({ data, currency = 'ARS' }: { data: Point[]; currency?: string }) {
  return (<>
    <div role="img" aria-label={`Evolución real de ingresos y egresos en ${currency}, últimos seis meses`} className="h-[260px] min-w-0 w-full sm:h-[320px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 10, left: -10, bottom: 0 }} barGap={6}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
          <XAxis dataKey="month" interval={0} angle={-25} textAnchor="end" height={42} tickLine={false} axisLine={false} tick={{ fontSize: 10, fill: "#6B7280" }} />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: "#6B7280" }}
            tickFormatter={(v: number) => new Intl.NumberFormat('es-AR', { notation: 'compact', maximumFractionDigits: 1 }).format(v)}
            width={42}
          />
          <Tooltip
            cursor={{ fill: "#F9FAFB" }}
            formatter={(value: number, name: string) => [formatMoney(value, currency, 2), name === "ingresos" ? "Ingresos" : "Egresos"]}
            labelStyle={{ color: "#111827", fontWeight: 600 }}
            contentStyle={{ borderRadius: 10, border: "1px solid #E5E7EB", boxShadow: "0 4px 12px rgba(0,0,0,0.06)" }}
          />
          <Bar dataKey="ingresos" name="ingresos" fill="#1F2937" radius={[4, 4, 0, 0]} maxBarSize={28} />
          <Bar dataKey="egresos" name="egresos" fill="#C81E1E" radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
    <details className="mt-3 text-xs"><summary className="min-h-11 cursor-pointer py-3 text-brand">Ver importes mensuales</summary><div className="overflow-x-auto"><table className="w-full text-left"><caption className="sr-only">Serie real en {currency}</caption><thead><tr><th className="py-2">Mes</th><th className="px-2 py-2">Ingresos</th><th className="px-2 py-2">Egresos</th></tr></thead><tbody>{data.map(p => <tr key={p.month} className="border-t border-gray-100"><th className="py-2 font-medium">{p.month}</th><td className="px-2 py-2">{formatMoney(p.ingresos, currency, 2)}</td><td className="px-2 py-2">{formatMoney(p.egresos, currency, 2)}</td></tr>)}</tbody></table></div></details>
    </>
  );
}
