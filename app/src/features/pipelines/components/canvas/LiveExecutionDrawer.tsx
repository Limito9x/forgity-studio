import { useState, useMemo, useEffect } from "react";
import { usePipelineExecution, usePipelineExecutions, useNodeExecutions } from "../../hooks/usePipelineGraph";
import type { PipelineExecutionDto, NodeExecutionDto } from "../../hooks/usePipelineGraph";
import { useCancelPipelineExecution } from "../../hooks/usePipelines";
import { useOptionalPipelineWorkspace } from "../../context/PipelineWorkspaceContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import {
  Terminal,
  X,
  Loader2,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Clock,
  History,
  Copy,
  Check,
  Maximize2,
  Minimize2,
  ChevronRight,
  RefreshCw,
  Layers,
  Code2,
  FileText,
  ChevronDown,
  ChevronUp,
  Square,
  Minus,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface LocalExecutionRunRow {
  runId: string;
  pipelineId: string;
  pipelineKind: string;
  status: string;
  startedAtMs: number;
  completedAtMs?: number | null;
  durationMs?: number | null;
  errorMessage?: string | null;
  warningsJson?: string | null;
}

interface LocalExecutionWarningItem {
  nodeId: string;
  code: string;
  message: string;
  timestampMs: number;
}

interface LocalExecutionNodeRow {
  runId: string;
  nodeId: string;
  nodeType: string;
  label?: string | null;
  status: string;
  startedAtMs: number;
  completedAtMs?: number | null;
  offsetMs: number;
  durationMs?: number | null;
  batchCompleted?: number | null;
  batchTotal?: number | null;
  errorMessage?: string | null;
  inputsJson?: string | null;
  outputsJson?: string | null;
}

interface LocalExecutionDetail {
  run: LocalExecutionRunRow;
  nodes: LocalExecutionNodeRow[];
}

