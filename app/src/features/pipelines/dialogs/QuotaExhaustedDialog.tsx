import { useState } from "react";
import { Check, Coffee, Copy, MessageSquare, Sparkles } from "lucide-react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { appConfig } from "@/config/appConfig";
import { useEffectiveMachineKey } from "@/lib/platform/filePickerStrategy";
import { openExternalUrl } from "@/lib/platform/desktopNotification";

interface QuotaExhaustedDialogProps {
  open: boolean;
  errorMessage?: string | null;
  onClose: () => void;
}

export function QuotaExhaustedDialog({
  open,
  errorMessage,
  onClose,
}: QuotaExhaustedDialogProps) {
  const { data: machineKey } = useEffectiveMachineKey();
  const [copied, setCopied] = useState(false);

  const handleCopyMachineId = async () => {
    if (!machineKey) return;
    try {
      await navigator.clipboard.writeText(machineKey);
      setCopied(true);
      toast.success("Copied Machine ID to clipboard.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy Machine ID.");
    }
  };

  return (
    <Dialog isOpen={open} onOpenChange={(isOpen) => !isOpen && onClose()}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Sparkles className="size-4 text-amber-500" />
            <span>Trial Quota Reached</span>
          </DialogTitle>
          <DialogDescription className="text-xs leading-relaxed">
            You&apos;ve used all free trial runs for this template on this workstation. Copy your
            Machine ID and message us on Discord to request additional runs or share feedback!
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          {errorMessage && (
            <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] font-mono text-amber-600 dark:text-amber-400">
              {errorMessage}
            </div>
          )}

          <div className="space-y-1.5">
            <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">
              Your Workstation Machine ID
            </span>
            <div className="flex items-center gap-2">
              <code className="flex-1 truncate rounded-md border border-border/80 bg-muted/40 px-2.5 py-2 text-xs font-mono text-foreground">
                {machineKey || "Loading..."}
              </code>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onPress={handleCopyMachineId}
                isDisabled={!machineKey}
                className="shrink-0 gap-1.5"
              >
                {copied ? <Check className="size-3.5 text-emerald-500" /> : <Copy className="size-3.5" />}
                <span>{copied ? "Copied" : "Copy ID"}</span>
              </Button>
            </div>
          </div>
        </div>

        <DialogFooter className="flex-col sm:flex-row gap-2">
          {appConfig.links.kofi && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onPress={() => void openExternalUrl(appConfig.links.kofi)}
              className="gap-1.5"
            >
              <Coffee className="size-3.5 text-amber-500" />
              <span>Support on Ko-fi</span>
            </Button>
          )}
          {appConfig.links.discord ? (
            <Button
              type="button"
              size="sm"
              onPress={() => void openExternalUrl(appConfig.links.discord)}
              className="gap-1.5"
            >
              <MessageSquare className="size-3.5" />
              <span>Join Discord for More Runs</span>
            </Button>
          ) : (
            <Button type="button" size="sm" onPress={onClose}>
              Got it
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
