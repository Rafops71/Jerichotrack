/*
 * DILIGENCE ENGINE - Diligence.html
 *
 * Loaded straight from the file: the page has no password gate and no database,
 * so there is nothing to sandbox. Nothing here talks to the research Worker.
 * Where a report is needed the test hands the page a made-up one.
 */
const { test, expect } = require('@playwright/test');
const path = require('path');

const FILE = 'file://' + path.join(__dirname, '..', 'Diligence.html');
const TRAP = '<img src=x onerror="window.__pwn=1">';

async function open(page) {
  const errors = [];
  page.on('pageerror', e => errors.push('PAGE ERROR: ' + e.message));
  await page.goto(FILE);
  await page.waitForFunction(() => typeof renderResults === 'function');
  return errors;
}

test('@robot DilItem01_page_opens_without_error', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#companyName')).toBeVisible();
  await expect(page.locator('#runBtn')).toBeVisible();
  expect(errors, 'the page logged errors while starting:\n' + errors.join('\n')).toEqual([]);
});

test('@robot DilItem02_strange_code_shows_as_plain_text_everywhere', async ({ page }) => {
  const errors = await open(page);
  const out = await page.evaluate((TRAP) => {
    const ev = { E1: { url: 'javascript:window.__pwn=2', title: TRAP }, E2: { url: 'https://example.com/a', title: 't' }, E3: { url: 'https://example.com/b' } };
    const raw = normalizeReport({
      score: 70, executiveSummary: TRAP + ' [E1] [E2]', scoreRationale: TRAP,
      redFlags: [{ severity: 'high', category: TRAP, description: TRAP + ' [E1]', confidence: 'verified' }],
      conflicts: [{ field: TRAP, claimed: TRAP, found: TRAP }],
      selfCheck: { performed: true, unsupportedClaims: [{ location: TRAP, claim: TRAP, issue: TRAP }] },
      company: { registrationStatus: TRAP, additionalFindings: [TRAP] },
      people: [{ name: TRAP, role: TRAP, source: TRAP, notes: TRAP }],
      businessAndOperations: { tradeAndSupplyChain: TRAP },
      rawDump: TRAP, evidenceIndex: ev
    });
    currentResult = { company: TRAP, country: TRAP, sectors: [TRAP], date: new Date().toISOString(), raw };
    renderResults(currentResult);
    researchHistory.length = 0; researchHistory.push(currentResult); renderHistory();
    return {
      trapElements: document.querySelectorAll('img[src="x"]').length,
      jsLink: !!document.querySelector('a[href^="javascript" i]'),
      shownAsText: document.getElementById('scoreBanner').innerText.includes('<img'),
      pwn: window.__pwn || 0
    };
  }, TRAP);
  expect(out.trapElements, 'strange code was turned into a real page element').toBe(0);
  expect(out.jsLink, 'a source link could run script').toBe(false);
  expect(out.shownAsText, 'the typed text should be visible as text').toBe(true);
  expect(out.pwn).toBe(0);

  // The PDF is a second page built separately, so it is checked separately.
  const [pdf] = await Promise.all([page.waitForEvent('popup'), page.evaluate(() => exportPDF())]);
  await pdf.waitForLoadState();
  expect(await pdf.evaluate(() => document.querySelectorAll('img[src="x"]').length), 'strange code became a real element in the PDF').toBe(0);
  expect(await pdf.evaluate(() => window.__pwn || 0)).toBe(0);
  expect(errors).toEqual([]);
});