function formatDateTimeShort(ms?: number | null): string {
  if (!ms) return "—";
  const d = new Date(ms);
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatJsonBlock(raw?: string | null): string {
  if (!raw || !raw.trim()) return "{}";
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

function formatDurationMs(ms?: number | null): string {
  if (ms == null || ms < 0) return "—";
  if (ms < 1000) return `${ms}ms`;
  const secs = ms / 1000;
  if (secs < 60) return `${secs.toFixed(1)}s`;
  const mins = Math.floor(secs / 60);
  const remSecs = Math.round(secs % 60);
  return `${mins}m ${remSecs}s`;
}

interface LiveExecutionDrawerProps {
  pipelineId: string;
  rootPath?: string | null;
  executionId: string | null;
  onSelectExecution?: (id: string) => void;
  onClose: () => void;
  defaultTab?: "history" | "inspect" | "warnings" | "logs";
  localLogs?: Array<{ runId: string; line: string; stream?: string; nodeId?: string | null }>;
  localWarnings?: LocalExecutionWarningItem[];
  localRunStatus?: "idle" | "running" | "succeeded" | "failed";
  localRunError?: string | null;
  liveNodeStatuses?: Record<string, "idle" | "waiting" | "running" | "succeeded" | "failed">;
  liveNodeOutputs?: Record<string, Record<string, any>>;
  liveNodeErrors?: Record<string, string | null>;
  nodes?: Array<{ id: string; data?: any }>;
}

export function LiveExecutionDrawer({
  pipelineId,
  rootPath,
  executionId,
  onSelectExecution,
  onClose,
  defaultTab = "inspect",
  localLogs = [],
  localWarnings = [],
  localRunStatus = "idle",
  localRunError = null,
  liveNodeStatuses = {},
  liveNodeOutputs = {},
  liveNodeErrors = {},
  nodes = [],
}: LiveExecutionDrawerProps) {
  const [activeTab, setActiveTab] = useState<"history" | "inspect" | "warnings" | "logs">(defaultTab);
  const [isExpanded, setIsExpanded] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [isCopied, setIsCopied] = useState(false);
  const [expandedNodeIds, setExpandedNodeIds] = useState<Set<string>>(new Set());
  const [localRuns, setLocalRuns] = useState<LocalExecutionRunRow[]>([]);
  const [isLocalHistoryLoading, setIsLocalHistoryLoading] = useState(false);
  const [selectedLocalDetail, setSelectedLocalDetail] = useState<LocalExecutionDetail | null>(null);
  const [selectedBreakdownNodeId, setSelectedBreakdownNodeId] = useState<string | null>(null);

  // Synchronize activeTab when defaultTab prop updates (e.g. switching to logs on run)
  useEffect(() => {
    if (defaultTab) {
      setActiveTab(defaultTab);
    }
  }, [defaultTab]);

  // Load Local SQLite Execution History when History tab is opened in Local Mode
  const loadLocalHistory = async () => {
    if (!rootPath || typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) return;
    setIsLocalHistoryLoading(true);
    try {
      const { invoke } = await import("@tauri-apps/api/core");
      const localPipelineKey =
        pipelineId
          ?.split(/[/\\]/)
          .pop()
          ?.replace(/\.(pipeline|component)\.ya?ml$/i, "") || null;
      const rows = await invoke<LocalExecutionRunRow[]>("list_local_execution_runs", {
        rootPath,
        pipelineId: localPipelineKey,
        limit: 30,
      });
      setLocalRuns(rows || []);
      if (rows && rows.length > 0) {
        const detail = await invoke<LocalExecutionDetail | null>("get_local_execution_detail", {
          rootPath,
          runId: rows[0].runId,
        });
        setSelectedLocalDetail(detail);
      } else {
        setSelectedLocalDetail(null);
      }
    } catch {
      // Ignore if not in Tauri
    } finally {
      setIsLocalHistoryLoading(false);
    }
  };

  useEffect(() => {
    if (activeTab === "history" && rootPath) {
      loadLocalHistory();
    }
  }, [activeTab, rootPath, pipelineId, localRunStatus]);

  const workspaceCtx = useOptionalPipelineWorkspace();
  const isLocalMode =
    workspaceCtx?.source === "local" ||
    Boolean(executionId?.startsWith("local_")) ||
    !pipelineId ||
    pipelineId.includes("/") ||
    pipelineId.includes("\\");

  // Queries
  const { data: executions, isLoading: isHistoryLoading, refetch: refetchHistory } = usePipelineExecutions(
    isLocalMode ? undefined : pipelineId
  );
  const { data: execution, isLoading: isExecLoading } = usePipelineExecution(
    isLocalMode ? undefined : executionId || undefined
  );
  const { data: nodeExecs, isLoading: isNodeExecsLoading } = useNodeExecutions(
    isLocalMode ? undefined : executionId || undefined
  );

  // Selected execution defaults to current executionId or first in history
  const activeExecution: PipelineExecutionDto | undefined = useMemo(() => {
    if (execution && execution.id === executionId) return execution;
    if (executionId && executions) {
      return executions.find((e) => e.id === executionId) || execution;
    }
    return executions?.[0] || execution;
  }, [execution, executionId, executions]);

  const cancelMutation = useCancelPipelineExecution(pipelineId);

  const isExecutionRunning = useMemo(() => {
    if (!activeExecution) return false;
    const s = Number(activeExecution.status) || activeExecution.status;
    return (
      s === 2 ||
      s === 3 ||
      s === 7 ||
      s === "Running" ||
      (s as unknown as string) === "WaitingForAgent" ||
      s === "WaitingForRunner" ||
      s === "WaitingForSubPipeline"
    );
  }, [activeExecution]);

  const handleCancel = async () => {
    if (!activeExecution?.id) return;
    try {
      if (workspaceCtx?.cancelExecution) {
        await workspaceCtx.cancelExecution(activeExecution.id);
      } else if (!isLocalMode) {
        await cancelMutation.mutateAsync({ id: activeExecution.id });
      }
      toast.success("Pipeline cancellation requested.");
    } catch (err: any) {
      toast.error(err?.message || "Failed to cancel execution.");
    }
  };

  const getStatusBadge = (status: any) => {
    const s = Number(status) || status;
    const isSucc = s === 4 || s === "Succeeded";
    const isFail = s === 5 || s === "Failed";
    const isRun =
      s === 2 ||
      s === 3 ||
      s === 7 ||
      s === "Running" ||
      s === "WaitingForAgent" ||
      s === "WaitingForRunner" ||
      s === "WaitingForSubPipeline";

    const label =
      s === 1 || s === "Pending" ? "Pending" :
        s === 2 || s === "Running" ? "Running" :
          s === 3 || s === "WaitingForAgent" || s === "WaitingForRunner" ? "Waiting For Runner" :
            s === 7 || s === "WaitingForSubPipeline" ? "Waiting For Sub-Pipeline" :
              s === 4 || s === "Succeeded" ? "Succeeded" :
                s === 5 || s === "Failed" ? "Failed" :
                  s === 6 || s === "Cancelled" ? "Cancelled" : String(s);

    return (
      <Badge
        variant={isSucc ? "default" : isFail ? "destructive" : "secondary"}
        className={cn(
          "text-[10px] capitalize gap-1 shrink-0 font-medium",
          isSucc && "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border-emerald-500/30",
          isRun && "bg-amber-500/15 text-amber-600 dark:text-amber-400 border-amber-500/30 animate-pulse",
          isFail && "bg-destructive/15 text-destructive border-destructive/30"
        )}
      >
        {isRun && <Loader2 className="h-3 w-3 animate-spin" />}
        {isSucc && <CheckCircle2 className="h-3 w-3" />}
        {isFail && <AlertCircle className="h-3 w-3" />}
        <span>{label}</span>
      </Badge>
    );
  };

  // Parse ExecutionState JSON
  const stateData = useMemo(() => {
    if (!activeExecution?.executionState) return null;
    try {
      if (typeof activeExecution.executionState === "string") {
        return JSON.parse(activeExecution.executionState);
      }
      return activeExecution.executionState;
    } catch {
      return null;
    }
  }, [activeExecution?.executionState]);

  const handleCopyJson = () => {
    if (!stateData) return;
    navigator.clipboard.writeText(JSON.stringify(stateData, null, 2));
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const toggleNodeExpand = (nodeId: string) => {
    setExpandedNodeIds((prev) => {
      const next = new Set(prev);
      if (next.has(nodeId)) next.delete(nodeId);
      else next.add(nodeId);
      return next;
    });
  };

  /** Parse log JsonDocument (string or object) into display string */
  const parseLog = (log: any): string | null => {
    if (!log) return null;
    try {
      if (typeof log === "string") return log;
      const parsed = typeof log === "object" ? log : JSON.parse(log);
      // Log is stored as JSON string value: {"Value": "...the actual log..."}
      if (parsed?.Value) return parsed.Value;
      if (typeof parsed === "string") return parsed;
      return JSON.stringify(parsed, null, 2);
    } catch {
      return String(log);
    }
  };

  const persistedWarnings = useMemo<LocalExecutionWarningItem[]>(() => {
    const raw = selectedLocalDetail?.run?.warningsJson;
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [selectedLocalDetail?.run?.warningsJson]);

  const effectiveWarnings = useMemo<LocalExecutionWarningItem[]>(() => {
    if (localWarnings.length > 0 || localRunStatus === "running") {
      return localWarnings;
    }
    return persistedWarnings;
  }, [localWarnings, localRunStatus, persistedWarnings]);

  const persistedNodeById = useMemo(() => {
    const map = new Map<string, LocalExecutionNodeRow>();
    for (const row of selectedLocalDetail?.nodes || []) {
      map.set(row.nodeId, row);
      if (row.nodeId.includes("::")) {
        const bare = row.nodeId.split("::").pop();
        if (bare && !map.has(bare)) map.set(bare, row);
      }
    }
    return map;
  }, [selectedLocalDetail?.nodes]);

  const tabs: {
    key: "history" | "inspect" | "warnings" | "logs";
    label: string;
    icon: typeof Terminal;
    badgeCount?: number;
  }[] = isLocalMode
    ? [
        { key: "history", label: "History", icon: History },
        { key: "inspect", label: "Node Status", icon: Terminal },
        {
          key: "warnings",
          label: "Warnings",
          icon: AlertTriangle,
          badgeCount: effectiveWarnings.length,
        },
        { key: "logs", label: "Runner Logs", icon: FileText },
      ]
    : [
        { key: "inspect", label: "Inspect", icon: Terminal },
        { key: "logs", label: "Step Logs", icon: FileText },
        { key: "history", label: "History", icon: History },
      ];

  if (isMinimized) {
    return (
      <div className="absolute bottom-4 right-4 z-30 flex items-center gap-2.5 px-3.5 py-1.5 rounded-full border border-border/80 bg-background/95 backdrop-blur-md shadow-xl text-xs animate-in slide-in-from-bottom-2 fade-in">
        <div
          className="flex items-center gap-2 cursor-pointer select-none group"
          onClick={() => setIsMinimized(false)}
          title="Click to expand execution panel"
        >
          <Terminal className="h-3.5 w-3.5 text-primary shrink-0 group-hover:scale-110 transition-transform" />
          {activeExecution && getStatusBadge(activeExecution.status)}
          <span className="text-[11px] text-muted-foreground font-mono hidden sm:inline">
            {activeExecution ? `#${activeExecution.id.slice(0, 8)}` : "Execution"}
          </span>
          {nodeExecs && nodeExecs.length > 0 && (
            <span className="text-[10px] text-muted-foreground px-1.5 py-0.2 rounded-full bg-muted/60 font-mono">
              {nodeExecs.length} steps
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 border-l border-border/50 pl-2">
          <div title="Expand panel">
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              onPress={() => setIsMinimized(false)}
              aria-label="Expand logs panel"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div title="Close">
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              onPress={onClose}
              aria-label="Close logs drawer"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className={cn(
        "absolute bottom-4 left-4 right-4 md:left-12 md:right-12 z-30 rounded-xl border border-border/80 bg-background/95 backdrop-blur-md shadow-2xl overflow-hidden transition-all duration-300 flex flex-col",
        isExpanded ? "h-[540px]" : "h-[280px]"
      )}
    >
      {/* Drawer Header & Tabs */}
      <div className="flex items-center justify-between border-b border-border/60 bg-muted/40 px-4 py-2 shrink-0">
        <div className="flex items-center gap-3">
          {/* Navigation Tabs */}
          <div className="flex items-center bg-background/80 rounded-lg p-0.5 border border-border/60">
            {tabs.map(({ key, label, icon: Icon, badgeCount }) => (
              <button
                key={key}
                onClick={() => setActiveTab(key)}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1 text-xs font-semibold rounded-md transition-all",
                  activeTab === key
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{label}</span>
                {key === "warnings" && badgeCount != null && badgeCount > 0 && (
                  <span
                    className={cn(
                      "ml-1 px-1.5 py-0.2 text-[9px] rounded-full font-mono",
                      activeTab === key
                        ? "bg-amber-400/30 text-primary-foreground"
                        : "bg-amber-500/20 text-amber-500"
                    )}
                  >
                    {badgeCount}
                  </span>
                )}
                {key === "history" && executions && executions.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.2 text-[9px] rounded-full bg-primary/20 text-foreground font-mono">
                    {executions.length}
                  </span>
                )}
                {key === "logs" && nodeExecs && nodeExecs.length > 0 && (
                  <span className="ml-1 px-1.5 py-0.2 text-[9px] rounded-full bg-primary/20 text-foreground font-mono">
                    {nodeExecs.length}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Active Status Badge */}
          {isLocalMode
            ? localRunStatus !== "idle" &&
              getStatusBadge(
                localRunStatus === "running"
                  ? "Running"
                  : localRunStatus === "succeeded"
                    ? "Succeeded"
                    : "Failed"
              )
            : activeExecution && activeTab !== "history" && getStatusBadge(activeExecution.status)}
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1">
          {activeTab === "history" && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              onPress={() => refetchHistory()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </Button>
          )}

          {activeTab === "inspect" && stateData && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
              onPress={handleCopyJson}
            >
              {isCopied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
              <span>{isCopied ? "Copied State" : "Copy JSON"}</span>
            </Button>
          )}

          {isExecutionRunning && (
            <Button
              variant="outline"
              size="sm"
              className="h-6 px-2 text-[11px] gap-1 text-destructive hover:text-destructive hover:bg-destructive/10 border-destructive/30"
              onPress={handleCancel}
              isDisabled={cancelMutation.isPending}
              aria-label="Cancel this active execution"
            >
              {cancelMutation.isPending ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Square className="h-2.5 w-2.5 fill-current" />
              )}
              <span>{cancelMutation.isPending ? "Cancelling..." : "Cancel Run"}</span>
            </Button>
          )}

          <div title="Minimize to bottom corner">
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              onPress={() => setIsMinimized(true)}
              aria-label="Minimize drawer to corner"
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
          </div>

          <div title={isExpanded ? "Restore height" : "Maximize height"}>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              onPress={() => setIsExpanded((prev) => !prev)}
              aria-label="Toggle drawer height"
            >
              {isExpanded ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </Button>
          </div>

          <div title="Close drawer">
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground hover:text-foreground"
              onPress={onClose}
              aria-label="Close logs drawer"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      </div>

      {/* Drawer Content */}
      <div className="flex-1 min-h-0 overflow-y-auto p-3 text-xs">

        {/* ===== TAB: HISTORY ===== */}
        {activeTab === "history" && (
          <div className="space-y-3">
            {isLocalMode && rootPath ? (
              isLocalHistoryLoading ? (
                <div className="flex items-center justify-center py-8 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  Loading local execution history...
                </div>
              ) : localRuns.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-8 text-muted-foreground space-y-1">
                  <History className="h-8 w-8 opacity-30" />
                  <p>No local execution history recorded yet.</p>
                  <span className="text-[11px]">Run the pipeline to start recording performance metrics.</span>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
                  {/* Left: Compact Run List with Date+Time, Duration & Speedup Delta */}
                  <div className="lg:col-span-3 space-y-1.5 max-h-[340px] overflow-y-auto pr-1">
                    {localRuns.map((run, idx) => {
                      const prevRun = localRuns[idx + 1];
                      let deltaPct: number | null = null;
                      if (
                        run.durationMs != null &&
                        prevRun?.durationMs != null &&
                        prevRun.durationMs > 0
                      ) {
                        deltaPct = Math.round(((run.durationMs - prevRun.durationMs) / prevRun.durationMs) * 100);
                      }
                      const isSelected = selectedLocalDetail?.run.runId === run.runId;
                      return (
                        <div
                          key={run.runId}
                          onClick={async () => {
                            const { invoke } = await import("@tauri-apps/api/core");
                            const detail = await invoke<LocalExecutionDetail | null>("get_local_execution_detail", {
                              rootPath,
                              runId: run.runId,
                            });
                            setSelectedLocalDetail(detail);
                            setSelectedBreakdownNodeId(null);
                          }}
                          className={cn(
                            "p-2 rounded-lg border cursor-pointer transition-all",
                            isSelected ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "border-border/60 bg-card/60 hover:bg-muted/50"
                          )}
                        >
                          <div className="flex items-center justify-between gap-1.5">
                            <span className="font-mono text-[10px] font-semibold truncate">
                              {run.pipelineId}
                            </span>
                            {getStatusBadge(
                              run.status === "succeeded" ? "Succeeded" : run.status === "failed" ? "Failed" : "Running"
                            )}
                          </div>
                          <div className="mt-1 flex items-center justify-between text-[10px] text-muted-foreground font-mono gap-1">
                            <span className="flex items-center gap-1 truncate">
                              <Clock className="h-2.5 w-2.5 shrink-0" />
                              {formatDateTimeShort(run.startedAtMs)}
                            </span>
                            <div className="flex items-center gap-1 shrink-0">
                              <span className="font-semibold text-foreground">
                                {formatDurationMs(run.durationMs)}
                              </span>
                              {deltaPct !== null && deltaPct !== 0 && (
                                <span
                                  className={cn(
                                    "px-1 py-0.5 rounded text-[9px] font-semibold",
                                    deltaPct < 0
                                      ? "bg-emerald-500/15 text-emerald-500"
                                      : "bg-amber-500/15 text-amber-500"
                                  )}
                                >
                                  {deltaPct < 0 ? `${deltaPct}%` : `+${deltaPct}%`}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Right: Waterfall Performance Timeline + Node I/O Inspector */}
                  <div className="lg:col-span-9 rounded-lg border border-border/60 bg-muted/20 p-3 space-y-2.5">
                    {selectedLocalDetail ? (
                      <>
                        <div className="flex items-center justify-between border-b border-border/50 pb-2">
                          <div>
                            <div className="font-semibold text-xs text-foreground">
                              Performance Breakdown ({selectedLocalDetail.nodes.length} nodes)
                            </div>
                            <div className="text-[10px] text-muted-foreground font-mono">
                              Run: {selectedLocalDetail.run.runId} · {formatDateTimeShort(selectedLocalDetail.run.startedAtMs)} · Total: {formatDurationMs(selectedLocalDetail.run.durationMs)}
                            </div>
                          </div>
                          <span className="text-[10px] text-muted-foreground">
                            Click a node to inspect Inputs / Outputs
                          </span>
                        </div>
                        <div className="space-y-1.5">
                          {selectedLocalDetail.nodes.map((node) => {
                            const totalMs = Math.max(selectedLocalDetail.run.durationMs || 1, 1);
                            const nodeDur = node.durationMs ?? 0;
                            const leftPct = Math.min(100, Math.max(0, (node.offsetMs / totalMs) * 100));
                            const widthPct = Math.min(100 - leftPct, Math.max(2, (nodeDur / totalMs) * 100));
                            const sharePct = Math.round((nodeDur / totalMs) * 100);
                            const isNodeSelected = selectedBreakdownNodeId === node.nodeId;
                            return (
                              <div
                                key={node.nodeId}
                                onClick={() => setSelectedBreakdownNodeId(isNodeSelected ? null : node.nodeId)}
                                className={cn(
                                  "space-y-1 p-1.5 rounded-md border cursor-pointer transition-colors",
                                  isNodeSelected
                                    ? "border-primary/60 bg-primary/5"
                                    : "border-transparent hover:bg-muted/40"
                                )}
                              >
                                <div className="flex items-center justify-between text-[11px]">
                                  <span className="font-medium truncate max-w-[260px]">
                                    {node.label || node.nodeId}
                                    {node.batchTotal != null && node.batchTotal > 1 && (
                                      <span className="ml-1.5 text-[10px] font-mono text-muted-foreground">
                                        ({node.batchCompleted ?? 0}/{node.batchTotal})
                                      </span>
                                    )}
                                  </span>
                                  <span className="font-mono text-[10px] text-muted-foreground">
                                    {formatDurationMs(node.durationMs)} ({sharePct}%)
                                  </span>
                                </div>
                                <div className="h-2 w-full rounded-full bg-muted/60 relative overflow-hidden">
                                  <div
                                    className={cn(
                                      "absolute top-0 bottom-0 rounded-full",
                                      node.status === "failed"
                                        ? "bg-destructive"
                                        : node.status === "succeeded"
                                          ? "bg-emerald-500"
                                          : "bg-amber-500"
                                    )}
                                    style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {/* Node Inputs / Outputs Inspector */}
                        {selectedBreakdownNodeId && (() => {
                          const inspected = selectedLocalDetail.nodes.find((n) => n.nodeId === selectedBreakdownNodeId);
                          if (!inspected) return null;
                          return (
                            <div className="mt-2 pt-2 border-t border-border/60 grid grid-cols-1 md:grid-cols-2 gap-2">
                              <div className="space-y-1">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                  Inputs · {inspected.label || inspected.nodeId}
                                </div>
                                <pre className="max-h-44 overflow-auto rounded-md border border-border/50 bg-background/80 p-2 font-mono text-[10px] text-foreground whitespace-pre-wrap break-all">
                                  {formatJsonBlock(inspected.inputsJson)}
                                </pre>
                              </div>
                              <div className="space-y-1">
                                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                                  Outputs
                                </div>
                                {inspected.errorMessage && (
                                  <div className="rounded border border-destructive/40 bg-destructive/10 px-2 py-1 text-[10px] text-destructive font-mono">
                                    {inspected.errorMessage}
                                  </div>
                                )}
                                <pre className="max-h-44 overflow-auto rounded-md border border-border/50 bg-background/80 p-2 font-mono text-[10px] text-foreground whitespace-pre-wrap break-all">
                                  {formatJsonBlock(inspected.outputsJson)}
                                </pre>
                              </div>
                            </div>
                          );
                        })()}
                      </>
                    ) : (
                      <div className="py-8 text-center text-muted-foreground text-xs">
                        Select a run to inspect node timings.
                      </div>
                    )}
                  </div>
                </div>
              )
            ) : isHistoryLoading ? (
              <div className="flex items-center justify-center py-8 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Loading execution history...
              </div>
            ) : !executions || executions.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-muted-foreground space-y-1">
                <History className="h-8 w-8 opacity-30" />
                <p>No executions found for this pipeline.</p>
                <span className="text-[11px]">Click "Run Pipeline" above to execute.</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {executions.map((exec) => {
                  const isSelected = exec.id === activeExecution?.id;
                  return (
                    <div
                      key={exec.id}
                      onClick={() => {
                        onSelectExecution?.(exec.id);
                        setActiveTab("logs");
                      }}
                      className={cn(
                        "group flex items-center justify-between p-2.5 rounded-lg border bg-card/60 hover:bg-muted/50 cursor-pointer transition-all duration-150",
                        isSelected ? "border-primary ring-1 ring-primary/40 bg-primary/5" : "border-border/60"
                      )}
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex items-center gap-2">
                          <code className="font-mono text-[11px] font-semibold text-foreground truncate">
                            {exec.id.slice(0, 8)}...{exec.id.slice(-4)}
                          </code>
                          {getStatusBadge(exec.status)}
                        </div>

                        <div className="flex items-center gap-3 text-[10px] text-muted-foreground font-mono">
                          {exec.startedAt && (
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {new Date(exec.startedAt).toLocaleTimeString()}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 text-muted-foreground group-hover:text-primary transition-colors">
                        <span className="text-[10px] font-medium hidden sm:inline">Logs</span>
                        <ChevronRight className="h-4 w-4" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ===== TAB: STEP LOGS ===== */}
        {activeTab === "logs" && (
          <div className="space-y-2">
            {/* Execution-level error */}
            {activeExecution?.errorMessage && (
              <div className="rounded-lg bg-destructive/10 border border-destructive/30 p-2.5 text-destructive text-xs space-y-0.5">
                <strong className="flex items-center gap-1 font-semibold">
                  <AlertCircle className="h-3.5 w-3.5" />
                  Pipeline Execution Error:
                </strong>
                <p className="font-mono text-[11px] whitespace-pre-wrap">{activeExecution.errorMessage}</p>
              </div>
            )}

            {isLocalMode ? (
              <div className="space-y-3">
                {localRunError && (
                  <div className="p-3 rounded-lg border border-destructive/40 bg-destructive/10 text-destructive text-xs font-mono whitespace-pre-wrap">
                    {localRunError}
                  </div>
                )}

                {Object.keys(liveNodeStatuses).length > 0 && (
                  <div className="space-y-1.5">
                    {Object.entries(liveNodeStatuses).map(([nid, st]) => {
                      const matchedNode = nodes.find((n) => n.id === nid);
                      const label = (matchedNode?.data as any)?.label || nid;
                      const nodeErr = liveNodeErrors[nid];
                      const nodeOut = liveNodeOutputs[nid];
                      return (
                        <div
                          key={nid}
                          className={cn(
                            "rounded-lg border px-3 py-2 text-xs bg-card/60",
                            st === "failed"
                              ? "border-destructive/40"
                              : st === "succeeded"
                                ? "border-emerald-500/30"
                                : "border-border/60"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-foreground truncate">{label}</span>
                            {getStatusBadge(
                              st === "running"
                                ? "Running"
                                : st === "succeeded"
                                  ? "Succeeded"
                                  : st === "failed"
                                    ? "Failed"
                                    : "Pending"
                            )}
                          </div>
                          {nodeErr && (
                            <p className="mt-1.5 text-[11px] font-mono text-destructive whitespace-pre-wrap">
                              {nodeErr}
                            </p>
                          )}
                          {nodeOut && (
                            <pre className="mt-1.5 text-[10px] font-mono text-foreground/80 whitespace-pre-wrap max-h-[80px] overflow-auto">
                              {JSON.stringify(nodeOut, null, 2)}
                            </pre>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
                  <div className="flex items-center justify-between mb-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Terminal className="h-3 w-3" />
                      Runner Output ({localLogs.length} lines)
                    </span>
                    {localLogs.length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-[10px]"
                        onPress={() => {
                          navigator.clipboard.writeText(localLogs.map((l) => l.line).join("\n"));
                          toast.success("Copied runner logs");
                        }}
                      >
                        <Copy className="h-3 w-3 mr-1" />
                        Copy
                      </Button>
                    )}
                  </div>
                  {localLogs.length === 0 ? (
                    <p className="text-[11px] text-muted-foreground font-mono">
                      {localRunStatus === "running"
                        ? "Waiting for runner stdout/stderr logs..."
                        : "No runner logs emitted for this run."}
                    </p>
                  ) : (
                    <pre className="font-mono text-[11px] text-foreground/90 whitespace-pre-wrap max-h-[260px] overflow-y-auto leading-relaxed">
                      {localLogs.map((l) => l.line).join("\n")}
                    </pre>
                  )}
                </div>
              </div>
            ) : !executionId ? (
              <div className="flex flex-col items-center justify-center py-8 text-muted-foreground space-y-1">
                <FileText className="h-8 w-8 opacity-30" />
                <p>No execution selected.</p>
                <span className="text-[11px]">Select from History tab or run the pipeline.</span>
              </div>
            ) : isNodeExecsLoading ? (
              <div className="flex items-center justify-center py-8 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Loading step logs...
              </div>
            ) : !nodeExecs || nodeExecs.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-muted-foreground space-y-1">
                <FileText className="h-8 w-8 opacity-30" />
                <p>No step logs recorded yet.</p>
                {activeExecution && (
                  <span className="text-[11px]">Status: {String(activeExecution.status)}</span>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                {nodeExecs.map((nodeExec: NodeExecutionDto, idx: number) => {
                  const s = Number(nodeExec.status) || nodeExec.status;
                  const isSucc = s === 4 || (s as any) === "Succeeded";
                  const isFail = s === 5 || (s as any) === "Failed";
                  const isExpd = expandedNodeIds.has(nodeExec.id);
                  const logText = parseLog(nodeExec.log);
                  const hasLog = !!logText;

                  return (
                    <div
                      key={nodeExec.id}
                      className={cn(
                        "rounded-lg border bg-card/60 overflow-hidden",
                        isFail ? "border-destructive/40" : isSucc ? "border-emerald-500/30" : "border-border/60"
                      )}
                    >
                      {/* Node header row */}
                      <div
                        className={cn(
                          "flex items-center justify-between px-3 py-2 cursor-pointer hover:bg-muted/30 transition-colors",
                          isFail && "bg-destructive/5",
                          isSucc && "bg-emerald-500/5"
                        )}
                        onClick={() => (hasLog || nodeExec.errorMessage) && toggleNodeExpand(nodeExec.id)}
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-[10px] font-mono text-muted-foreground shrink-0">#{idx + 1}</span>
                          <code className="font-mono text-[11px] font-semibold truncate text-foreground">
                            {nodeExec.pipelineNodeId.slice(0, 8)}...{nodeExec.pipelineNodeId.slice(-4)}
                          </code>
                          {getStatusBadge(nodeExec.status)}
                          {nodeExec.startedAt && (
                            <span className="text-[10px] text-muted-foreground font-mono hidden sm:inline">
                              {new Date(nodeExec.startedAt).toLocaleTimeString()}
                            </span>
                          )}
                        </div>
                        {(hasLog || nodeExec.errorMessage) && (
                          <button className="text-muted-foreground hover:text-foreground shrink-0">
                            {isExpd ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                          </button>
                        )}
                      </div>

                      {/* Error message */}
                      {nodeExec.errorMessage && (
                        <div className="px-3 pb-2 pt-1 bg-destructive/5 border-t border-destructive/20">
                          <p className="text-[11px] text-destructive font-mono whitespace-pre-wrap">{nodeExec.errorMessage}</p>
                        </div>
                      )}

                      {/* Expanded log */}
                      {isExpd && hasLog && (
                        <div className="px-3 pb-3 pt-1 border-t border-border/40 bg-muted/20">
                          <div className="flex items-center gap-1.5 mb-1.5 text-[10px] text-muted-foreground font-semibold uppercase tracking-wider">
                            <FileText className="h-3 w-3" />
                            Step Log
                          </div>
                          <pre className="font-mono text-[10.5px] text-foreground/90 whitespace-pre-wrap max-h-[200px] overflow-y-auto leading-relaxed bg-muted/30 p-2 rounded border border-border/40">
                            {logText}
                          </pre>
                        </div>
                      )}

                      {/* Outputs preview */}
                      {isSucc && nodeExec.output && (
                        <div className="px-3 pb-2 pt-1 border-t border-border/30 bg-muted/10">
                          <div className="flex items-center gap-1 text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold mb-1">
                            <CheckCircle2 className="h-3 w-3" />
                            Output
                          </div>
                          <pre className="font-mono text-[10px] text-foreground/80 whitespace-pre-wrap max-h-[80px] overflow-auto">
                            {JSON.stringify(nodeExec.output, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ===== TAB: WARNINGS ===== */}
        {activeTab === "warnings" && (
          <div className="space-y-2">
            {effectiveWarnings.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-8 text-muted-foreground space-y-1">
                <CheckCircle2 className="h-7 w-7 text-emerald-500/60" />
                <p className="text-xs font-medium text-foreground/80">No warnings reported</p>
                <span className="text-[11px]">
                  Structured warnings emitted via ::forgity-warning:: will appear here.
                </span>
              </div>
            ) : (
              effectiveWarnings.map((w, idx) => {
                const matchedNode = nodes.find((n) => n.id === w.nodeId);
                const nodeLabel = (matchedNode?.data as any)?.label || w.nodeId || "Pipeline";
                return (
                  <div
                    key={`${w.timestampMs}_${idx}`}
                    className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <AlertTriangle className="h-3.5 w-3.5 text-amber-500 shrink-0" />
                        <Badge
                          variant="outline"
                          className="text-[10px] font-mono border-amber-500/40 text-amber-600 dark:text-amber-400 px-1.5 py-0"
                        >
                          {w.code || "WARNING"}
                        </Badge>
                        <span className="font-medium text-foreground truncate">{nodeLabel}</span>
                      </div>
                      {w.timestampMs > 0 && (
                        <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                          {new Date(w.timestampMs).toLocaleTimeString()}
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-[11px] text-foreground/90 whitespace-pre-wrap leading-relaxed">
                      {w.message}
                    </p>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ===== TAB: INSPECT ===== */}
        {activeTab === "inspect" && (
          <div className="space-y-3">
            {isLocalMode ? (
              <div className="space-y-2">
                {nodes.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-8 text-muted-foreground space-y-1">
                    <Terminal className="h-8 w-8 opacity-30" />
                    <p>No nodes in pipeline.</p>
                  </div>
                ) : (
                  nodes.map((n) => {
                    const liveSt = liveNodeStatuses[n.id];
                    const dbRow = persistedNodeById.get(n.id);
                    const effectiveStatusRaw =
                      liveSt && liveSt !== "idle"
                        ? liveSt
                        : dbRow?.status || (localRunStatus === "succeeded" ? "succeeded" : "idle");
                    const normStatus = effectiveStatusRaw.toLowerCase();
                    const label = (n.data as any)?.label || dbRow?.label || n.id;
                    const err = liveNodeErrors[n.id] ?? dbRow?.errorMessage;
                    let out: unknown = liveNodeOutputs[n.id];
                    if (out === undefined && dbRow?.outputsJson) {
                      try {
                        out = JSON.parse(dbRow.outputsJson);
                      } catch {
                        out = dbRow.outputsJson;
                      }
                    }
                    return (
                      <div key={n.id} className="rounded-lg border border-border/60 bg-card/60 p-2.5 text-xs space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="font-medium truncate">{label}</span>
                            {dbRow?.durationMs != null && (
                              <span className="text-[10px] font-mono text-muted-foreground shrink-0">
                                {formatDurationMs(dbRow.durationMs)}
                              </span>
                            )}
                          </div>
                          {getStatusBadge(
                            normStatus === "running"
                              ? "Running"
                              : normStatus === "succeeded"
                                ? "Succeeded"
                                : normStatus === "failed"
                                  ? "Failed"
                                  : "Pending"
                          )}
                        </div>
                        {err && (
                          <p className="text-[11px] font-mono text-destructive whitespace-pre-wrap">{err}</p>
                        )}
                        {out !== undefined && out !== null && (
                          <pre className="text-[10px] font-mono text-foreground/80 whitespace-pre-wrap max-h-[100px] overflow-auto bg-muted/30 p-2 rounded">
                            {typeof out === "string" ? out : JSON.stringify(out, null, 2)}
                          </pre>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            ) : isExecLoading && !activeExecution ? (
              <div className="flex items-center justify-center py-8 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Connecting to execution stream...
              </div>
            ) : !activeExecution ? (
              <div className="flex flex-col items-center justify-center py-8 text-muted-foreground space-y-1">
                <Terminal className="h-8 w-8 opacity-30" />
                <p>No execution selected.</p>
                <span className="text-[11px]">Select a run from the History tab.</span>
              </div>
            ) : (
              <div className="space-y-3">
                {/* Meta Overview Bar */}
                <div className="flex items-center justify-between p-2.5 rounded-lg bg-muted/40 border border-border/60 text-[11px]">
                  <div className="flex items-center gap-4 flex-wrap">
                    <span className="text-muted-foreground">
                      Execution ID: <code className="font-mono text-foreground font-semibold">{activeExecution.id}</code>
                    </span>
                    <span className="text-muted-foreground">
                      Next Step: <strong className="text-foreground">#{activeExecution.nextNodeIndex ?? 0}</strong>
                    </span>
                  </div>
                  {activeExecution.startedAt && (
                    <span className="text-muted-foreground flex items-center gap-1 font-mono">
                      <Clock className="h-3 w-3" />
                      Started: {new Date(activeExecution.startedAt).toLocaleString()}
                    </span>
                  )}
                </div>

                {/* Error Alert */}
                {activeExecution.errorMessage && (
                  <div className="rounded-lg bg-destructive/10 border border-destructive/30 p-2.5 text-destructive text-xs space-y-0.5">
                    <strong className="flex items-center gap-1 font-semibold">
                      <AlertCircle className="h-3.5 w-3.5" />
                      Execution Error:
                    </strong>
                    <p className="font-mono text-[11px] whitespace-pre-wrap">{activeExecution.errorMessage}</p>
                  </div>
                )}

                {/* Node Outputs Summary & State Viewer */}
                {stateData && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {/* Left: Node Outputs Breakdown */}
                    <div className="space-y-2">
                      <div className="flex items-center gap-1.5 font-semibold text-xs text-foreground">
                        <Layers className="h-3.5 w-3.5 text-primary" />
                        <span>Node Outputs Breakdown</span>
                      </div>

                      <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                        {stateData.NodeOutputs && Object.keys(stateData.NodeOutputs).length > 0 ? (
                          Object.entries(stateData.NodeOutputs).map(([nodeId, outputs]: [string, any]) => (
                            <div key={nodeId} className="p-2.5 rounded-lg border border-border/60 bg-card/60 space-y-1.5">
                              <div className="flex items-center justify-between">
                                <code className="font-mono text-[10px] text-muted-foreground font-semibold">
                                  Node: {nodeId.slice(0, 8)}...{nodeId.slice(-4)}
                                </code>
                                <Badge variant="outline" className="text-[9px] px-1 py-0 h-4 font-mono">
                                  {Object.keys(outputs || {}).length} output(s)
                                </Badge>
                              </div>

                              <div className="space-y-1 font-mono text-[11px]">
                                {Object.entries(outputs || {}).map(([outKey, outVal]: [string, any]) => (
                                  <div key={outKey} className="flex items-start gap-2 bg-muted/40 px-2 py-1 rounded">
                                    <span className="text-primary font-semibold shrink-0">{outKey}:</span>
                                    <span className="text-foreground break-all">
                                      {typeof outVal === "object" ? JSON.stringify(outVal) : String(outVal)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))
                        ) : (
                          <div className="p-4 text-center text-muted-foreground border border-dashed rounded-lg">
                            No node outputs recorded yet.
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Right: Raw JSON State Inspector */}
                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-1.5 font-semibold text-xs text-foreground">
                          <Code2 className="h-3.5 w-3.5 text-primary" />
                          <span>Full JSON Execution State</span>
                        </div>
                      </div>

                      <div className="relative rounded-lg border border-border/60 bg-muted/30 p-2.5 font-mono text-[11px] text-foreground max-h-[300px] overflow-auto">
                        <pre className="whitespace-pre-wrap">{JSON.stringify(stateData, null, 2)}</pre>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
