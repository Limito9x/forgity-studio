import type { PinDefinition } from "@/features/pipelines/types/pipelineGraphTypes";
import {
  STATIC_PIN_CATALOGUE,
  normalizePinType,
} from "@/features/pipelines/hooks/usePinCatalogue";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface PinCardItemProps {
  pin: PinDefinition;
  isSelected: boolean;
  onSelect: () => void;
  onDelete: (e: React.MouseEvent) => void;
  direction: "in" | "out";
}

function formatDefaultPreview(val: unknown): { text: string; isCollection: boolean } {
  if (Array.isArray(val)) return { text: `[${val.length} items]`, isCollection: true };
  if (typeof val === "object" && val !== null) {
    return { text: `{${Object.keys(val).length} keys}`, isCollection: true };
  }
  const s = String(val);
  return { text: s === "" ? '=""' : `=${s}`, isCollection: false };
}

export function PinCardItem({
  pin,
  isSelected,
  onSelect,
  onDelete,
  direction,
}: PinCardItemProps) {
  const normType = normalizePinType(pin.primitiveType);
  const catalogueItem = STATIC_PIN_CATALOGUE[normType] ?? STATIC_PIN_CATALOGUE.String;
  const isArray = (pin.cardinality as any) === 1 || (pin.cardinality as any) === "Array";
  const isMap = (pin.cardinality as any) === 2 || (pin.cardinality as any) === "Map";
  const displayType = isMap
    ? `Map<${catalogueItem.label}>`
    : `${catalogueItem.label}${isArray ? "[]" : ""}`;

  const hasDefault =
    direction === "in" && pin.defaultValue !== null && pin.defaultValue !== undefined;

  return (
    <div
      onClick={onSelect}
      className={cn(
        "group relative flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border bg-card/60 text-card-foreground cursor-pointer transition-colors duration-100",
        "hover:border-primary/40 hover:bg-muted/30",
        isSelected
          ? "border-primary ring-1 ring-primary/60 bg-primary/5"
          : "border-border/70"
      )}
    >
      {/* Left: color dot + pin id + required */}
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <span
          className="size-2 rounded-full shrink-0"
          style={{ backgroundColor: catalogueItem.handleColor }}
          title={displayType}
        />
        <span
          className="font-mono text-xs font-medium truncate text-foreground"
          title={pin.label && pin.label !== pin.id ? `${pin.id} — ${pin.label}` : pin.id}
        >
          {pin.id || "unnamed_pin"}
        </span>
        {direction === "in" && pin.isRequired && (
          <span className="text-[11px] text-destructive font-bold leading-none shrink-0" title="Required input">
            *
          </span>
        )}
      </div>

      {/* Right: default preview + type badge + delete */}
      <div className="flex items-center gap-1.5 shrink-0">
        {hasDefault && (() => {
          const preview = formatDefaultPreview(pin.defaultValue);
          const tooltipText =
            typeof pin.defaultValue === "object" && pin.defaultValue !== null
              ? JSON.stringify(pin.defaultValue, null, 2)
              : String(pin.defaultValue);
          return (
            <span
              className={cn(
                "text-[10px] font-mono truncate max-w-[100px] px-1.5 py-0.5 rounded",
                preview.isCollection
                  ? "bg-primary/10 text-primary border border-primary/20"
                  : "text-muted-foreground/85 bg-muted/40"
              )}
              title={`Default:\n${tooltipText}`}
            >
              {preview.text}
            </span>
          );
        })()}
        <Badge
          variant="outline"
          className={`text-[10px] px-1.5 py-0 h-5 font-mono shrink-0 ${catalogueItem.badgeStyle}`}
        >
          {displayType}
        </Badge>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-6 opacity-0 group-hover:opacity-100 transition text-muted-foreground hover:text-destructive hover:bg-destructive/10 shrink-0"
          onClick={(e) => {
            e.stopPropagation();
            onDelete(e);
          }}
          aria-label="Delete pin"
        >
          <Trash2 className="size-3" />
        </Button>
      </div>
    </div>
  );
}