test('@robot DilItem03_strange_code_in_documents_shows_as_plain_text', async ({ page }) => {
  await open(page);
  const out = await page.evaluate((TRAP) => {
    attachedDocs.length = 0;
    attachedDocs.push({ id: 'D1', name: TRAP, status: 'ready', pages: 3, pagesRead: 3, method: 'pdf_text', confidence: null, truncatedAt: null,
      lines: [{ n: 1, text: 'IBAN: ' + TRAP }], identifiers: [], provenance: null });
    const html = renderMechanicalChecks({ country: 'Belgium' });
    const box = document.createElement('div'); box.innerHTML = html; document.body.appendChild(box);
    return { elements: document.querySelectorAll('img[src="x"]').length, pwn: window.__pwn || 0 };
  }, TRAP);
  expect(out.elements, 'a document name or line became a real page element').toBe(0);
  expect(out.pwn).toBe(0);
});

test('@robot DilItem04_bad_bic_is_flagged', async ({ page }) => {
  await open(page);
  const res = await page.evaluate(() => {
    const check = (t, country) => bankChecks({ lines: [{ n: 1, text: t }] }, country).filter(x => /BIC/.test(x.check)).map(x => x.result);
    return {
      shape: check('SWIFT: ABC123', 'Belgium'),
      wrongCountry: check('SWIFT: NWBKGB2L', 'Belgium'),
      good: check('SWIFT: GEBABEBB', 'Belgium')
    };
  });
  expect(res.shape.join(' '), 'a code with the wrong shape must not look fine').not.toMatch(/structure valid/);
  expect(res.wrongCountry.join(' ')).toMatch(/country mismatch/);
  expect(res.good.join(' ')).toMatch(/structure valid/);
});

test('@robot DilItem05_iban_check_digits_pass_and_fail_correctly', async ({ page }) => {
  await open(page);
  const res = await page.evaluate(() => {
    const iban = t => bankChecks({ lines: [{ n: 1, text: t }] }, 'United Kingdom').filter(x => x.check === 'IBAN').map(x => x.result);
    return {
      good: iban('IBAN: GB29NWBK60161331926819'),
      goodWithSwift: iban('IBAN: GB29NWBK60161331926819 SWIFT: NWBKGB2L'),
      oneDigitChanged: iban('IBAN: GB29NWBK60161331926818')
    };
  });
  expect(res.good.join(' ')).toMatch(/valid/);
  expect(res.goodWithSwift.join(' '), 'a SWIFT code on the same line must not break a correct IBAN').toMatch(/valid/);
  expect(res.oneDigitChanged.join(' ')).toMatch(/FAIL/);
});

test('@robot DilItem06_clear_all_history_asks_first_then_empties', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    researchHistory.length = 0;
    researchHistory.push({ company: 'A', country: 'B', date: new Date().toISOString(), sectors: [], raw: { score: 50 } });
    persistHistory(); renderHistory();
  });
  // Say no: nothing may be deleted.
  page.once('dialog', d => d.dismiss());
  await page.evaluate(() => clearAllHistory());
  expect(await page.evaluate(() => researchHistory.length), 'it deleted without being allowed to').toBe(1);
  // Say yes: everything goes, on screen and in saved storage.
  let asked = '';
  page.once('dialog', d => { asked = d.message(); d.accept(); });
  await page.evaluate(() => clearAllHistory());
  expect(asked, 'it should have asked first').toMatch(/delete all/i);
  expect(await page.evaluate(() => researchHistory.length)).toBe(0);
  expect(await page.evaluate(() => localStorage.getItem('jdd_history'))).toBeNull();
  await expect(page.locator('#historyList')).toContainText('No research history yet');
});

test('@robot DilItem07_blocked_pdf_window_gives_a_clear_message', async ({ page }) => {
  const errors = await open(page);
  let message = '';
  page.on('dialog', d => { message = d.message(); d.dismiss(); });
  await page.evaluate(() => {
    currentResult = { company: 'Acme', country: 'Belgium', sectors: [], date: new Date().toISOString(), raw: { score: 70, executiveSummary: 'x' } };
    window.open = () => null;   // what a blocking browser does
    exportPDF();
  });
  expect(message, 'the user must be told why nothing opened').toMatch(/blocked/i);
  expect(errors, 'a blocked window must not crash the page').toEqual([]);
});

