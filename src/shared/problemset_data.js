/**
 * Pure data helpers for the LeetCode-inspired Codeforces Problemset interface:
 * difficulty classification, topic taxonomy, filtering, sorting, user progress
 * stats, DOM fallback extraction, and deterministic Daily Challenge selection.
 */

export const PRIMARY_TOPICS = [
  { id: 'math', label: 'Math', cfTags: ['math'] },
  { id: 'brute_force', label: 'Brute Force', cfTags: ['brute force'] },
  { id: 'greedy', label: 'Greedy', cfTags: ['greedy'] },
  { id: 'dp', label: 'Dynamic Programming (DP)', cfTags: ['dp'] },
  { id: 'graphs', label: 'Graphs', cfTags: ['graphs'] },
  { id: 'trees', label: 'Trees', cfTags: ['trees'] },
  { id: 'bitmasks', label: 'Bitmasks', cfTags: ['bitmasks'] },
  { id: 'bit_manipulation', label: 'Bit Manipulation', cfTags: ['bitmasks', 'bit manipulation'] },
  { id: 'binary_search', label: 'Binary Search', cfTags: ['binary search'] },
  { id: 'two_pointers', label: 'Two Pointers', cfTags: ['two pointers'] },
  { id: 'sliding_window', label: 'Sliding Window', cfTags: ['sliding window', 'two pointers'] },
  { id: 'sorting', label: 'Sorting', cfTags: ['sortings', 'sorting'] },
  { id: 'strings', label: 'Strings', cfTags: ['strings'] },
  { id: 'combinatorics', label: 'Combinatorics', cfTags: ['combinatorics'] },
  { id: 'number_theory', label: 'Number Theory', cfTags: ['number theory'] },
  { id: 'data_structures', label: 'Data Structures', cfTags: ['data structures'] },
  { id: 'dfs_bfs', label: 'DFS and BFS', cfTags: ['dfs and similar', 'bfs'] },
  { id: 'implementation', label: 'Implementation', cfTags: ['implementation'] },
  { id: 'constructive', label: 'Constructive Algorithms', cfTags: ['constructive algorithms'] }
];

const EXTRA_TOPIC_LABELS = {
  'dsu': 'Disjoint Set Union (DSU)',
  'shortest paths': 'Shortest Paths',
  'hashing': 'Hashing',
  'geometry': 'Geometry',
  'games': 'Game Theory',
  'probabilities': 'Probabilities',
  'interactive': 'Interactive',
  'divide and conquer': 'Divide and Conquer',
  'matrices': 'Matrices',
  'flows': 'Network Flows',
  'fft': 'FFT',
  'ternary search': 'Ternary Search',
  'string suffix structures': 'Suffix Structures',
  'expression parsing': 'Expression Parsing',
  'meet-in-the-middle': 'Meet in the Middle',
  'graph matchings': 'Graph Matchings',
  '2-sat': '2-SAT',
  'chinese remainder theorem': 'Chinese Remainder Theorem',
  'schedules': 'Schedules'
};

export function classifyDifficulty(rating) {
  const num = Number(rating);
  if (!Number.isFinite(num) || num <= 0) {
    return { key: 'unrated', label: 'Unrated', rank: 4 };
  }
  if (num <= 1200) {
    return { key: 'easy', label: 'Easy', rank: 1 };
  }
  if (num <= 1800) {
    return { key: 'medium', label: 'Medium', rank: 2 };
  }
  return { key: 'hard', label: 'Hard', rank: 3 };
}

