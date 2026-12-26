import { useState } from "react";
import type { PinDefinition } from "@/features/pipelines/types/pipelineGraphTypes";
import { PinCardItem } from "./PinCardItem";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Plus, ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

interface PinCardListProps {
  inputs: PinDefinition[];
  outputs: PinDefinition[];
  selectedPin: {
    pin: PinDefinition;
    direction: "in" | "out";
    index: number;
  } | null;
  onSelectPin: (selection: { pin: PinDefinition; direction: "in" | "out"; index: number } | null) => void;
  onAddInput: () => void;
  onDeleteInput: (index: number) => void;
  onAddOutput: () => void;
  onDeleteOutput: (index: number) => void;
}

type PinFilterTab = "inputs" | "outputs" | "all";

export function PinCardList({
  inputs,
  outputs,
  selectedPin,
  onSelectPin,
  onAddInput,
  onDeleteInput,
  onAddOutput,
  onDeleteOutput,
}: PinCardListProps) {
  const [filter, setFilter] = useState<PinFilterTab>("inputs");

  const showInputs = filter === "inputs" || filter === "all";
  const showOutputs = filter === "outputs" || filter === "all";

  return (
    <Card className="border shadow-xs bg-card">
      {/* Compact Toolbar: Segmented Filter + Add Action */}
      <div className="px-3 py-2 border-b flex flex-wrap items-center justify-between gap-2 bg-muted/20">
        <div className="flex items-center bg-muted/60 p-0.5 rounded-lg border border-border/60 gap-0.5">
          {(
            [
              { key: "inputs", label: "Inputs", count: inputs.length, icon: ArrowDownLeft, color: "text-blue-500" },
              { key: "outputs", label: "Outputs", count: outputs.length, icon: ArrowUpRight, color: "text-emerald-500" },
              { key: "all", label: "All", count: inputs.length + outputs.length, icon: null, color: "" },
            ] as const
          ).map(({ key, label, count, icon: Icon, color }) => {
            const active = filter === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={cn(
                  "flex items-center gap-1.5 px-2.5 py-1 text-xs rounded-md transition-colors select-none",
                  active
                    ? "bg-background text-foreground font-semibold shadow-xs border border-border/50"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {Icon && <Icon className={cn("size-3", active ? color : "text-muted-foreground")} />}
                <span>{label}</span>
                <span className="text-[10px] font-mono text-muted-foreground">({count})</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {showInputs && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs gap-1"
              onPress={onAddInput}
            >
              <Plus className="size-3" /> Input
            </Button>
          )}
          {showOutputs && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2 text-xs gap-1"
              onPress={onAddOutput}
            >
              <Plus className="size-3" /> Output
            </Button>
          )}
        </div>
      </div>

      <CardContent className="p-2.5 space-y-3">
        {showInputs && (
          <div className="space-y-1.5">
            {filter === "all" && (
              <div className="flex items-center gap-1.5 px-1 pt-0.5 text-[11px] font-semibold text-muted-foreground">
                <ArrowDownLeft className="size-3 text-blue-500" />
                <span>Inputs ({inputs.length})</span>
              </div>
            )}
            {inputs.length === 0 ? (
              <div className="text-[11px] text-muted-foreground text-center py-5 border border-dashed rounded-md bg-muted/5">
                No input pins detected. Click &quot;+ Input&quot; to define parameters.
              </div>
            ) : (
              <div className="space-y-1">
                {inputs.map((pin, index) => {
                  const isSelected =
                    selectedPin?.direction === "in" && selectedPin.index === index;
                  return (
                    <PinCardItem
                      key={`in-${index}`}
                      pin={pin}
                      direction="in"
                      isSelected={isSelected}
                      onSelect={() => onSelectPin({ pin, direction: "in", index })}
                      onDelete={() => onDeleteInput(index)}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}

        {showOutputs && (
          <div className="space-y-1.5">
            {filter === "all" && (
              <div className="flex items-center gap-1.5 px-1 pt-1 border-t border-border/50 text-[11px] font-semibold text-muted-foreground">
                <ArrowUpRight className="size-3 text-emerald-500" />
                <span>Outputs ({outputs.length})</span>
              </div>
            )}
            {outputs.length === 0 ? (
              <div className="text-[11px] text-muted-foreground text-center py-5 border border-dashed rounded-md bg-muted/5">
                No output pins detected. Click &quot;+ Output&quot; to define return keys.
              </div>
            ) : (
              <div className="space-y-1">
                {outputs.map((pin, index) => {
                  const isSelected =
                    selectedPin?.direction === "out" && selectedPin.index === index;
                  return (
                    <PinCardItem
                      key={`out-${index}`}
                      pin={pin}
                      direction="out"
                      isSelected={isSelected}
                      onSelect={() => onSelectPin({ pin, direction: "out", index })}
                      onDelete={() => onDeleteOutput(index)}
                    />
                  );
                })}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