test('@robot DilItem08_history_from_an_older_version_still_opens', async ({ page }) => {
  const errors = await open(page);
  // An older save: no sectors, no website, no evidence list, no selfCheck, a
  // plain old-style report, and a stray null entry.
  await page.evaluate(() => {
    localStorage.setItem('jdd_history', JSON.stringify([
      null,
      { company: 'Old Co', country: 'France', date: '2026-01-01T00:00:00.000Z',
        raw: { score: 80, executiveSummary: 'Old summary', redFlags: [null, { severity: 'low', category: 'x', description: 'y' }], people: [null] } }
    ]));
  });
  await page.reload();
  await page.waitForFunction(() => typeof renderHistory === 'function');
  await page.evaluate(() => { showView('history', document.querySelectorAll('.nav-btn')[1]); renderHistory(); });
  await expect(page.locator('#historyList')).toContainText('Old Co');
  await page.evaluate(() => { loadFromHistory(researchHistory.findIndex(h => h.company === 'Old Co')); });
  await expect(page.locator('#scoreBanner')).toContainText('Old Co');
  await expect(page.locator('#tab-summary')).toContainText('Old summary');
  expect(errors, 'opening an old save threw errors:\n' + errors.join('\n')).toEqual([]);
});

async function showPendingReport(page) {
  await page.evaluate(() => {
    const raw = normalizeReport({ score: 40, executiveSummary: 'A summary', company: {}, redFlags: [], people: [],
      selfCheck: { performed: false, pending: true, auditId: '00000000-0000-4000-8000-000000000001' } });
    WORKER_URL = 'https://example.invalid/worker';
    currentResult = { company: 'Pending Co', country: 'France', date: new Date().toISOString(), raw };
    renderResults(currentResult);
    window.__result = currentResult;
  });
}

test('@robot DilItem09_second_check_runs_after_report_and_fills_in', async ({ page }) => {
  const errors = await open(page);
  await showPendingReport(page);
  await expect(page.locator('#selfCheckBox')).toContainText('second, different AI');
  const TRAPTXT = '<img src=x onerror="window.__pwn=1">';
  await page.evaluate((TRAPTXT) => {
    window.__sent = null;
    window.fetch = async (url, opts) => { window.__sent = JSON.parse(opts.body);
      return { ok: true, json: async () => ({ selfCheck: { performed: true, checkedBy: 'test', unsupportedClaims: [{ location: 'x', claim: TRAPTXT, issue: 'No evidence for this' }] } }) }; };
    return runAuditFollowUp(window.__result);
  }, TRAPTXT);
  const sent = await page.evaluate(() => window.__sent);
  expect(sent.mode).toBe('audit');
  expect(sent.auditId).toBe('00000000-0000-4000-8000-000000000001');
  await expect(page.locator('#selfCheckBox')).toContainText('No evidence for this');
  await expect(page.locator('#selfCheckBox')).not.toContainText('second, different AI');
  expect(await page.evaluate(() => document.querySelectorAll('img[src="x"]').length), 'strange code became a page element').toBe(0);
  expect(await page.evaluate(() => window.__pwn || 0)).toBe(0);
  expect(errors).toEqual([]);
});

test('@robot DilItem10_second_check_unreachable_keeps_the_report', async ({ page }) => {
  const errors = await open(page);
  await showPendingReport(page);
  await page.evaluate(() => { window.fetch = async () => { throw new Error('offline'); }; return runAuditFollowUp(window.__result); });
  await expect(page.locator('#selfCheckBox')).toContainText('could not be reached');
  await expect(page.locator('#tab-summary')).toContainText('A summary');
  expect(errors).toEqual([]);
});

