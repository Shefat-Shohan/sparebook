/**
 * Printing receipts from the browser. Chrome shapes Bangla correctly, so the slip is printed as ordinary
 * HTML through the browser's print dialog, sized for the shop's paper.
 *
 * Thermal rolls have no fixed page height, so the page is given no margin and the slip is drawn at the
 * printable width of the roll (48 mm on 58 mm paper, 72 mm on 80 mm paper). The roll's own paper size is
 * set once in the printer driver. 'page' prints on ordinary A4/A5/Letter paper with normal margins.
 */
export type PaperChoice = '58' | '80' | 'page';

export const PAPER_CHOICES: PaperChoice[] = ['58', '80', 'page'];

const KEY = 'sparebook.paper';
const PRINTABLE_MM: Record<Exclude<PaperChoice, 'page'>, number> = { 58: 48, 80: 72 };

export function loadPaper(): PaperChoice {
  const saved = localStorage.getItem(KEY);
  return PAPER_CHOICES.includes(saved as PaperChoice) ? (saved as PaperChoice) : '80';
}

export function savePaper(paper: PaperChoice): void {
  localStorage.setItem(KEY, paper);
}

/** The print-only CSS for a paper choice. Kept separate so it can be tested without a browser. */
export function pageCss(paper: PaperChoice): string {
  if (paper === 'page') return '@media print{.slip{max-width:90mm;margin:0 auto}}';
  return `@page{margin:0}@media print{.slip{width:${PRINTABLE_MM[paper]}mm;max-width:none;margin:0 auto;padding:2mm 0}}`;
}

/** Opens the browser's print dialog for the slip on screen, at the shop's chosen paper width. */
export function printSlip(paper: PaperChoice = loadPaper()): void {
  let style = document.getElementById('paper-size') as HTMLStyleElement | null;
  if (!style) {
    style = document.createElement('style');
    style.id = 'paper-size';
    document.head.appendChild(style);
  }
  style.textContent = pageCss(paper);
  window.print();
}
