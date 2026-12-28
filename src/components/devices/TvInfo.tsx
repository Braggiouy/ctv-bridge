import { useEffect, useState } from "react";
import { Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import type { Device, DeviceInfo, Platform } from "@/types";
import { addLog, notify } from "@/utils";

interface TvInfoProps {
  platform: Platform;
  /** The TV to show; the dialog is closed while unset. */
  device?: Device;
  onClose: () => void;
}

/** The TV's model and system details, and its installed apps with uninstall. */
export const TvInfo = ({ platform, device, onClose }: TvInfoProps) => {
  const [info, setInfo] = useState<DeviceInfo>();
  const [error, setError] = useState<string>();
  const [loads, setLoads] = useState(0);
  const [pendingUninstall, setPendingUninstall] = useState<string | null>(null);
  const [uninstalling, setUninstalling] = useState<string | null>(null);

  useEffect(() => {
    if (!device) return;
    let current = true;
    setInfo(undefined);
    setError(undefined);
    void window.electron.devices.info(platform, device).then((result) => {
      if (!current) return;
      if (result.success && result.info) setInfo(result.info);
      else setError(result.message ?? "Couldn't read the TV's details");
    });
    return () => {
      current = false;
    };
  }, [platform, device, loads]);

  const reload = () => setLoads((n) => n + 1);

  const uninstall = async (appId: string) => {
    setPendingUninstall(null);
    setUninstalling(appId);
    const result = await window.electron.devices.uninstallApp(
      platform,
      device!,
      appId
    );
    setUninstalling(null);
    if (result.success) {
      addLog("step", result.message ?? `Uninstalled ${appId}`);
      reload();
    } else {
      notify.error(`Couldn't uninstall ${appId}`, result.message);
    }
  };

  return (
    <Dialog open={!!device} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{device && (device.name || device.ip)}</DialogTitle>
          <DialogDescription>{device?.ip}</DialogDescription>
        </DialogHeader>

        {error ? (
          <div className="space-y-3 text-sm">
            <p className="text-red-600 dark:text-red-400">{error}</p>
            <Button variant="outline" size="sm" onClick={reload}>
              <RefreshCw className="h-4 w-4" />
              Try again
            </Button>
          </div>
        ) : !info ? (
          <div className="space-y-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        ) : (
          <div className="space-y-4">
            {info.details.length > 0 && (
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                {info.details.map(({ label, value }) => (
                  <div key={label} className="contents">
                    <dt className="text-muted-foreground">{label}</dt>
                    <dd className="break-all">{value}</dd>
                  </div>
                ))}
              </dl>
            )}
            <div className="space-y-1.5">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Installed apps ({info.apps.length})
              </h3>
              {info.apps.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No installed apps found.
                </p>
              ) : (
                <ul className="max-h-64 space-y-0.5 overflow-y-auto">
                  {info.apps.map((appId) => (
                    <li
                      key={appId}
                      className="flex items-center gap-2 rounded-md px-2 py-1 hover:bg-accent"
                    >
                      <span className="min-w-0 flex-1 truncate font-mono text-xs">
                        {appId}
                      </span>
                      <Button
                        size="icon"
                        variant="ghost"
                        className="h-7 w-7 shrink-0"
                        onClick={() => setPendingUninstall(appId)}
                        disabled={!!uninstalling}
                        title="Uninstall"
                        aria-label={`Uninstall ${appId}`}
                      >
                        {uninstalling === appId ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}

        <ConfirmDialog
          open={pendingUninstall !== null}
          title="Uninstall this app?"
          description={`${pendingUninstall} will be removed from ${device?.name || device?.ip || "the TV"}, with its data.`}
          confirmLabel="Uninstall"
          onConfirm={() => void uninstall(pendingUninstall!)}
          onCancel={() => setPendingUninstall(null)}
        />
      </DialogContent>
    </Dialog>
  );
};