test('@robot DilItem11_waiting_screen_is_honest', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    document.getElementById('progressPanel').classList.add('active');
    renderProgressSteps(['a', 'b', 'c']);
    startTimer();
    window.__real = { setInterval: window.setInterval };
  });
  await expect(page.locator('#progressPanel')).toContainText('Usually 2 to 4 minutes');
  await expect(page.locator('#progressPanel')).not.toContainText('up to a minute');
  await expect(page.locator('#runTimer')).toContainText('Started');
  await page.waitForTimeout(2500);
  const w = await page.evaluate(() => parseFloat(document.getElementById('progressBar').style.width));
  expect(w).toBeGreaterThan(0);
  expect(w).toBeLessThan(92.1);
  await page.evaluate(() => stopTimer());
  expect(errors).toEqual([]);
});

test('@robot DilItem12_unverified_company_is_not_called_risky', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    const raw = normalizeReport({ score: 45, executiveSummary: 'x', company: { registrationStatus: 'unclear', registrationConfidence: 'not_checked' }, redFlags: [{ category: 'c', severity: 'medium', description: 'd' }], people: [] });
    currentResult = { company: 'Panis', country: 'Belgium', date: new Date().toISOString(), raw };
    renderResults(currentResult);
  });
  const b = page.locator('#scoreBanner');
  await expect(b).toContainText('Could not verify this company');
  await expect(b).toContainText("Belgium's company register could not be searched");
  await expect(b).toContainText('45');
  await expect(b).not.toContainText('Serious concerns');
  expect(errors).toEqual([]);
});

test('@robot DilItem13_history_really_saves_and_survives_reload', async ({ page }) => {
  const errors = await open(page);
  const dialogs = [];
  page.on('dialog', d => { dialogs.push(d.message()); d.dismiss(); });
  await page.evaluate(() => {
    const raw = normalizeReport({ score: 70, executiveSummary: 'Saved summary', company: {}, redFlags: [], people: [] });
    currentResult = { company: 'Persist Co', country: 'France', date: new Date().toISOString(), raw };
    researchHistory.unshift(historySafe(currentResult));
    persistHistory();
  });
  expect(dialogs, 'a save error appeared').toEqual([]);
  await page.reload();
  const names = await page.evaluate(() => researchHistory.map(h => h.company));
  expect(names).toContain('Persist Co');
  expect(errors).toEqual([]);
});

test('@robot DilItem14_language_switch_english_spanish', async ({ page }) => {
  const errors = await open(page);
  await expect(page.locator('#lang-toggle .lang-btn')).toHaveCount(2);
  await expect(page.locator('.logo-sub')).toContainText('Check a company');
  await page.locator('#lang-toggle .lang-btn', { hasText: 'ES' }).click();
  await expect(page.locator('.logo-sub')).toContainText('Verifique una empresa');
  await expect(page.locator('#runBtn')).toContainText('Ejecutar debida diligencia');
  await expect(page.locator('label', { hasText: 'Nombre de la empresa' })).toBeVisible();
  await page.reload();
  await expect(page.locator('.logo-sub')).toContainText('Verifique una empresa');
  await page.locator('.sector-tag').first().click();
  const sectors = await page.evaluate(() => [...document.querySelectorAll('.sector-tag.selected')].map(e => e.getAttribute('data-value')));
  expect(sectors).toEqual(['Mining & Metals']);
  await page.evaluate(() => {
    const raw = normalizeReport({ score: 80, executiveSummary: 'x', company: { registrationStatus: 'active', registrationConfidence: 'verified' }, redFlags: [], people: [], evidenceIndex: { E1: {}, E2: {}, E3: {} } });
    currentResult = { company: 'Co', country: 'Belgium', date: new Date().toISOString(), raw };
    document.getElementById('resultsPanel').classList.add('active');
    renderResults(currentResult);
  });
  await expect(page.locator('#scoreBanner')).toContainText('Poca preocupación');
  await page.locator('#lang-toggle .lang-btn', { hasText: 'EN' }).click();
  await expect(page.locator('.logo-sub')).toContainText('Check a company');
  await expect(page.locator('#scoreBanner')).toContainText('Low concern');
  expect(errors).toEqual([]);
});
