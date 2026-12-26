import { Bug, CheckCircle2, Copy, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn, notify } from "@/utils";

export interface Outcome {
  success: boolean;
  message: string;
  at: Date;
  inspectorUrl?: string;
}

const time = (date: Date) =>
  date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const copy = async (text: string) => {
  const result = await window.electron.logs.copy(text);
  if (result.success) notify.success("Error copied");
  else notify.error("Couldn't copy", result.message);
};

/**
 * The result of the last build, deploy or app action. `stale` while the next
 * one runs, so an auto-redeploy doesn't hide the last error until it's done.
 */
export const OutcomeBanner = ({
  outcome,
  stale,
  onOpenDevTools,
}: {
  outcome: Outcome;
  stale: boolean;
  onOpenDevTools: (url: string) => void;
}) => (
  <div
    className={cn(
      "flex items-start gap-2 rounded-lg border p-3 text-sm transition-opacity",
      outcome.success
        ? "border-green-500/30 bg-green-500/10 text-green-700 dark:text-green-400"
        : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-400",
      stale && "opacity-50"
    )}
  >
    {outcome.success ? (
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
    ) : (
      <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
    )}
    <span className="flex-1 whitespace-pre-wrap break-words">
      {outcome.message}
    </span>
    {outcome.inspectorUrl && (
      <Button
        size="sm"
        variant="outline"
        className="-my-1 h-7 shrink-0"
        onClick={() => onOpenDevTools(outcome.inspectorUrl!)}
      >
        <Bug className="h-3.5 w-3.5" />
        Open DevTools
      </Button>
    )}
    {!outcome.success && (
      <Button
        size="icon"
        variant="ghost"
        className="-my-1 h-7 w-7 shrink-0"
        onClick={() => copy(outcome.message)}
        title="Copy the error"
        aria-label="Copy the error"
      >
        <Copy className="h-3.5 w-3.5" />
      </Button>
    )}
    <span className="shrink-0 text-xs opacity-70">{time(outcome.at)}</span>
  </div>
);
