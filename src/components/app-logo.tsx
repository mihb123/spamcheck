import { ShieldAlertIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export function AppLogo({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 font-semibold tracking-tight text-foreground", className)}>
      <ShieldAlertIcon aria-hidden className="size-[1.15em] text-risk-high" strokeWidth={2.25} />
      SpamCheck
    </span>
  );
}
