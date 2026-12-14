import { useState } from 'react';
import { t, type MessageKey } from '@sparebook/i18n';
import { loadPaper, PAPER_CHOICES, savePaper, type PaperChoice } from '../printing';

const LABEL: Record<PaperChoice, MessageKey> = { 58: 'paper58', 80: 'paper80', page: 'paperPage' };

/** Which paper this computer prints receipts on. Remembered on this computer only. */
export function PaperPicker() {
  const [paper, setPaper] = useState<PaperChoice>(loadPaper);
  return (
    <label className="paper noprint">
      <span>{t('paperSize')}</span>
      <select
        className="field"
        value={paper}
        onChange={(e) => {
          const next = e.target.value as PaperChoice;
          setPaper(next);
          savePaper(next);
        }}
      >
        {PAPER_CHOICES.map((p) => <option key={p} value={p}>{t(LABEL[p])}</option>)}
      </select>
    </label>
  );
}
