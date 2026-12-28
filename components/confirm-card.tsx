import { formatRupees } from "@/lib/money";
import type { STRINGS } from "@/lib/strings";
import type { Card } from "@/lib/turn-types";

export function ConfirmCard(props: {
  t: (typeof STRINGS)["en"];
  card: Card;
  busy: boolean;
  problem: string | null;
  onConfirm: () => void;
  onCorrect: () => void;
  onCancel: () => void;
}) {
  const { t, card, busy } = props;
  const movesAdvance = card.advanceBeforePaise !== card.advanceAfterPaise;
  const split = card.kind === "payment" && card.orderPaise < card.amountPaise;
  // Another payment or advance arrived after this proposal was built. Confirm stays blocked
  // on screen; the database also re-checks authoritatively on confirm.
  const stale = (card.balanceAfterPaise !== null && card.balanceAfterPaise < 0) || card.advanceAfterPaise < 0;
  const notice = props.problem ?? (stale ? t.turnErrors.changed : null);
  return (
    <section className="card confirm" aria-label={t.checkThis}>
      <h2>
        {t.checkThis}
        {card.kind === "use_advance" && ` ${t.useAdvance}`}
      </h2>
      <p className="person">
        {card.customerName}
        {card.customerNote && <span className="small">{card.customerNote}</span>}
      </p>
      <p className="amount">{formatRupees(card.amountPaise)}</p>
      <dl className="facts">
        <dt>{t.forOrder}</dt>
        <dd>{card.item ?? t.advance}</dd>
        {card.balanceBeforePaise !== null && card.balanceAfterPaise !== null && (
          <>
            {split && (
              <>
                <dt>{card.item}</dt>
                <dd>{formatRupees(card.orderPaise)}</dd>
                <dt>{t.advance}</dt>
                <dd>{formatRupees(card.amountPaise - card.orderPaise)}</dd>
              </>
            )}
            <dt>{t.owesNow}</dt>
            <dd>{formatRupees(card.balanceBeforePaise)}</dd>
            <dt>{t.owesAfter}</dt>
            <dd className="after">{formatRupees(card.balanceAfterPaise)}</dd>
          </>
        )}
        {movesAdvance && (
          <>
            <dt>{t.advanceNow}</dt>
            <dd>{formatRupees(card.advanceBeforePaise)}</dd>
            <dt>{t.advanceAfter}</dt>
            <dd className="after">{formatRupees(card.advanceAfterPaise)}</dd>
          </>
        )}
      </dl>
      {!movesAdvance && card.advanceBeforePaise > 0 && <p className="small">{t.advanceNotUsed(formatRupees(card.advanceBeforePaise))}</p>}
      {notice && (
        <p className="notice" role="alert">
          {notice}
        </p>
      )}
      <button className="primary big" disabled={busy || stale} onClick={props.onConfirm}>
        {busy ? t.working : t.confirm}
      </button>
      <div className="pair">
        <button disabled={busy} onClick={props.onCorrect}>
          {t.correct}
        </button>
        <button disabled={busy} onClick={props.onCancel}>
          {t.cancel}
        </button>
      </div>
    </section>
  );
}
