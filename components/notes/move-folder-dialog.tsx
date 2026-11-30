"use client";

import { useMessages } from "@/components/i18n-provider";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

export function MoveFolderDialog({ open, onOpenChange, folders, currentFolder, pending, onMove, description }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  folders: { id: string; label: string }[];
  currentFolder?: string | null;
  pending: boolean;
  onMove: (to: string | null) => void;
  description?: string;
}) {
  const t = useMessages();
  const places = [{ id: null, label: t.library.root }, ...folders];
  return (
    <Dialog open={open} onOpenChange={next => { if (!pending) onOpenChange(next); }}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>{t.folder.moveTitle}</DialogTitle>
          <DialogDescription>{description ?? t.folder.moveBody}</DialogDescription>
        </DialogHeader>
        <div className="flex max-h-72 flex-col gap-1 overflow-y-auto">
          {places.map((place) => {
            const current = place.id === currentFolder;
            return (
              <button
                key={place.id ?? "root"}
                type="button"
                disabled={pending || current}
                onClick={() => onMove(place.id)}
                className={cn(
                  "rounded-lg px-3 py-2 text-left text-sm transition-colors hover:bg-accent",
                  current && "bg-muted text-muted-foreground",
                )}
              >
                {place.label}
                {current && (
                  <span className="ml-2 text-xs">
                    {t.folder.currentPlace}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={pending}
          >
            {t.folder.cancel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