export function formatTagLabel(tag) {
  if (EXTRA_TOPIC_LABELS[tag]) return EXTRA_TOPIC_LABELS[tag];
  return tag
    .split(/\s+/)
    .map((w) => (w === 'dp' ? 'DP' : w === 'dfs' ? 'DFS' : w === 'bfs' ? 'BFS' : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

/**
 * Extracts real problem rows from an existing Codeforces `table.problems` DOM
 * (used immediately before/alongside the Codeforces API archive).
 */
export function extractProblemsFromDom(doc, origin = 'https://codeforces.com') {
  const table = doc.querySelector('table.problems');
  if (!table) return [];

  const rows = [...table.querySelectorAll('tr')].filter((tr) => tr.querySelector('td'));
  const problems = [];

  for (const row of rows) {
    const cells = row.querySelectorAll('td');
    if (cells.length < 2) continue;

    const idLink = cells[0].querySelector('a');
    const nameCell = cells[1];
    const nameLinks = [...nameCell.querySelectorAll('a')];
    const titleLink = nameLinks.find((a) => !((a.getAttribute('href') || '').includes('tags='))) || idLink;

    const rawId = (idLink?.textContent || cells[0].textContent || '').trim();
    const idMatch = rawId.match(/^(\d+)\s*([A-Za-z0-9]+)$/);
    const contestId = idMatch ? Number(idMatch[1]) : 0;
    const index = idMatch ? idMatch[2].toUpperCase() : rawId.toUpperCase();
    const problemId = contestId ? `${contestId}${index}` : rawId;

    const href = titleLink?.getAttribute('href') || idLink?.getAttribute('href') || '';
    const url = href ? new URL(href, origin).href : `${origin}/problemset/problem/${contestId}/${index}`;
    const name = (titleLink?.textContent || '').replace(/\s+/g, ' ').trim();

    const tags = nameLinks
      .filter((a) => (a.getAttribute('href') || '').includes('tags='))
      .map((a) => a.textContent.replace(/\s+/g, ' ').trim().toLowerCase())
      .filter(Boolean);

    const ratingText = row.querySelector('.ProblemRating')?.textContent?.trim() || '';
    const ratingVal = /^\d+$/.test(ratingText) ? Number(ratingText) : null;
    const diff = classifyDifficulty(ratingVal);

    const solvedText = (cells[cells.length - 1]?.textContent || '').replace(/[^\d]/g, '');
    const solvedCount = solvedText ? Number(solvedText) : null;

    const status = row.classList.contains('accepted-problem')
      ? 'solved'
      : row.classList.contains('rejected-problem')
        ? 'attempted'
        : 'unsolved';

    if (!name && !problemId) continue;

    problems.push({
      problemId,
      contestId,
      index,
      name,
      url,
      tags: [...new Set(tags)],
      rating: ratingVal,
      difficulty: diff.key,
      difficultyLabel: diff.label,
      difficultyRank: diff.rank,
      solvedCount,
      status
    });
  }

  return problems;
}

/**
 * Normalizes Codeforces API `problemset.problems` + optional `user.status` map
 * into unified problem records, merging any DOM-detected statuses cleanly.
 */
export function buildProblemsFromApi(apiResult, statusByKey = {}, domProblems = [], origin = 'https://codeforces.com') {
  const apiProblems = apiResult?.problems || [];
  const statsList = apiResult?.problemStatistics || [];

  const solvedCountMap = new Map();
  for (const st of statsList) {
    if (st.contestId && st.index) {
      solvedCountMap.set(`${st.contestId}${String(st.index).toUpperCase()}`, st.solvedCount ?? null);
    }
  }

  const domStatusMap = new Map();
  for (const dp of domProblems) {
    if (dp.status && dp.status !== 'unsolved') {
      domStatusMap.set(dp.problemId, dp.status);
    }
  }

  const out = [];
  const seen = new Set();

  for (const p of apiProblems) {
    if (!p.contestId || !p.index) continue;
    const index = String(p.index).toUpperCase();
    const problemId = `${p.contestId}${index}`;
    if (seen.has(problemId)) continue;
    seen.add(problemId);

    const rating = Number.isFinite(Number(p.rating)) && Number(p.rating) > 0 ? Number(p.rating) : null;
    const diff = classifyDifficulty(rating);
    const status = statusByKey[problemId] || domStatusMap.get(problemId) || 'unsolved';

    out.push({
      problemId,
      contestId: Number(p.contestId),
      index,
      name: p.name || problemId,
      url: `${origin}/problemset/problem/${p.contestId}/${index}`,
      tags: Array.isArray(p.tags) ? p.tags.map((t) => String(t).toLowerCase()) : [],
      rating,
      difficulty: diff.key,
      difficultyLabel: diff.label,
      difficultyRank: diff.rank,
      solvedCount: solvedCountMap.get(problemId) ?? null,
      status
    });
  }

  return out;
}

/**
 * Builds the sidebar Topic catalog with accurate problem counts from the active dataset.
 */
export function buildTopicCatalog(problems) {
  const tagCounts = new Map();
  for (const p of problems) {
    for (const t of p.tags || []) {
      tagCounts.set(t, (tagCounts.get(t) || 0) + 1);
    }
  }

  const primaryCfTags = new Set();
  const primary = PRIMARY_TOPICS.map((topic) => {
    topic.cfTags.forEach((t) => primaryCfTags.add(t));
    // Count distinct problems matching any cfTag in this topic entry
    let count = 0;
    for (const p of problems) {
      if (topic.cfTags.some((t) => p.tags.includes(t))) count++;
    }
    return {
      id: topic.id,
      label: topic.label,
      cfTags: topic.cfTags,
      count,
      isPrimary: true
    };
  });

  const extra = [];
  for (const [tag, count] of tagCounts.entries()) {
    if (primaryCfTags.has(tag)) continue;
    extra.push({
      id: `tag:${tag}`,
      label: formatTagLabel(tag),
      cfTags: [tag],
      count,
      isPrimary: false
    });
  }
  extra.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  return { primary, extra, all: [...primary, ...extra] };
}

function problemMatchesTopic(problem, topicDef) {
  if (!topicDef) return true;
  return topicDef.cfTags.some((tag) => problem.tags.includes(tag));
}

/**
 * Applies all filters (difficulty, topics, status, rating min/max, search) and sorting together.
 */
export function filterAndSortProblems(problems, filters = {}, topicCatalogAll = null) {
  const {
    difficulties = [], // e.g. ['easy', 'medium'] — empty means all
    topicIds = [], // e.g. ['dp', 'graphs'] — empty means all
    topicMatchMode = 'all', // 'all' | 'any'
    statuses = [], // e.g. ['solved', 'attempted', 'unsolved'] — empty means all
    minRating = '',
    maxRating = '',
    search = '',
    sortBy = 'id_desc'
  } = filters;

  const catalog = topicCatalogAll || buildTopicCatalog(problems).all;
  const topicMap = new Map(catalog.map((t) => [t.id, t]));
  const activeTopics = topicIds.map((id) => topicMap.get(id)).filter(Boolean);

  const hasMin = minRating !== '' && minRating !== null && Number.isFinite(Number(minRating));
  const hasMax = maxRating !== '' && maxRating !== null && Number.isFinite(Number(maxRating));
  const minR = hasMin ? Number(minRating) : -Infinity;
  const maxR = hasMax ? Number(maxRating) : Infinity;

  const q = String(search || '').trim().toLowerCase();

  const filtered = problems.filter((p) => {
    if (difficulties.length > 0 && !difficulties.includes(p.difficulty)) {
      return false;
    }

    if (statuses.length > 0 && !statuses.includes(p.status)) {
      return false;
    }

    if (hasMin || hasMax) {
      if (p.rating === null || p.rating === undefined) return false;
      if (p.rating < minR || p.rating > maxR) return false;
    }

    if (activeTopics.length > 0) {
      const ok =
        topicMatchMode === 'any'
          ? activeTopics.some((t) => problemMatchesTopic(p, t))
          : activeTopics.every((t) => problemMatchesTopic(p, t));
      if (!ok) return false;
    }

    if (q) {
      const matchId = p.problemId.toLowerCase().includes(q);
      const matchName = p.name.toLowerCase().includes(q);
      const matchTag = p.tags.some((t) => t.includes(q));
      if (!matchId && !matchName && !matchTag) return false;
    }

    return true;
  });

  const compareIds = (a, b) => {
    if (a.contestId !== b.contestId) return a.contestId - b.contestId;
    return a.index.localeCompare(b.index, undefined, { numeric: true });
  };

  const sorted = filtered.slice();
  switch (sortBy) {
    case 'id_asc':
      sorted.sort(compareIds);
      break;
    case 'id_desc':
      sorted.sort((a, b) => compareIds(b, a));
      break;
    case 'diff_asc':
      sorted.sort((a, b) => {
        if (a.difficultyRank !== b.difficultyRank) return a.difficultyRank - b.difficultyRank;
        return (a.rating ?? 99999) - (b.rating ?? 99999) || compareIds(b, a);
      });
      break;
    case 'diff_desc':
      sorted.sort((a, b) => {
        const ra = a.difficulty === 'unrated' ? -1 : a.difficultyRank;
        const rb = b.difficulty === 'unrated' ? -1 : b.difficultyRank;
        if (ra !== rb) return rb - ra;
        return (b.rating ?? -1) - (a.rating ?? -1) || compareIds(b, a);
      });
      break;
    case 'rating_asc':
      sorted.sort((a, b) => {
        if (a.rating === null && b.rating === null) return compareIds(b, a);
        if (a.rating === null) return 1;
        if (b.rating === null) return -1;
        return a.rating - b.rating || compareIds(b, a);
      });
      break;
    case 'rating_desc':
      sorted.sort((a, b) => {
        if (a.rating === null && b.rating === null) return compareIds(b, a);
        if (a.rating === null) return 1;
        if (b.rating === null) return -1;
        return b.rating - a.rating || compareIds(b, a);
      });
      break;
    case 'name_asc':
      sorted.sort((a, b) => a.name.localeCompare(b.name) || compareIds(a, b));
      break;
    case 'name_desc':
      sorted.sort((a, b) => b.name.localeCompare(a.name) || compareIds(a, b));
      break;
    case 'solved_desc':
      sorted.sort((a, b) => (b.solvedCount ?? -1) - (a.solvedCount ?? -1) || compareIds(b, a));
      break;
    default:
      sorted.sort((a, b) => compareIds(b, a));
  }

  return sorted;
}

/**
 * Computes real progress statistics from the loaded problems list.
 */
export function computeProgressStats(problems) {
  const stats = {
    total: problems.length,
    solved: 0,
    attempted: 0,
    unsolved: 0,
    byDifficulty: {
      easy: { total: 0, solved: 0, attempted: 0 },
      medium: { total: 0, solved: 0, attempted: 0 },
      hard: { total: 0, solved: 0, attempted: 0 },
      unrated: { total: 0, solved: 0, attempted: 0 }
    }
  };

  for (const p of problems) {
    if (p.status === 'solved') stats.solved++;
    else if (p.status === 'attempted') stats.attempted++;
    else stats.unsolved++;

    const bucket = stats.byDifficulty[p.difficulty] || stats.byDifficulty.unrated;
    bucket.total++;
    if (p.status === 'solved') bucket.solved++;
    else if (p.status === 'attempted') bucket.attempted++;
  }

  return stats;
}

/**
 * Deterministically picks one real Codeforces problem for the given calendar date (`YYYY-MM-DD`).
 * Prefers rated problems (800-2100) when available so daily questions are well-scoped.
 */
export function selectDailyChallenge(problems, dateStr = new Date().toISOString().slice(0, 10)) {
  if (!Array.isArray(problems) || problems.length === 0) return null;

  const ratedPool = problems.filter((p) => p.rating !== null && p.rating >= 800 && p.rating <= 2100);
  const pool = ratedPool.length > 0 ? ratedPool : problems;

  // Deterministic ordering by problemId so the daily pick doesn't drift on re-sorts
  const stablePool = pool
    .slice()
    .sort((a, b) => (a.contestId !== b.contestId ? a.contestId - b.contestId : a.index.localeCompare(b.index)));

  let hash = 2166136261;
  for (let i = 0; i < dateStr.length; i++) {
    hash ^= dateStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const idx = (hash >>> 0) % stablePool.length;
  return {
    date: dateStr,
    problem: stablePool[idx]
  };
}
