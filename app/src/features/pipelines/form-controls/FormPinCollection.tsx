import { useEffect, useMemo, useState } from "react";
import type { FieldValues } from "react-hook-form";
import { Braces, Check, Copy, List, Plus, RotateCcw, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { BaseFormField } from "@/components/form-controls/BaseFormField";
import type { BaseFormControlProps, OmitFormProps } from "@/components/form-controls/type";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export type CollectionModeKind = "map" | "array";

export interface FormPinCollectionProps<T extends FieldValues>
  extends BaseFormControlProps<T>,
    OmitFormProps<React.HTMLAttributes<HTMLDivElement>> {
  modeKind: CollectionModeKind;
  pinDefaultValue?: unknown;
  placeholder?: string;
  isDisabled?: boolean;
}

function isPlainObject(val: unknown): val is Record<string, unknown> {
  return typeof val === "object" && val !== null && !Array.isArray(val);
}

function hasNestedValues(val: unknown): boolean {
  if (isPlainObject(val)) {
    return Object.values(val).some((v) => typeof v === "object" && v !== null);
  }
  if (Array.isArray(val)) {
    return val.some((v) => typeof v === "object" && v !== null);
  }
  return false;
}

function safePrettyJson(val: unknown, fallback: string): string {
  try {
    return JSON.stringify(val, null, 2) ?? fallback;
  } catch {
    return fallback;
  }
}

function cloneJsonValue<T>(val: T): T {
  try {
    return JSON.parse(JSON.stringify(val));
  } catch {
    return val;
  }
}

function formatScalarOrJson(val: unknown): string {
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val;
  if (typeof val === "number" || typeof val === "boolean") return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function parseCellValue(raw: string, previousVal: unknown): unknown {
  const trimmed = raw.trim();
  // Preserve structured JSON if user edits a nested value or enters JSON object/array
  if (
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))
  ) {
    try {
      return JSON.parse(trimmed);
    } catch {
      return raw;
    }
  }
  if (typeof previousVal === "boolean") {
    if (trimmed === "true") return true;
    if (trimmed === "false") return false;
  }
  if (typeof previousVal === "number" && trimmed !== "" && !Number.isNaN(Number(trimmed))) {
    return Number(trimmed);
  }
  return raw;
}

export interface PinCollectionEditorProps {
  modeKind: CollectionModeKind;
  value: unknown;
  pinDefaultValue?: unknown;
  onChange: (nextVal: unknown) => void;
  placeholder?: string;
  isDisabled?: boolean;
}

