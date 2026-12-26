import { AnimatePresence, motion } from "motion/react";
import { CheckCircle2, FileCheck2, FileText, FileWarning } from "lucide-react";
import { useI18n } from "../i18n/context";
import {
  localizeFactDescription,
  localizeFactValue,
  localizePieceName,
} from "../i18n/domain-glossary";
import type { DossierDetail, Fact, PieceView } from "../api/types";

interface EvidenceDeskProps {
  dossier: DossierDetail;
  selectedPieceId: string | null;
  highlightedPieceId: string | null;
  onSelectPiece: (pieceId: string) => void;
}

export function EvidenceDesk({
  dossier,
  selectedPieceId,
  highlightedPieceId,
  onSelectPiece,
}: EvidenceDeskProps) {
  const { t, locale, formatDate, formatMoney } = useI18n();
  const activePiece: PieceView | undefined =
    dossier.pieces.find((p) => p.id === selectedPieceId) ?? dossier.pieces[0];

  const linkedFacts: Fact[] =
    activePiece && dossier.propositionCourante
      ? dossier.propositionCourante.faits.filter((f) => f.sourcePieceId === activePiece.id)
      : [];

  const isSpotlighted = Boolean(activePiece && highlightedPieceId === activePiece.id);

  return (
    <aside className="v-evidence-desk" aria-labelledby="evidence-heading">
      <div className="v-evidence-head">
        <h2 id="evidence-heading" className="v-section-title" style={{ margin: 0 }}>
          {t.detail.evidence}
        </h2>
        <span className="v-queue-count uc04-num">
          {dossier.pieces.filter((p) => p.statut === "disponible").length}/{dossier.pieces.length}
        </span>
      </div>

      <div className="v-piece-tabs" role="tablist" aria-label={t.detail.evidence}>
        {dossier.pieces.map((piece) => {
          const isSelected = activePiece?.id === piece.id;
          const isMissing = piece.statut === "manquante";
          const displayName = localizePieceName(piece.nom, locale);
          return (
            <button
              key={piece.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              className="v-piece-tab"
              onClick={() => onSelectPiece(piece.id)}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                {isMissing ? (
                  <FileWarning size={16} color="var(--uc04-danger)" aria-hidden="true" />
                ) : (
                  <FileText size={16} color="var(--uc04-human)" aria-hidden="true" />
                )}
                <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{displayName}</span>
              </span>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                <span className="v-tag v-tag--neutral">
                  <span>{piece.obligatoire ? t.detail.pieceRequired : t.detail.pieceOptional}</span>
                </span>
                {isMissing ? (
                  <span className="v-tag v-tag--danger">
                    <FileWarning size={12} aria-hidden="true" />
                    <span>{t.detail.pieceMissing}</span>
                  </span>
                ) : (
                  <span className="v-tag v-tag--treated">
                    <CheckCircle2 size={12} aria-hidden="true" />
                    <span>{t.detail.pieceAvailable}</span>
                  </span>
                )}
              </span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {!activePiece ? (
          <motion.div
            key="empty"
            className="v-empty"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
          >
            <p className="v-empty__body">{t.detail.previewEmpty}</p>
          </motion.div>
        ) : activePiece.statut === "manquante" ? (
          <motion.div
            key={`missing-${activePiece.id}`}
            style={{ padding: "14px" }}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
          >
            <div className="v-callout v-callout--danger" role="status">
              <div className="v-callout__main">
                <FileWarning size={18} className="v-callout__icon" aria-hidden="true" />
                <div>
                  <p className="v-callout__title">
                    {localizePieceName(activePiece.nom, locale)} — {t.detail.pieceMissing}
                  </p>
                  <p className="v-callout__body">{t.detail.previewMissing}</p>
                </div>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key={`doc-${activePiece.id}`}
            className={`v-doc-sheet ${isSpotlighted ? "v-doc-sheet--spotlight" : ""}`}
            role="tabpanel"
            aria-label={localizePieceName(activePiece.nom, locale)}
            initial={{ opacity: 0, y: 5, scale: 0.99 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -3, scale: 0.99 }}
            transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
          >
            <div className="v-doc-sheet__stamp">
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, color: "var(--uc04-ink)" }}>
                <FileCheck2 size={15} color="var(--uc04-human)" aria-hidden="true" />
                <span>{localizePieceName(activePiece.nom, locale)}</span>
              </span>
              <span className="uc04-reference">
                {activePiece.sourceUrl?.split("/").pop() ?? activePiece.id}
              </span>
            </div>

            <div className="v-doc-kv">
              <div>
                <div className="v-meta-label">{t.batch.colRef}</div>
                <div className="v-meta-val uc04-reference">{dossier.reference}</div>
              </div>
              <div>
                <div className="v-meta-label">{t.detail.amount}</div>
                <div className="v-meta-val uc04-money">{formatMoney(dossier.montant)}</div>
              </div>
              <div>
                <div className="v-meta-label">{t.queue.filterType}</div>
                <div className="v-meta-val">{t.type[dossier.type]}</div>
              </div>
              <div>
                <div className="v-meta-label">{t.detail.created}</div>
                <div className="v-meta-val uc04-num">{formatDate(dossier.creeLe, false)}</div>
              </div>
            </div>

            {linkedFacts.length > 0 ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <h3 className="v-section-title" style={{ marginBottom: 2 }}>
                  {t.detail.previewFacts}
                </h3>
                <div className="v-facts-list">
                  {linkedFacts.map((fact, idx) => {
                    const isMoneyVal = /\b[A-Z]{3}$/.test(fact.valeur.trim());
                    return (
                      <motion.div
                        key={`${fact.description}-${idx}`}
                        className="v-fact-row"
                        animate={
                          isSpotlighted
                            ? { scale: [1, 1.015, 1] }
                            : { scale: 1 }
                        }
                        transition={{ duration: 0.35, ease: [0.23, 1, 0.32, 1] }}
                        style={{
                          gridTemplateColumns: "minmax(0, 1fr) auto",
                          background: "var(--uc04-human-surface)",
                        }}
                      >
                        <span className="v-fact-desc" style={{ color: "var(--uc04-human-strong)" }}>
                          {localizeFactDescription(fact.description, locale)}
                        </span>
                        <span
                          className={`v-fact-val ${isMoneyVal ? "uc04-money" : ""}`}
                          style={{ color: "var(--uc04-human-strong)" }}
                          dir={isMoneyVal ? "ltr" : "auto"}
                        >
                          {localizeFactValue(fact.valeur, locale)}
                        </span>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            ) : null}

            <p className="v-queue-meta" style={{ margin: 0 }}>
              {t.detail.previewSimulated}
            </p>
          </motion.div>
        )}
      </AnimatePresence>
    </aside>
  );
}
