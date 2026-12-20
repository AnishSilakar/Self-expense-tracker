type Params = Record<string, string | string[] | undefined>;

const SAVED: Record<string, string> = {
  created: "Record added.",
  updated: "Record updated.",
  deleted: "Record deleted.",
};

const ALERTS: Record<string, { cls: string; text: string }> = {
  sent: { cls: "alert-error", text: "Your balance for this month is negative. An alert email has been sent." },
  negative: { cls: "alert-error", text: "Your balance for this month is still negative (an alert was already sent)." },
  disabled: { cls: "alert-warning", text: "Your balance for this month is negative. Email alerts are turned off in Settings." },
  failed: { cls: "alert-warning", text: "Your balance is negative, but the alert email could not be sent. Check the email settings; it will retry on the next change." },
};

/** Flash messages carried in the URL after a redirecting Server Action. */
export function Notice({ params }: { params: Params }) {
  const saved = typeof params.saved === "string" ? SAVED[params.saved] : undefined;
  const alert = typeof params.alert === "string" ? ALERTS[params.alert] : undefined;
  if (!saved && !alert) return null;
  return (
    <div className="no-print mb-5 space-y-2" role="status">
      {saved && <p className="alert-success">{saved}</p>}
      {alert && <p className={alert.cls}>{alert.text}</p>}
    </div>
  );
}