export function PinCollectionEditor({
  modeKind,
  value,
  pinDefaultValue,
  onChange,
  placeholder,
  isDisabled,
}: PinCollectionEditorProps) {
  const fallbackEmpty = modeKind === "map" ? {} : [];
  const effectiveValue = useMemo(() => {
    if (value !== undefined && value !== null) {
      if (modeKind === "map" && isPlainObject(value)) return value;
      if (modeKind === "array" && Array.isArray(value)) return value;
    }
    if (pinDefaultValue !== undefined && pinDefaultValue !== null) {
      if (modeKind === "map" && isPlainObject(pinDefaultValue)) return pinDefaultValue;
      if (modeKind === "array" && Array.isArray(pinDefaultValue)) return pinDefaultValue;
    }
    return fallbackEmpty;
  }, [value, pinDefaultValue, modeKind]);

  const [viewMode, setViewMode] = useState<"visual" | "json">(() =>
    hasNestedValues(effectiveValue) ? "json" : "visual"
  );
  const [jsonText, setJsonText] = useState<string>(() =>
    safePrettyJson(effectiveValue, modeKind === "map" ? "{}" : "[]")
  );
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [newArrayInput, setNewArrayInput] = useState("");

  // Sync external value changes into JSON buffer when not in an invalid edit state
  const serializedExternal = useMemo(
    () => safePrettyJson(effectiveValue, modeKind === "map" ? "{}" : "[]"),
    [effectiveValue, modeKind]
  );

  useEffect(() => {
    if (!jsonError) {
      setJsonText(serializedExternal);
    }
  }, [serializedExternal, jsonError]);

  const hasPinDefault =
    pinDefaultValue !== undefined &&
    pinDefaultValue !== null &&
    ((modeKind === "map" && isPlainObject(pinDefaultValue)) ||
      (modeKind === "array" && Array.isArray(pinDefaultValue)));

  const isDifferentFromDefault = useMemo(() => {
    if (!hasPinDefault) return false;
    return JSON.stringify(effectiveValue) !== JSON.stringify(pinDefaultValue);
  }, [hasPinDefault, effectiveValue, pinDefaultValue]);

  const handleJsonChange = (nextText: string) => {
    setJsonText(nextText);
    const trimmed = nextText.trim();
    if (!trimmed) {
      setJsonError(null);
      onChange(modeKind === "map" ? {} : []);
      return;
    }
    try {
      const parsed = JSON.parse(trimmed);
      if (modeKind === "map" && !isPlainObject(parsed)) {
        setJsonError("Expected a JSON object ({ ... }) for Map pin.");
        return;
      }
      if (modeKind === "array" && !Array.isArray(parsed)) {
        setJsonError("Expected a JSON array ([ ... ]) for Array pin.");
        return;
      }
      setJsonError(null);
      onChange(parsed);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : "Invalid JSON syntax");
    }
  };

  const handleFormatJson = () => {
    try {
      const parsed = JSON.parse(jsonText.trim() || (modeKind === "map" ? "{}" : "[]"));
      if (modeKind === "map" && !isPlainObject(parsed)) {
        setJsonError("Expected a JSON object ({ ... }).");
        return;
      }
      if (modeKind === "array" && !Array.isArray(parsed)) {
        setJsonError("Expected a JSON array ([ ... ]).");
        return;
      }
      const formatted = JSON.stringify(parsed, null, 2);
      setJsonText(formatted);
      setJsonError(null);
      onChange(parsed);
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : "Cannot format invalid JSON");
    }
  };

  const handleCopyJson = async () => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      toast.error("Failed to copy JSON to clipboard.");
    }
  };

  const handleResetDefault = () => {
    if (!hasPinDefault) return;
    const cloned = cloneJsonValue(pinDefaultValue);
    setJsonError(null);
    setJsonText(safePrettyJson(cloned, modeKind === "map" ? "{}" : "[]"));
    onChange(cloned);
  };

  // Visual Map handlers
  const mapEntries = isPlainObject(effectiveValue) ? Object.entries(effectiveValue) : [];
  const handleMapAddRow = () => {
    const base = isPlainObject(effectiveValue) ? { ...effectiveValue } : {};
    let idx = Object.keys(base).length + 1;
    let candidate = `key_${idx}`;
    while (candidate in base) {
      idx += 1;
      candidate = `key_${idx}`;
    }
    base[candidate] = "";
    onChange(base);
  };

  const handleMapRenameKey = (oldKey: string, newKey: string) => {
    if (!isPlainObject(effectiveValue)) return;
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(effectiveValue)) {
      next[k === oldKey ? newKey : k] = v;
    }
    onChange(next);
  };

  const handleMapChangeValue = (key: string, rawVal: string) => {
    if (!isPlainObject(effectiveValue)) return;
    onChange({
      ...effectiveValue,
      [key]: parseCellValue(rawVal, effectiveValue[key]),
    });
  };

  const handleMapRemoveKey = (key: string) => {
    if (!isPlainObject(effectiveValue)) return;
    const next = { ...effectiveValue };
    delete next[key];
    onChange(next);
  };

  // Visual Array handlers
  const arrayItems = Array.isArray(effectiveValue) ? effectiveValue : [];
  const handleArrayAdd = () => {
    const trimmed = newArrayInput.trim();
    if (!trimmed) return;
    onChange([...arrayItems, parseCellValue(trimmed, "")]);
    setNewArrayInput("");
  };

  const handleArrayRemove = (index: number) => {
    onChange(arrayItems.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-2">
      {/* Toolbar: Visual | JSON toggle + quick actions */}
      <div className="flex items-center justify-between gap-2">
        <div className="inline-flex items-center rounded-md border border-border/70 bg-muted/40 p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => {
              if (jsonError) {
                toast.error("Fix JSON syntax errors before switching to Visual mode.");
                return;
              }
              setViewMode("visual");
            }}
            className={cn(
              "inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors cursor-pointer",
              viewMode === "visual"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <List className="size-3" />
            <span>Visual</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode("json")}
            className={cn(
              "inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors cursor-pointer",
              viewMode === "json"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <Braces className="size-3" />
            <span>JSON</span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          {viewMode === "json" && (
            <>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onPress={handleFormatJson}
                isDisabled={isDisabled}
                className="h-6 px-1.5 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
              >
                <Sparkles className="size-3" />
                <span>Format</span>
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onPress={handleCopyJson}
                className="h-6 px-1.5 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
              >
                {copied ? <Check className="size-3 text-emerald-500" /> : <Copy className="size-3" />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </Button>
            </>
          )}
          {hasPinDefault && isDifferentFromDefault && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onPress={handleResetDefault}
              isDisabled={isDisabled}
              className="h-6 px-1.5 text-[11px] gap-1 text-amber-500 hover:text-amber-400"
            >
              <RotateCcw className="size-3" />
              <span>Reset</span>
            </Button>
          )}
        </div>
      </div>

      {/* JSON Mode */}
      {viewMode === "json" ? (
        <div className="space-y-1.5">
          <textarea
            value={jsonText}
            onChange={(e) => handleJsonChange(e.target.value)}
            disabled={isDisabled}
            spellCheck={false}
            rows={Math.min(14, Math.max(4, jsonText.split("\n").length + 1))}
            className={cn(
              "w-full rounded-md border bg-card/70 p-2.5 font-mono text-xs leading-relaxed text-foreground focus:outline-none focus:ring-1 resize-y",
              jsonError
                ? "border-destructive/80 focus:ring-destructive"
                : "border-border/80 focus:ring-primary"
            )}
            placeholder={modeKind === "map" ? '{\n  "key": "value"\n}' : '[\n  "item1"\n]'}
          />
          {jsonError && (
            <p className="text-[11px] font-mono text-destructive leading-snug">
              JSON Error: {jsonError}
            </p>
          )}
        </div>
      ) : modeKind === "map" ? (
        /* Visual Mode: Map */
        <div className="space-y-2">
          {mapEntries.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border/70 bg-card/30 p-3 text-center">
              <p className="text-[11px] text-muted-foreground mb-2">No map entries yet.</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onPress={handleMapAddRow}
                isDisabled={isDisabled}
                className="h-7 gap-1 text-xs"
              >
                <Plus className="size-3" />
                <span>Add Entry</span>
              </Button>
            </div>
          ) : (
            <div className="space-y-1.5">
              {mapEntries.map(([k, v], idx) => (
                <div key={`${idx}_${k}`} className="grid grid-cols-[1fr_1.3fr_auto] gap-1.5 items-center">
                  <Input
                    type="text"
                    value={k}
                    disabled={isDisabled}
                    onChange={(e) => handleMapRenameKey(k, e.target.value)}
                    placeholder="Key"
                    className="h-8 text-xs font-mono"
                  />
                  <Input
                    type="text"
                    value={formatScalarOrJson(v)}
                    disabled={isDisabled}
                    onChange={(e) => handleMapChangeValue(k, e.target.value)}
                    placeholder="Value or JSON"
                    className="h-8 text-xs font-mono"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onPress={() => handleMapRemoveKey(k)}
                    isDisabled={isDisabled}
                    className="size-7 text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-3.5" />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onPress={handleMapAddRow}
                isDisabled={isDisabled}
                className="h-7 gap-1 text-xs w-full border-dashed"
              >
                <Plus className="size-3" />
                <span>Add Entry</span>
              </Button>
            </div>
          )}
        </div>
      ) : (
        /* Visual Mode: Array */
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {arrayItems.map((item, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1 rounded-md border border-border/70 bg-muted/60 px-2 py-0.5 text-xs font-mono text-foreground max-w-full"
              >
                <span className="truncate max-w-[220px]">{formatScalarOrJson(item)}</span>
                {!isDisabled && (
                  <button
                    type="button"
                    onClick={() => handleArrayRemove(idx)}
                    className="text-muted-foreground hover:text-destructive cursor-pointer"
                  >
                    <X className="size-3" />
                  </button>
                )}
              </span>
            ))}
          </div>
          {!isDisabled && (
            <div className="flex items-center gap-1.5">
              <Input
                type="text"
                value={newArrayInput}
                onChange={(e) => setNewArrayInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleArrayAdd();
                  }
                }}
                placeholder={placeholder || "Type item and press Enter..."}
                className="h-8 text-xs font-mono flex-1"
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onPress={handleArrayAdd}
                className="h-8 px-2 text-xs gap-1"
              >
                <Plus className="size-3" />
                <span>Add</span>
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function FormPinCollection<T extends FieldValues>({
  modeKind,
  pinDefaultValue,
  placeholder,
  isDisabled,
  ...rest
}: FormPinCollectionProps<T>) {
  return (
    <BaseFormField
      {...rest}
      render={(field) => (
        <PinCollectionEditor
          modeKind={modeKind}
          value={field.value}
          pinDefaultValue={pinDefaultValue}
          onChange={field.onChange}
          placeholder={placeholder}
          isDisabled={isDisabled}
        />
      )}
    />
  );
}
