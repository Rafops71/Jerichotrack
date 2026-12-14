/*
 * CHECKLIST - DILIGENCE ENGINE (Diligence.html)
 *
 * Same idea as the other two checklists: what the tool is supposed to do, in
 * plain words, one line each, every line backed by a browser test.
 *
 * Drafted 12/12/2026 from the council review of the tool. Rafael has not yet
 * corrected the wording.
 *
 * Everything here runs WITHOUT the research Worker. Where a test needs a report
 * on screen it feeds the page a made-up one, which proves how the screen shows
 * things, not whether the Worker's research is right. Nothing on this list can
 * prove the research itself is correct.
 */
module.exports = [
  { n: 1, group: 'Starting up', text: 'The page opens without a blank screen or an error' },
  { n: 2, group: 'Safety',      text: 'Strange code typed or returned in a company name or a finding shows as plain text, on screen and in the PDF, and never runs' },
  { n: 3, group: 'Safety',      text: 'Strange code in an attached document\'s name or text shows as plain text and never runs' },
  { n: 4, group: 'Bank checks', text: 'A bank (BIC) code with the wrong shape, or from the wrong country, is flagged' },
  { n: 5, group: 'Bank checks', text: 'An IBAN with one digit changed is reported as failing, and a correct one as valid, even with a SWIFT code on the same line' },
  { n: 6, group: 'History',     text: '"Clear all history" asks first, then empties the saved list' },
  { n: 7, group: 'Export',      text: 'If the browser blocks the PDF window, a clear message appears' },
  { n: 8, group: 'History',     text: 'A history entry saved by an older version still opens' },
  { n: 9, group: 'Second check', text: 'The report shows first; the second AI\'s check says it is running, then fills in its findings, shown as plain text' },
  { n: 10, group: 'Second check', text: 'If the second AI\'s check cannot be reached, the report stays and a plain note says so' },
  { n: 11, group: 'Waiting', text: 'While a search runs, the page says it usually takes 2 to 4 minutes, shows the start time, and the bar never reaches 100% until the search really finishes' },
  { n: 12, group: 'Waiting', text: 'A company whose register could not be searched is headed "Could not verify this company", says which country register was missing, and still shows its lowered score' },
  { n: 13, group: 'History', text: 'A finished report is really saved to History, and is still there after the page is reloaded' },
  { n: 14, group: 'Language', text: 'An EN / ES switch in the top right changes the screen between English and Spanish, remembers the choice after a reload, and still sends English sector names to the research' }
];
