import { ArrowUpRight, ArrowDownRight, Minus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type StatCardProps = {
  label: string;
  value: string;
  detail: string;
  change?: string;
  trend?: "up" | "down" | "neutral";
  icon: React.ReactNode;
  accent?: "default" | "danger";
};

export function StatCard({ label, value, detail, change, trend = "neutral", icon, accent = "default" }: StatCardProps) {
  return (
    <Card className="overflow-hidden">
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm text-ink-muted">{label}</p>
            <p className={cn("mt-2 text-2xl font-semibold tracking-tight sm:text-[28px]", accent === "danger" ? "text-red-700" : "text-ink")}>
              {value}
            </p>
          </div>
          <div className={cn(
            "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg",
            accent === "danger" ? "bg-red-50 text-red-600" : "bg-gray-100 text-ink"
          )}>
            {icon}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          {change && (
            <span
              className={cn(
                "inline-flex items-center gap-1 font-medium",
                trend === "up" && "text-green-700",
                trend === "down" && "text-red-700",
                trend === "neutral" && "text-ink-muted"
              )}
            >
              {trend === "up" && <ArrowUpRight className="h-3.5 w-3.5" />}
              {trend === "down" && <ArrowDownRight className="h-3.5 w-3.5" />}
              {trend === "neutral" && <Minus className="h-3.5 w-3.5" />}
              {change}
            </span>
          )}
          <span className="text-ink-subtle">{detail}</span>
        </div>
      </CardContent>
    </Card>
  );
}
