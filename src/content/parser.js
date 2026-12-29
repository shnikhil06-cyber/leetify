/**
 * Parses a Codeforces problem page DOM into structured metadata, statement HTML
 * fragments, and raw + group-annotated sample test pairs.
 */

import { splitAllSamples } from '../shared/splitter.js';

/**
 * Extracts contestId, problemIndex, problemType, and canonical problemKey from URL.
 */
export function parseProblemUrl(urlString) {
  const url = new URL(urlString);
  const path = url.pathname;

  let m = path.match(/^\/problemset\/problem\/(\d+)\/([^/]+)/i);
  if (m) {
    return {
      scope: 'problemset',
      contestId: m[1],
      problemIndex: m[2].toUpperCase(),
      problemKey: `${m[1]}${m[2].toUpperCase()}`,
      submitUrl: `${url.origin}/problemset/submit`,
      customTestUrl: `${url.origin}/problemset/customtest`,
      contestUrl: `${url.origin}/contest/${m[1]}`,
      statusUrl: `${url.origin}/problemset/status/${m[1]}/problem/${m[2].toUpperCase()}`
    };
  }

  m = path.match(/^\/contest\/(\d+)\/problem\/([^/]+)/i);
  if (m) {
    return {
      scope: 'contest',
      contestId: m[1],
      problemIndex: m[2].toUpperCase(),
      problemKey: `contest:${m[1]}:${m[2].toUpperCase()}`,
      submitUrl: `${url.origin}/contest/${m[1]}/submit`,
      customTestUrl: `${url.origin}/contest/${m[1]}/customtest`,
      contestUrl: `${url.origin}/contest/${m[1]}`,
      statusUrl: `${url.origin}/contest/${m[1]}/status/${m[2].toUpperCase()}`
    };
  }

  m = path.match(/^\/gym\/(\d+)\/problem\/([^/]+)/i);
  if (m) {
    return {
      scope: 'gym',
      contestId: m[1],
      problemIndex: m[2].toUpperCase(),
      problemKey: `gym:${m[1]}:${m[2].toUpperCase()}`,
      submitUrl: `${url.origin}/gym/${m[1]}/submit`,
      customTestUrl: `${url.origin}/gym/${m[1]}/customtest`,
      contestUrl: `${url.origin}/gym/${m[1]}`,
      statusUrl: `${url.origin}/gym/${m[1]}/status`
    };
  }

  m = path.match(/^\/problemset\/gymProblem\/(\d+)\/([^/]+)/i);
  if (m) {
    return {
      scope: 'gym',
      contestId: m[1],
      problemIndex: m[2].toUpperCase(),
      problemKey: `gym:${m[1]}:${m[2].toUpperCase()}`,
      submitUrl: `${url.origin}/gym/${m[1]}/submit`,
      customTestUrl: `${url.origin}/gym/${m[1]}/customtest`,
      contestUrl: `${url.origin}/gym/${m[1]}`,
      statusUrl: `${url.origin}/gym/${m[1]}/status`
    };
  }

  m = path.match(/^\/edu\/course\/(\d+)\/lesson\/([^/]+)\/practice\/contest\/(\d+)\/problem\/([^/]+)/i);
  if (m) {
    return {
      scope: 'edu',
      contestId: m[3],
      problemIndex: m[4].toUpperCase(),
      problemKey: `edu:${m[3]}:${m[4].toUpperCase()}`,
      submitUrl: `${url.origin}/edu/course/${m[1]}/lesson/${m[2]}/practice/contest/${m[3]}/submit`,
      customTestUrl: `${url.origin}/problemset/customtest`,
      contestUrl: `${url.origin}/edu/course/${m[1]}/lesson/${m[2]}/practice/contest/${m[3]}`,
      statusUrl: `${url.origin}/edu/course/${m[1]}/lesson/${m[2]}/practice/contest/${m[3]}/status`
    };
  }

  return null;
}

/**
 * Extracts text lines and `.test-example-line-N` group buckets from a Codeforces <pre>.
 */
