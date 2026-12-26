import type { PinDefinition } from "@/features/pipelines/types/pipelineGraphTypes";
import { Badge } from "@/components/ui/badge";
import {
  STATIC_PIN_CATALOGUE,
  normalizePinType,
} from "@/features/pipelines/hooks/usePinCatalogue";

interface PinBadgeProps {
  pin: PinDefinition;
  direction?: "in" | "out";
  compact?: boolean;
}

export function PinBadge({ pin, direction = "in", compact = false }: PinBadgeProps) {
  const normType = normalizePinType(pin.primitiveType);
  const isArray = (pin.cardinality as any) === 1 || (pin.cardinality as any) === "Array";
  const isMap = (pin.cardinality as any) === 2 || (pin.cardinality as any) === "Map";
  const visual = STATIC_PIN_CATALOGUE[normType] ?? STATIC_PIN_CATALOGUE.String;
  const typeInfo = { name: visual.label.toLowerCase(), color: visual.badgeStyle };
  const displayType = isMap ? `Map<${typeInfo.name}>` : `${typeInfo.name}${isArray ? "[]" : ""}`;

  if (compact) {
    return (
      <div className="inline-flex items-center gap-1 rounded bg-muted/40 px-1.5 py-0.5 text-[10px] border border-border/40 max-w-full">
        <span className="font-mono text-foreground font-medium truncate max-w-[85px]" title={pin.label || pin.id}>
          {pin.label || pin.id}
        </span>
        <span className={`text-[9px] font-mono px-1 py-0 rounded ${typeInfo.color}`}>
          {displayType}
        </span>
        {direction === "in" && pin.isRequired && (
          <span className="text-[10px] text-destructive font-bold leading-none">*</span>
        )}
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-1.5 text-xs">
      <span className="font-mono text-foreground font-medium">{pin.label || pin.id}</span>
      <Badge variant="outline" className={`text-[10px] px-1.5 py-0 font-mono ${typeInfo.color}`}>
        {displayType}
      </Badge>
      {direction === "in" && pin.isRequired && (
        <span className="text-[10px] text-destructive font-semibold">*</span>
      )}
      {direction === "in" && pin.defaultValue !== undefined && pin.defaultValue !== null && (
        <span className="text-[10px] text-muted-foreground font-mono truncate max-w-[80px]">
          ={Array.isArray(pin.defaultValue)
            ? `[${pin.defaultValue.length} items]`
            : typeof pin.defaultValue === "object"
              ? `{${Object.keys(pin.defaultValue).length} keys}`
              : String(pin.defaultValue)}
        </span>
      )}
    </div>
  );
}
