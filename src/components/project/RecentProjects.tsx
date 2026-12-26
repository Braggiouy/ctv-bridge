import { Fragment } from "react";
import { X } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { recentProjectLabels } from "@/lib/workflow";
import { cn } from "@/utils";

interface RecentProjectsProps {
  projects: string[];
  current: string;
  disabled: boolean;
  onPick: (path: string) => void;
  onForget: (path: string) => void;
}

/** Recently built projects as chips, to switch back with one click. */
export const RecentProjects = ({
  projects,
  current,
  disabled,
  onPick,
  onForget,
}: RecentProjectsProps) => {
  if (projects.length === 0) return null;
  const labels = recentProjectLabels(projects);
  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1">
      <span className="text-xs text-muted-foreground">Recent</span>
      {projects.map((path, i) => (
        <span
          key={path}
          className={cn(
            "inline-flex items-center rounded-full border text-xs",
            path === current && "border-primary/50 bg-primary/10"
          )}
        >
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                className="py-0.5 pl-2.5 pr-1 hover:text-primary"
                onClick={() => onPick(path)}
                aria-label={path}
                disabled={disabled}
              >
                {labels[i]}
              </button>
            </TooltipTrigger>
            <TooltipContent
              side="bottom"
              className="max-w-xl font-mono text-xs"
            >
              {/* Long paths wrap only after a slash. */}
              {path.split(/(?<=[\\/])/).map((part, j) => (
                <Fragment key={j}>
                  {part}
                  <wbr />
                </Fragment>
              ))}
            </TooltipContent>
          </Tooltip>
          <button
            type="button"
            className="rounded-full p-1 text-muted-foreground hover:text-foreground"
            onClick={() => onForget(path)}
            aria-label={`Forget ${path}`}
          >
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
    </div>
  );
};
