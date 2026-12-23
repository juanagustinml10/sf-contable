import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

type BrandProps = {
  href?: string;
  showTagline?: boolean;
  compact?: boolean;
  className?: string;
};

export function Brand({ href = "/dashboard", showTagline = true, compact = false, className }: BrandProps) {
  return (
    <Link href={href} className={cn("flex items-center gap-3", className)}>
      <div className="relative h-10 w-10 overflow-hidden rounded-lg border border-surface-border bg-white">
        <Image
          src="/logo-sf-motos.jpeg"
          alt="Logo SF MOTOS"
          fill
          className="object-contain p-0.5"
          sizes="40px"
          priority
        />
      </div>
      <div className="min-w-0">
        <p className={cn("font-semibold tracking-tight text-ink", compact ? "text-sm" : "text-base")}>
          SF MOTOS
        </p>
        {showTagline && (
          <p className="truncate text-[11px] leading-4 text-ink-muted">
            Intelligence · Gestión empresarial
          </p>
        )}
      </div>
    </Link>
  );
}
