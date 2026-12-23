"use client";

import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from "recharts";
import { formatARS } from "@/lib/utils";

type Point = {
  week: string;
  proyectado: number;
  esperado: number;
};

export function ForecastChart({ data }: { data: Point[] }) {
  return (
    <div className="h-[220px] w-full sm:h-[260px]">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#E5E7EB" />
          <XAxis dataKey="week" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "#6B7280" }} />
          <YAxis
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 12, fill: "#6B7280" }}
            tickFormatter={(v: number) => `${(v / 1000000).toFixed(1)}M`}
            width={42}
          />
          <Tooltip
            formatter={(value: number, name: string) => [formatARS(value), name === "proyectado" ? "Proyectado" : "Esperado"]}
            labelStyle={{ color: "#111827", fontWeight: 600 }}
            contentStyle={{ borderRadius: 10, border: "1px solid #E5E7EB", boxShadow: "0 4px 12px rgba(0,0,0,0.06)" }}
          />
          <Line type="monotone" dataKey="proyectado" stroke="#111827" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} />
          <Line type="monotone" dataKey="esperado" stroke="#C81E1E" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3 }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
