import { useEffect, useState } from "react";
import { Tag, Type, Cpu, Info, FileText, Package, ChevronDown, ChevronRight, SlidersHorizontal } from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { PinCardList } from "../../node-editor/PinCardList";
import { PinConfigInspector } from "../../node-editor/PinConfigInspector";
import {
  PinPrimitiveType,
  PinCardinality,
  type AnalyzedCustomNodeDto,
  type PinDefinition,
} from "@/features/pipelines/types/pipelineGraphTypes";

interface VisualPinMapperTabProps {
  node: AnalyzedCustomNodeDto;
  onUpdateNode: (updates: Partial<AnalyzedCustomNodeDto>) => void;
}

export function VisualPinMapperTab({
  node,
  onUpdateNode,
}: VisualPinMapperTabProps) {
  const [selectedPin, setSelectedPin] = useState<{
    pin: PinDefinition;
    direction: "in" | "out";
    index: number;
  } | null>(null);
  const [isMetadataOpen, setIsMetadataOpen] = useState(false);

  useEffect(() => {
    setSelectedPin(null);
  }, [node.key]);

  const inputs = (node.inputs ?? []) as PinDefinition[];
  const outputs = (node.outputs ?? []) as PinDefinition[];
  const dependencies = Array.isArray((node as any).dependencies) ? (node as any).dependencies : [];

  const inputDiffs = node.inputPinDiffs ?? [];
  const outputDiffs = node.outputPinDiffs ?? [];
  const hasDiffs = inputDiffs.length > 0 || outputDiffs.length > 0;

  // Pin Handlers
  const handleAddInput = () => {
    const newPin: PinDefinition = {
      id: `param_${inputs.length + 1}`,
      name: `param_${inputs.length + 1}`,
      direction: "Input",
      label: `Param ${inputs.length + 1}`,
      primitiveType: PinPrimitiveType.String,
      cardinality: PinCardinality.Single,
      isRequired: true,
      defaultValue: null,
    };
    const newInputs = [...inputs, newPin];
    onUpdateNode({ inputs: newInputs as any });
    setSelectedPin({ pin: newPin, direction: "in", index: newInputs.length - 1 });
  };

  const handleDeleteInput = (index: number) => {
    const newInputs = inputs.filter((_, i) => i !== index);
    onUpdateNode({ inputs: newInputs as any });
    if (selectedPin?.direction === "in" && selectedPin.index === index) {
      setSelectedPin(null);
    }
  };

  const handleAddOutput = () => {
    const newPin: PinDefinition = {
      id: `output_${outputs.length + 1}`,
      name: `output_${outputs.length + 1}`,
      direction: "Output",
      label: `Output ${outputs.length + 1}`,
      primitiveType: PinPrimitiveType.String,
      cardinality: PinCardinality.Single,
      isRequired: true,
    };
    const newOutputs = [...outputs, newPin];
    onUpdateNode({ outputs: newOutputs as any });
    setSelectedPin({ pin: newPin, direction: "out", index: newOutputs.length - 1 });
  };

  const handleDeleteOutput = (index: number) => {
    const newOutputs = outputs.filter((_, i) => i !== index);
    onUpdateNode({ outputs: newOutputs as any });
    if (selectedPin?.direction === "out" && selectedPin.index === index) {
      setSelectedPin(null);
    }
  };

  const handleUpdateActivePin = (updated: PinDefinition) => {
    if (!selectedPin) return;

    if (selectedPin.direction === "in") {
      const newInputs = inputs.map((p, i) => (i === selectedPin.index ? updated : p));
      onUpdateNode({ inputs: newInputs as any });
    } else {
      const newOutputs = outputs.map((p, i) => (i === selectedPin.index ? updated : p));
      onUpdateNode({ outputs: newOutputs as any });
    }

    setSelectedPin({ ...selectedPin, pin: updated });
  };

  return (
    <div className="w-full space-y-4">
      {/* Collapsible Node Metadata Bar */}
      <Card className="border border-border/80 shadow-xs bg-card">
        <div className="px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <SlidersHorizontal className="size-3.5 text-muted-foreground shrink-0" />
            <span className="text-xs font-semibold text-foreground shrink-0">
              Node Metadata
            </span>
            {node.description && (
              <span className="text-xs text-muted-foreground truncate">
                — {node.description}
              </span>
            )}
            {dependencies.length > 0 && (
              <div className="flex items-center gap-1 shrink-0 ml-1">
                <Package className="size-3 text-primary" />
                {dependencies.slice(0, 3).map((dep: any, idx: number) => (
                  <Badge
                    key={idx}
                    variant="outline"
                    className="text-[10px] px-1.5 py-0 h-4 font-mono bg-primary/5 text-primary border-primary/20"
                  >
                    {dep.packageName || dep.module}
                  </Badge>
                ))}
                {dependencies.length > 3 && (
                  <span className="text-[10px] text-muted-foreground font-mono">
                    +{dependencies.length - 3}
                  </span>
                )}
              </div>
            )}
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            onPress={() => setIsMetadataOpen((prev) => !prev)}
            className="h-7 px-2 text-xs gap-1 text-muted-foreground hover:text-foreground shrink-0"
          >
            {isMetadataOpen ? (
              <>
                <ChevronDown className="size-3.5" />
                Hide Metadata
              </>
            ) : (
              <>
                <ChevronRight className="size-3.5" />
                Edit Metadata
              </>
            )}
          </Button>
        </div>

        {isMetadataOpen && (
          <CardContent className="px-3.5 pb-3.5 pt-2 border-t border-border/60 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {/* Display Title */}
              <div className="space-y-1">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <Type className="size-3 text-muted-foreground" />
                  Display Title
                </Label>
                <Input
                  placeholder="e.g. Generate UV Maps"
                  value={node.suggestedLabel || ""}
                  onChange={(e) => onUpdateNode({ suggestedLabel: e.target.value })}
                  className="h-8 text-xs"
                />
              </div>

              {/* Node Identifier / Key */}
              <div className="space-y-1">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <Tag className="size-3 text-primary" />
                  Node Key <span className="text-destructive">*</span>
                </Label>
                <Input
                  placeholder="e.g. generate_uv_maps"
                  value={node.suggestedName || node.key || ""}
                  onChange={(e) => onUpdateNode({ suggestedName: e.target.value })}
                  className="h-8 text-xs font-mono"
                />
              </div>

              {/* Runtime Executor */}
              <div className="space-y-1">
                <Label className="text-xs font-semibold flex items-center gap-1.5">
                  <Cpu className="size-3 text-primary" />
                  Runtime Executor
                </Label>
                <Select
                  selectedKey={node.executor?.toLowerCase() || "blender"}
                  onSelectionChange={(key) =>
                    onUpdateNode({ executor: String(key) })
                  }
                >
                  <SelectTrigger className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem id="blender">Blender Worker (bpy)</SelectItem>
                    <SelectItem id="unreal">Unreal Engine Worker (unreal)</SelectItem>
                    <SelectItem id="python">Native Python 3 Worker</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Node Description */}
            <div className="space-y-1">
              <Label className="text-xs font-semibold flex items-center gap-1.5">
                <FileText className="size-3 text-primary" />
                Documentation / Description
              </Label>
              <Textarea
                placeholder="Detailed description or markdown documentation extracted from docstrings..."
                value={node.description || ""}
                onChange={(e) => onUpdateNode({ description: e.target.value })}
                className="text-xs min-h-[56px] leading-relaxed resize-y font-sans"
              />
            </div>

            {/* External Dependencies full list */}
            {dependencies.length > 0 && (
              <div className="flex items-center gap-2 pt-1.5 border-t border-border/50 text-xs">
                <span className="text-[11px] text-muted-foreground font-semibold flex items-center gap-1 shrink-0">
                  <Package className="size-3.5 text-primary" />
                  External Dependencies:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {dependencies.map((dep: any, idx: number) => (
                    <Badge key={idx} variant="outline" className="text-[10px] font-mono bg-primary/5 text-primary border-primary/20">
                      {dep.packageName || dep.module}
                    </Badge>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        )}
      </Card>

      {/* Diffs Summary Banner (if override and has changes) */}
      {hasDiffs && (
        <div className="p-3 rounded-lg border border-amber-500/30 bg-amber-500/5 space-y-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-700 dark:text-amber-300">
            <Info className="size-3.5" />
            Detected Pin Specification Changes vs Existing Version
          </div>
          <div className="flex flex-wrap gap-1.5">
            {inputDiffs.map((d, i) => (
              <Badge
                key={`in-diff-${i}`}
                variant="outline"
                className={cn(
                  "text-[10px] font-mono",
                  d.diffKind === "Added" &&
                    "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                  d.diffKind === "Removed" &&
                    "border-destructive/40 bg-destructive/10 text-destructive",
                  d.diffKind === "TypeChanged" &&
                    "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                )}
              >
                [In] {d.diffKind === "Added" ? "+" : d.diffKind === "Removed" ? "-" : "~"}{" "}
                {d.label || d.pinId} ({d.primitiveType})
              </Badge>
            ))}
            {outputDiffs.map((d, i) => (
              <Badge
                key={`out-diff-${i}`}
                variant="outline"
                className={cn(
                  "text-[10px] font-mono",
                  d.diffKind === "Added" &&
                    "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                  d.diffKind === "Removed" &&
                    "border-destructive/40 bg-destructive/10 text-destructive",
                  d.diffKind === "TypeChanged" &&
                    "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400"
                )}
              >
                [Out] {d.diffKind === "Added" ? "+" : d.diffKind === "Removed" ? "-" : "~"}{" "}
                {d.label || d.pinId} ({d.primitiveType})
              </Badge>
            ))}
          </div>
        </div>
      )}

      {/* Two-pane Master-Detail Architecture (PinCardList + PinConfigInspector) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left Column: Compact Pin List */}
        <div className="lg:col-span-6">
          <PinCardList
            inputs={inputs}
            outputs={outputs}
            selectedPin={selectedPin}
            onSelectPin={setSelectedPin}
            onAddInput={handleAddInput}
            onDeleteInput={handleDeleteInput}
            onAddOutput={handleAddOutput}
            onDeleteOutput={handleDeleteOutput}
          />
        </div>

        {/* Right Column: Pin Inspector Panel */}
        <div className="lg:col-span-6 sticky top-2">
          <PinConfigInspector
            selectedPin={selectedPin}
            onUpdatePin={handleUpdateActivePin}
            onClose={() => setSelectedPin(null)}
          />
        </div>
      </div>
    </div>
  );
}
