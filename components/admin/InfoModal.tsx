"use client";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

type Props = {
  open: boolean;
  title: string;
  description?: string;
  /** Optional body content below the description. */
  children?: React.ReactNode;
  /** Text of the single dismiss button (defaults to "Mengerti"). */
  buttonLabel?: string;
  onClose: () => void;
};

// Shared info/notice dialog — one acknowledge button, no confirm action.
// Use ConfirmModal when the user must choose between Batal and a confirm.
export default function InfoModal({
  open,
  title,
  description,
  children,
  buttonLabel = "Mengerti",
  onClose,
}: Props) {
  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="max-w-[calc(100%-2rem)] sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="text-base font-semibold text-foreground">
            {title}
          </DialogTitle>
          {description && (
            <DialogDescription className="mt-1.5 text-sm text-muted-foreground">
              {description}
            </DialogDescription>
          )}
        </DialogHeader>

        {children && (
          <div className="space-y-1.5 rounded-lg border border-border bg-muted/40 p-3 text-sm">
            {children}
          </div>
        )}

        <DialogFooter>
          <Button type="button" onClick={onClose}>
            {buttonLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
