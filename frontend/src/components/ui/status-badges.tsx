import { cn } from "@/lib/utils";
import { domainBadgeMeta, rtfBadgeMeta, verificationBadgeMeta } from "@/lib/facets";
import { DomainIcon, RtfIcon, VerificationIcon } from "@/components/ui/phm-icons";

export function DomainBadge({ domain, seq }: { domain: string; seq?: number | null }) {
  const meta = domainBadgeMeta(domain);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[0.7rem] font-medium leading-tight whitespace-nowrap",
        meta.badgeClass
      )}
    >
      <DomainIcon domain={domain} className="h-3.5 w-3.5 shrink-0" />
      <span>{domain}</span>
      {seq ? <span className="tabular-nums opacity-75">#{seq}</span> : null}
    </span>
  );
}

export function RtfBadge({ rtf, domain = "" }: { rtf: string; domain?: string }) {
  const meta = rtfBadgeMeta(rtf, domain);
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[0.7rem] font-medium leading-tight whitespace-nowrap",
        meta.badgeClass
      )}
    >
      <RtfIcon rtf={meta.tone} className="h-3 w-3 shrink-0" />
      <span>{meta.label}</span>
    </span>
  );
}

export function VerificationBadge({ status }: { status: string }) {
  const meta = verificationBadgeMeta(status);
  if (!meta) return null;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[0.7rem] font-medium leading-tight whitespace-nowrap",
        meta.badgeClass
      )}
    >
      <VerificationIcon status={meta.kind} className="h-3.5 w-3.5 shrink-0" />
      <span>{meta.label}</span>
    </span>
  );
}
