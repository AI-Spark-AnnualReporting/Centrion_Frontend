import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Sparkles } from 'lucide-react';
import {
  Dialog,
  DialogDescription,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog';

// Spark staff only: asked before an onboarding AI step runs AGAIN (the company
// profile document on step 1, the logo on the Brand step). Each run is a paid
// AI call, and a Spark user setting up a client tends to retry with different
// files, so the cost is said out loud and agreed to first.
// Also used before new colours replace the brand colours
// (components/brand/ColorConsent.tsx), which is why the text is passed in.
//
// Built from the dialog parts rather than DialogContent on purpose: the
// onboarding screen (.auth) is a fixed layer at z-index 100, and DialogContent
// puts its backdrop and box at z-index 50 — underneath it, so the popup would
// open invisibly. Same Radix dialog, so focus trapping and Esc still work.
export default function RerunCostDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(isOpen) => { if (!isOpen) onCancel(); }}>
      <DialogPortal>
        <DialogOverlay className="z-[200] bg-black/50" />
        <DialogPrimitive.Content
          className="fixed left-1/2 top-1/2 z-[201] grid w-[calc(100%-32px)] max-w-md -translate-x-1/2 -translate-y-1/2 gap-4 rounded-2xl border bg-white p-6 shadow-2xl"
        >
        <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
          <span
            aria-hidden="true"
            style={{
              flexShrink: 0, width: 36, height: 36, borderRadius: 10,
              background: '#EEF0FF', color: '#4040C8',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
            }}
          >
            <Sparkles size={18} />
          </span>
          <div style={{ minWidth: 0 }}>
            <DialogTitle style={{ fontSize: 16, fontWeight: 800, color: '#1A1D2E' }}>
              {title}
            </DialogTitle>
            <DialogDescription style={{ fontSize: 13, color: '#5A6080', lineHeight: 1.55, marginTop: 6 }}>
              {description}
            </DialogDescription>
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
          <button type="button" className="btn bs" onClick={onCancel}>{cancelLabel}</button>
          <button type="button" className="btn bp" onClick={onConfirm}>{confirmLabel}</button>
        </div>
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}