export function extractPreLinesAndGroups(preEl) {
  if (!preEl) return { rawText: '', lineGroups: null };

  const lineDivs = preEl.querySelectorAll('.test-example-line');
  if (lineDivs.length > 0) {
    const groups = {};
    const allLines = [];
    for (const div of lineDivs) {
      const divClone = div.cloneNode(true);
      divClone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
      const text = (divClone.textContent || '').replace(/\r/g, '');
      allLines.push(text);
      for (const cls of div.classList) {
        const match = cls.match(/^test-example-line-(\d+)$/);
        if (match) {
          const idx = Number(match[1]);
          if (!groups[idx]) groups[idx] = [];
          groups[idx].push(text);
          break;
        }
      }
    }
    return {
      rawText: allLines.join('\n'),
      lineGroups: Object.keys(groups).length > 0 ? groups : null
    };
  }

  // Fallback: clone <pre> and replace <br> with \n so innerText/textContent preserves lines accurately
  const clone = preEl.cloneNode(true);
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  const rawText = (clone.textContent || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  return { rawText, lineGroups: null };
}

function sanitizeClonedMathIds(root) {
  const hasRenderedMath = root.querySelector('.MathJax, .MathJax_Display, .mjx-chtml, mjx-container');
  root.querySelectorAll('[id^="MathJax-Element"]').forEach((n) => n.removeAttribute('id'));
  if (hasRenderedMath) {
    root.querySelectorAll('script[type^="math/tex"]').forEach((s) => s.remove());
  }
}

function stripSectionTitle(el) {
  if (!el) return '';
  const clone = el.cloneNode(true);
  clone.querySelectorAll('.section-title').forEach((t) => t.remove());
  sanitizeClonedMathIds(clone);
  return clone.innerHTML.trim();
}

function extractCleanText(el) {
  if (!el) return '';
  const clone = el.cloneNode(true);
  clone
    .querySelectorAll('script, .MJX_Assistive_MathML, mjx-assistive-mml, .MathJax_Preview')
    .forEach((node) => node.remove());
  return clone.textContent.replace(/\s+/g, ' ').trim();
}

function extractPropertyText(propEl) {
  if (!propEl) return '';
  const clone = propEl.cloneNode(true);
  clone.querySelectorAll('.property-title').forEach((t) => t.remove());
  return clone.textContent.replace(/\s+/g, ' ').trim();
}

export function extractUserHandle(doc = document) {
  const profileLinks = doc.querySelectorAll('#header a[href^="/profile/"]');
  for (const a of profileLinks) {
    const m = a.getAttribute('href')?.match(/^\/profile\/([^/?#]+)/);
    if (m) return decodeURIComponent(m[1]);
  }
  return null;
}

export function extractCsrfToken(doc = document) {
  const meta = doc.querySelector('meta[name="X-Csrf-Token"]');
  if (meta?.getAttribute('content')) return meta.getAttribute('content');
  const span = doc.querySelector('.csrf-token[data-csrf]');
  if (span?.getAttribute('data-csrf')) return span.getAttribute('data-csrf');
  const input = doc.querySelector('input[name="csrf_token"]');
  if (input?.value) return input.value;
  return null;
}

export function extractTagsAndRating(doc = document) {
  const tagEls = doc.querySelectorAll('#sidebar .tag-box');
  const tags = [];
  let rating = null;

  for (const el of tagEls) {
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const title = el.getAttribute('title') || '';
    const ratingMatch = text.match(/^\*(\d+)$/);
    if (ratingMatch || /difficulty/i.test(title)) {
      if (ratingMatch) rating = Number(ratingMatch[1]);
    } else if (!/no tags/i.test(text)) {
      tags.push(text);
    }
  }

  return { tags, rating };
}

export function extractContestTimer(doc = document) {
  const phaseEl = doc.querySelector('#sidebar .contest-state-phase');
  const countdownEl = doc.querySelector('#sidebar .countdown');
  const contestPhase = phaseEl ? phaseEl.textContent.replace(/\s+/g, ' ').trim() : '';
  const countdown = countdownEl ? countdownEl.textContent.replace(/\s+/g, ' ').trim() : '';
  return { contestPhase, countdown };
}

export function extractSidebarMeta(doc = document) {
  const contestTitleEl = doc.querySelector('#sidebar .rtable a[href*="/contest/"], #sidebar .rtable a[href*="/gym/"]');
  const contestTitle = contestTitleEl ? contestTitleEl.textContent.replace(/\s+/g, ' ').trim() : '';
  const { contestPhase, countdown } = extractContestTimer(doc);

  const materials = [];
  doc.querySelectorAll('#sidebar .roundbox ul li a').forEach((a) => {
    const href = a.getAttribute('href');
    const label = a.textContent.replace(/\s+/g, ' ').trim();
    if (href && label && /editorial|tutorial|announcement|solution/i.test(label)) {
      materials.push({ label, href: new URL(href, doc.location?.href || 'https://codeforces.com').href });
    }
  });

  // Extract inline programTypeId options if the sidebar quick-submit form is present
  const compilers = [];
  doc.querySelectorAll('select[name="programTypeId"] option').forEach((opt) => {
    compilers.push({ value: opt.value, label: opt.textContent.replace(/\s+/g, ' ').trim() });
  });

  return { contestTitle, contestPhase, countdown, materials, compilers };
}

/**
 * Parses the full problem statement and splits all sample test cases.
 */
export function parseCodeforcesProblem(doc = document, urlString = globalThis.location?.href) {
  const stmt = doc.querySelector('.problem-statement');
  if (!stmt) return null;

  const urlInfo = parseProblemUrl(urlString);
  const header = stmt.querySelector('.header');
  const title = header?.querySelector('.title')?.textContent?.replace(/\s+/g, ' ').trim() || 'Codeforces Problem';
  const timeLimit = extractPropertyText(header?.querySelector('.time-limit'));
  const memoryLimit = extractPropertyText(header?.querySelector('.memory-limit'));
  const inputFile = extractPropertyText(header?.querySelector('.input-file'));
  const outputFile = extractPropertyText(header?.querySelector('.output-file'));

  // Narrative body: direct child divs inside .problem-statement without known section classes
  const knownClasses = new Set([
    'header',
    'input-specification',
    'output-specification',
    'sample-tests',
    'note',
    'epigraph'
  ]);
  const bodyParts = [];
  for (const child of stmt.children) {
    const hasKnown = [...child.classList].some((c) => knownClasses.has(c));
    if (!hasKnown) {
      const clone = child.cloneNode(true);
      sanitizeClonedMathIds(clone);
      bodyParts.push(clone.innerHTML);
    }
  }

  const inputSpecEl = stmt.querySelector('.input-specification');
  const outputSpecEl = stmt.querySelector('.output-specification');
  const noteEl = stmt.querySelector('.note');
  const epigraphEl = stmt.querySelector('.epigraph');

  const inputSpecHtml = stripSectionTitle(inputSpecEl);
  const outputSpecHtml = stripSectionTitle(outputSpecEl);
  const noteHtml = stripSectionTitle(noteEl);
  const epigraphHtml = epigraphEl ? epigraphEl.innerHTML.trim() : '';
  const inputSpecText = extractCleanText(inputSpecEl);

  const rawSamples = [];
  stmt.querySelectorAll('.sample-tests .sample-test').forEach((sampleEl) => {
    const inPre = sampleEl.querySelector('.input pre');
    const outPre = sampleEl.querySelector('.output pre');
    const parsedIn = extractPreLinesAndGroups(inPre);
    const parsedOut = extractPreLinesAndGroups(outPre);
    rawSamples.push({
      rawInput: parsedIn.rawText,
      rawOutput: parsedOut.rawText,
      inputLineGroups: parsedIn.lineGroups,
      outputLineGroups: parsedOut.lineGroups
    });
  });

  const split = splitAllSamples(rawSamples, inputSpecText);
  const { tags, rating } = extractTagsAndRating(doc);
  const sidebar = extractSidebarMeta(doc);
  const handle = extractUserHandle(doc);
  const csrfToken = extractCsrfToken(doc);

  return {
    urlInfo,
    title,
    timeLimit,
    memoryLimit,
    inputFile,
    outputFile,
    epigraphHtml,
    bodyHtml: bodyParts.join('\n'),
    inputSpecHtml,
    outputSpecHtml,
    noteHtml,
    inputSpecText,
    samples: split.groups,
    cases: split.flatCases,
    hasTestCountHeader: split.hasAnyTestCountHeader,
    tags,
    rating,
    handle,
    csrfToken,
    ...sidebar
  };
}
