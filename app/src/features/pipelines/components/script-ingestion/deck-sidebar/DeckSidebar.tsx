import { useState, useMemo, useRef } from "react";
import { Search, Plus, AlertTriangle, Layers, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SlideThumbnailCard } from "./SlideThumbnailCard";
import type { AnalyzedCustomNodeDto } from "@/features/pipelines/types/pipelineGraphTypes";

interface DeckSidebarProps {
  nodes: AnalyzedCustomNodeDto[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onRemoveNode: (key: string) => void;
  onAddMoreFiles?: (files: File[]) => void;
  showStatusFilters?: boolean;
}

type FilterType = "all" | "new" | "modified" | "unchanged" | "breaking";

function resolveNodeStatus(
  node: AnalyzedCustomNodeDto
): "new" | "modified" | "unchanged" {
  const localStatus = (
    node as AnalyzedCustomNodeDto & { localStatus?: "new" | "modified" | "unchanged" }
  ).localStatus;
  if (localStatus) return localStatus;
  return node.isOverride ? "modified" : "new";
}

export function DeckSidebar({
  nodes,
  selectedIndex,
  onSelectIndex,
  onRemoveNode,
  onAddMoreFiles,
  showStatusFilters = true,
}: DeckSidebarProps) {
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState<FilterType>("all");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const stats = useMemo(() => {
    let newCount = 0;
    let modCount = 0;
    let unchangedCount = 0;
    let breakingCount = 0;
    nodes.forEach((n) => {
      const status = resolveNodeStatus(n);
      if (status === "modified") modCount++;
      else if (status === "new") newCount++;
      else unchangedCount++;
      if ((n.impactReport?.affectedEdgeCount ?? 0) > 0) breakingCount++;
    });
    return { newCount, modCount, unchangedCount, breakingCount, total: nodes.length };
  }, [nodes]);

  const filteredNodesWithIndex = useMemo(() => {
    return nodes
      .map((node, originalIndex) => ({ node, originalIndex }))
      .filter(({ node }) => {
        const status = resolveNodeStatus(node);
        // Filter by type
        if (filterType === "new" && status !== "new") return false;
        if (filterType === "modified" && status !== "modified") return false;
        if (filterType === "unchanged" && status !== "unchanged") return false;
        if (filterType === "breaking" && (node.impactReport?.affectedEdgeCount ?? 0) === 0)
          return false;

        // Search query
        const query = search.trim().toLowerCase();
        if (!query) return true;
        return (
          node.fileName?.toLowerCase().includes(query) ||
          node.suggestedLabel?.toLowerCase().includes(query) ||
          node.suggestedName?.toLowerCase().includes(query) ||
          node.key?.toLowerCase().includes(query) ||
          node.executor?.toLowerCase().includes(query) ||
          node.description?.toLowerCase().includes(query)
        );
      });
  }, [nodes, filterType, search]);

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0 && onAddMoreFiles) {
      onAddMoreFiles(Array.from(e.target.files));
      e.target.value = "";
    }
  };

  return (
    <div className="w-80 shrink-0 border-r border-border bg-card/40 flex flex-col h-full overflow-hidden">
      {/* Sidebar Header */}
      <div className="p-3.5 border-b border-border space-y-3 shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Layers className="size-4 text-primary" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Script Slides ({nodes.length})
            </h2>
          </div>

          {onAddMoreFiles && (
            <>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-xs gap-1 px-2"
                onPress={() => fileInputRef.current?.click()}
              >
                <Plus className="size-3.5" />
                Add .py
              </Button>
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept=".py"
                className="hidden"
                onChange={handleFileInputChange}
              />
            </>
          )}
        </div>

        {/* Search Input */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
          <input
            type="text"
            placeholder="Search scripts..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={(e) => e.stopPropagation()}
            className="h-8 w-full min-w-0 rounded-md border border-input bg-background/60 pl-8 pr-7 py-1 text-xs text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              aria-label="Clear search"
              className="absolute right-2 top-2 text-muted-foreground hover:text-foreground cursor-pointer"
            >
              <X className="size-3.5" />
            </button>
          )}
        </div>

        {/* Filter Pills */}
        {showStatusFilters && (
          <div className="flex items-center gap-1 overflow-x-auto pb-0.5 text-[11px]">
          <Button
            variant={filterType === "all" ? "secondary" : "ghost"}
            size="sm"
            className={cn("h-6 text-[11px] px-2", filterType === "all" && "font-semibold")}
            onPress={() => setFilterType("all")}
          >
            All ({stats.total})
          </Button>

          <Button
            variant={filterType === "new" ? "secondary" : "ghost"}
            size="sm"
            className={cn(
              "h-6 text-[11px] px-2 text-emerald-600 dark:text-emerald-400",
              filterType === "new" && "font-semibold"
            )}
            onPress={() => setFilterType("new")}
          >
            New ({stats.newCount})
          </Button>

          <Button
            variant={filterType === "modified" ? "secondary" : "ghost"}
            size="sm"
            className={cn(
              "h-6 text-[11px] px-2 text-amber-600 dark:text-amber-400",
              filterType === "modified" && "font-semibold"
            )}
            onPress={() => setFilterType("modified")}
          >
            Mod ({stats.modCount})
          </Button>

          {stats.unchangedCount > 0 && (
            <Button
              variant={filterType === "unchanged" ? "secondary" : "ghost"}
              size="sm"
              className={cn(
                "h-6 text-[11px] px-2 text-muted-foreground",
                filterType === "unchanged" && "font-semibold text-foreground"
              )}
              onPress={() => setFilterType("unchanged")}
            >
              Synced ({stats.unchangedCount})
            </Button>
          )}

          {stats.breakingCount > 0 && (
            <Button
              variant={filterType === "breaking" ? "secondary" : "ghost"}
              size="sm"
              className={cn(
                "h-6 text-[11px] px-2 text-destructive",
                filterType === "breaking" && "font-semibold"
              )}
              onPress={() => setFilterType("breaking")}
            >
              <AlertTriangle className="size-2.5 mr-0.5" />
              Impact ({stats.breakingCount})
            </Button>
          )}
          </div>
        )}
      </div>

      {/* Slide Thumbnails Scroll Area */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {filteredNodesWithIndex.length === 0 ? (
          <div className="text-center py-10 px-4 text-xs text-muted-foreground">
            No scripts match the current filter.
          </div>
        ) : (
          filteredNodesWithIndex.map(({ node, originalIndex }) => (
            <SlideThumbnailCard
              key={node.key}
              node={node}
              index={originalIndex}
              isSelected={originalIndex === selectedIndex}
              showStatusBadge={showStatusFilters}
              onClick={() => onSelectIndex(originalIndex)}
              onRemove={() => onRemoveNode(node.key)}
            />
          ))
        )}
      </div>
    </div>
  );
}
