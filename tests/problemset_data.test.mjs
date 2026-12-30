import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProblemsFromApi,
  buildTopicCatalog,
  classifyDifficulty,
  computeProgressStats,
  filterAndSortProblems,
  PRIMARY_TOPICS,
  selectDailyChallenge
} from '../src/shared/problemset_data.js';

const SAMPLE_API = {
  problems: [
    { contestId: 2305, index: 'H', name: 'Tool Rental', rating: 2200, tags: ['bitmasks', 'combinatorics', 'dp', 'greedy'] },
    { contestId: 2305, index: 'G2', name: 'Leaf Fall and a Bird (Hard)', rating: 1800, tags: ['dfs and similar', 'dp', 'greedy', 'trees'] },
    { contestId: 2305, index: 'C', name: 'Who Clapped?', rating: 1000, tags: ['constructive algorithms', 'greedy', 'implementation', 'math'] },
    { contestId: 2305, index: 'A', name: 'Quiet-Hour Alarm', rating: 800, tags: ['brute force', 'implementation'] },
    { contestId: 4, index: 'A', name: 'Watermelon', rating: 800, tags: ['brute force', 'math'] },
    { contestId: 2305, index: 'B', name: 'Stable Wall', rating: 1300, tags: ['bitmasks', 'sortings', 'two pointers'] },
    { contestId: 2305, index: 'X', name: 'Experimental Unrated', tags: ['graphs'] }
  ],
  problemStatistics: [
    { contestId: 2305, index: 'H', solvedCount: 655 },
    { contestId: 2305, index: 'G2', solvedCount: 1746 },
    { contestId: 2305, index: 'C', solvedCount: 10223 },
    { contestId: 2305, index: 'A', solvedCount: 17566 },
    { contestId: 4, index: 'A', solvedCount: 400000 },
    { contestId: 2305, index: 'B', solvedCount: 13260 }
  ]
};

test('classifyDifficulty maps exact Codeforces rating ranges', () => {
  assert.equal(classifyDifficulty(800).key, 'easy');
  assert.equal(classifyDifficulty(1200).key, 'easy');
  assert.equal(classifyDifficulty(1300).key, 'medium');
  assert.equal(classifyDifficulty(1800).key, 'medium');
  assert.equal(classifyDifficulty(1900).key, 'hard');
  assert.equal(classifyDifficulty(3400).key, 'hard');
  assert.equal(classifyDifficulty(null).key, 'unrated');
  assert.equal(classifyDifficulty(0).key, 'unrated');
});

test('buildProblemsFromApi preserves real Codeforces fields, ratings, URLs, and statuses', () => {
  const problems = buildProblemsFromApi(
    SAMPLE_API,
    { '2305A': 'solved', '2305B': 'attempted' },
    [{ problemId: '4A', status: 'solved' }]
  );

  assert.equal(problems.length, 7);
  const rental = problems.find((p) => p.problemId === '2305H');
  assert.equal(rental.url, 'https://codeforces.com/problemset/problem/2305/H');
  assert.equal(rental.difficulty, 'hard');
  assert.equal(rental.rating, 2200);
  assert.equal(rental.solvedCount, 655);
  assert.equal(rental.status, 'unsolved');

  assert.equal(problems.find((p) => p.problemId === '2305A').status, 'solved');
  assert.equal(problems.find((p) => p.problemId === '2305B').status, 'attempted');
  assert.equal(problems.find((p) => p.problemId === '4A').status, 'solved');
});

test('buildTopicCatalog covers all 19 requested primary topics with exact counts', () => {
  assert.equal(PRIMARY_TOPICS.length, 19);
  const problems = buildProblemsFromApi(SAMPLE_API, {});
  const catalog = buildTopicCatalog(problems);

  const byId = new Map(catalog.primary.map((t) => [t.id, t]));
  assert.equal(byId.get('dp').count, 2);
  assert.equal(byId.get('bitmasks').count, 2);
  assert.equal(byId.get('bit_manipulation').count, 2);
  assert.equal(byId.get('dfs_bfs').count, 1);
  assert.equal(byId.get('sorting').count, 1);
  assert.equal(byId.get('two_pointers').count, 1);
  assert.equal(byId.get('sliding_window').count, 1);
  assert.equal(byId.get('math').count, 2);
});

test('filterAndSortProblems combines difficulty, multiple topics, status, rating range, search, and sorting', () => {
  const problems = buildProblemsFromApi(SAMPLE_API, { '2305A': 'solved', '4A': 'solved', '2305B': 'attempted' });
  const catalog = buildTopicCatalog(problems);

  // Multi-topic AND filter: dp + greedy
  const dpGreedy = filterAndSortProblems(problems, { topicIds: ['dp', 'greedy'], topicMatchMode: 'all' }, catalog.all);
  assert.deepEqual(dpGreedy.map((p) => p.problemId), ['2305H', '2305G2']);

  // Multi-topic OR filter: trees OR combinatorics
  const orTopics = filterAndSortProblems(problems, { topicIds: ['trees', 'combinatorics'], topicMatchMode: 'any' }, catalog.all);
  assert.deepEqual(orTopics.map((p) => p.problemId), ['2305H', '2305G2']);

  // Difficulty + status + rating range + search combined
  const combined = filterAndSortProblems(
    problems,
    {
      difficulties: ['easy'],
      statuses: ['solved'],
      minRating: '800',
      maxRating: '1000',
      search: 'water'
    },
    catalog.all
  );
  assert.deepEqual(combined.map((p) => p.problemId), ['4A']);

  // Numeric Problem ID ascending (4A comes before 2305A)
  const idAsc = filterAndSortProblems(problems, { sortBy: 'id_asc' }, catalog.all);
  assert.equal(idAsc[0].problemId, '4A');

  // Rating ascending puts unrated last
  const ratingAsc = filterAndSortProblems(problems, { sortBy: 'rating_asc' }, catalog.all);
  assert.equal(ratingAsc[ratingAsc.length - 1].problemId, '2305X');

  // Alphabetical A-Z
  const alpha = filterAndSortProblems(problems, { sortBy: 'name_asc' }, catalog.all);
  assert.equal(alpha[0].name, 'Experimental Unrated');
});

test('computeProgressStats and selectDailyChallenge calculate exact counts and deterministic pick', () => {
  const problems = buildProblemsFromApi(SAMPLE_API, {
    '2305A': 'solved',
    '4A': 'solved',
    '2305B': 'attempted'
  });
  const stats = computeProgressStats(problems);
  assert.equal(stats.total, 7);
  assert.equal(stats.solved, 2);
  assert.equal(stats.attempted, 1);
  assert.equal(stats.unsolved, 4);
  assert.equal(stats.byDifficulty.easy.total, 3);
  assert.equal(stats.byDifficulty.easy.solved, 2);
  assert.equal(stats.byDifficulty.medium.attempted, 1);
  assert.equal(stats.byDifficulty.hard.total, 1);

  const d1 = selectDailyChallenge(problems, '2026-12-30');
  const d2 = selectDailyChallenge(problems, '2026-12-30');
  assert.ok(d1 && d1.problem);
  assert.equal(d1.problem.problemId, d2.problem.problemId);
  assert.ok(d1.problem.rating >= 800 && d1.problem.rating <= 2100);
});
