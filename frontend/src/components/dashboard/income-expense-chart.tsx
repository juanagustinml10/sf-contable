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
import { formatARS } from "@/lib/utils";

type Point = {
  month: string;
  ingresos: number;
  egresos: number;
};

export function IncomeExpenseChart({ data }: { data: Point[] }) {
  return (
    <div className="h-[280px] w-full sm:h-[320px]">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 10, left: -10, bottom: 0 }} barGap={6}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
          <XAxis dataKey="month" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "#6B7280" }} />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: "#6B7280" }}
            tickFormatter={(v: number) => `${Math.round(v / 1000000)}M`}
            width={42}
          />
          <Tooltip
            cursor={{ fill: "#F9FAFB" }}
            formatter={(value: number, name: string) => [formatARS(value), name === "ingresos" ? "Ingresos" : "Egresos"]}
            labelStyle={{ color: "#111827", fontWeight: 600 }}
            contentStyle={{ borderRadius: 10, border: "1px solid #E5E7EB", boxShadow: "0 4px 12px rgba(0,0,0,0.06)" }}
          />
          <Bar dataKey="ingresos" name="ingresos" fill="#1F2937" radius={[4, 4, 0, 0]} maxBarSize={28} />
          <Bar dataKey="egresos" name="egresos" fill="#D1D5DB" radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
