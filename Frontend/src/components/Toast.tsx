import { CheckCircle2, AlertTriangle, XCircle, Info, X } from "lucide-react";
import { toast } from "sonner";

type ToastTone = "success" | "warning" | "error" | "info";

interface NotifyOptions {
  id?: string;
  title: string;
  description?: string;
  tone?: ToastTone;
  actionLabel?: string;
  onAction?: () => void;
}

const TONE_ICON = {
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
  info: Info,
} as const;

export function notify({
  id,
  title,
  description,
  tone = "info",
  actionLabel,
  onAction,
}: NotifyOptions) {
  const Icon = TONE_ICON[tone];
  return toast.custom(
    (toastId) => (
      <div className={`v-toast v-toast--${tone}`} role="status">
        <Icon className="v-toast__icon" size={18} aria-hidden="true" />
        <div className="v-toast__body">
          <p className="v-toast__title">{title}</p>
          {description ? <p className="v-toast__desc">{description}</p> : null}
          {actionLabel && onAction ? (
            <button
              type="button"
              className="v-toast__action"
              onClick={() => {
                onAction();
                toast.dismiss(toastId);
              }}
            >
              {actionLabel}
            </button>
          ) : null}
        </div>
        <button
          type="button"
          className="v-toast__close"
          aria-label="Fermer"
          onClick={() => toast.dismiss(toastId)}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </div>
    ),
    { id, duration: tone === "error" || tone === "warning" ? 6500 : 4200 },
  );
}
