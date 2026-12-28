import test from 'node:test';
import assert from 'node:assert/strict';
import { compileRules, hydrate, missingMetadata, resetMetadata, ruleFields } from '../rules.js';
import { setLanguage } from '../i18n.js';

test('切换语言仅更新规则说明，不改规则键、原始标签与站点分类名', t => {
  t.after(() => setLanguage('zh'));
  const keys = Object.keys(ruleFields);
  const rules = { blockedTags:'artist:青山', blockedCategories:'image set' };
  for (const [lang, label, example] of [
    ['ja', 'カテゴリー', '入力します'],
    ['en', 'Categories', 'One tag per line'],
    ['zh', '分类', '每行一个'],
  ]) {
    setLanguage(lang);
    assert.equal(ruleFields.blockedCategories[0], label);
    assert.ok(ruleFields.blockedTags[1].includes(example));
    assert.deepEqual(Object.keys(ruleFields), keys);
    assert.ok(compileRules(rules).gallery({category:'Image Set'}));
    assert.ok(compileRules(rules).gallery({tags:['artist:青山']}));
  }
});

test('全局屏蔽：精确标签区分相近词和命名空间，旧关键词和评论规则互不干扰', () => {
  const options = {
    blockedTags: 'artist:青山\nlandscape',
    blockedIds: '456',
    blockedUploaders: 'Alice',
    blockedTitles: '旧作',
    block: 'travel',
    blockedComments: '@bob\n重复',
  };
  const rules = compileRules(options);
  assert.ok(rules.gallery({ tags: ['artist:青山'] }));
  assert.ok(!rules.gallery({ tags: ['artist:青山工作室', 'group:青山', 'other:landscapes'] }));
  assert.ok(rules.gallery({ tags: ['other:LANDSCAPE'] }));
  assert.ok(rules.gallery({ titleJpn: '旧作集' }));
  assert.ok(rules.gallery({ uploader: 'alice' }));
  assert.ok(rules.gallery({ title: 'Travel · 02' }));
  assert.ok(rules.gallery({ gid: 456 }));
  assert.ok(!rules.gallery({ title: '重复' }));
  assert.ok(rules.comment({ author: 'Bob', text: '…' }));
  assert.ok(rules.comment({ author: 'Carol', text: '重复发布' }));
  assert.ok(!rules.comment({ author: 'Bobby', text: 'travel' }));
  const paused = compileRules({ ...options, blockEnabled: false });
  assert.ok(!paused.needsTags && !paused.gallery({ gid: 456 }) && !paused.comment({ author: 'Bob' }));
});

test('云端 50 条分两批；按站点区分缓存，取消后不显示迟到的页数和标签', async () => {
  resetMetadata();
  const make = (site) => Array.from({ length: 50 }, (_, i) => ({ site, gid: i + 1, token: 'deadbeef99' }));
  const started = [], painted = [];
  const service = {
    async metadata(batch) {
      started.push(batch.length);
      return new Map(batch.map(b => [b, { pages: b.gid, tags: ['language:chinese'] }]));
    },
  };
  const books = make('eh');
  await hydrate(missingMetadata(books, true, true), service, new AbortController().signal,
    batch => painted.push(batch.length));
  assert.deepEqual(started, [25,25]);
  assert.deepEqual(painted, [25,25]);
  const repeated = make('eh');
  assert.equal(missingMetadata(repeated, true, true).length, 0);
  assert.equal(repeated[49].pages, 50);
  assert.equal(repeated[49].language, 'chinese');
  const other = make('ex');
  assert.equal(missingMetadata(other, true, true).length, 50);
  const cancel = new AbortController();
  await assert.rejects(hydrate(other, {
    async metadata(batch) {
      cancel.abort();
      return service.metadata(batch);
    },
  }, cancel.signal, () => assert.fail('已切站，不应更新旧列表')), { name: 'AbortError' });
  assert.equal(missingMetadata(other, true, true).length, 50);
  assert.equal(other[0].pages, undefined);
  resetMetadata();
  assert.equal(missingMetadata(make('eh'), true, true).length, 50);
});

test('元数据：相交批次按站点、编号和 token 合并；取消一个列表不影响另一列表的对象', async () => {
  const { hydrate, missingMetadata } = await import('../rules.js?shared');
  const a = { site: 'eh', gid: 1, token: 'a' },
    copy = { ...a };
  const hold = Promise.withResolvers(),
    started = Promise.withResolvers();
  const calls = [];
  const service = {
    async metadata(batch, signal, rank) {
      calls.push(batch.map((b) => [b.site, b.gid, b.token]));
      if (batch.includes(a)) {
        started.resolve({ signal, rank });
        await hold.promise;
      }
      return new Map(batch.map((b) => [b, { pages: 12, tags: ['language:japanese'] }]));
    },
  };
  const cancel = new AbortController();
  const old = hydrate([a], service, cancel.signal, () => assert.fail('取消后不能写旧列表'), { priority: 4 });
  const shared = await started.promise;
  assert.equal(shared.rank(), 4);
  const batch = [copy, { ...copy }, { ...copy, token: 'b' }];
  const current = hydrate(batch, service, new AbortController().signal, (rows, found) => {
    assert.deepEqual(rows, batch);
    assert.ok(batch.every((b) => found.get(b)?.pages === 12 && b.language === 'japanese'));
  });
  assert.equal(shared.rank(), 1);
  cancel.abort();
  await assert.rejects(old, { name: 'AbortError' });
  assert.equal(shared.signal.aborted, false);
  hold.resolve();
  await current;
  assert.equal(a.pages, undefined);
  assert.equal(missingMetadata([{ ...a, site: 'ex' }], true, true).length, 1);
  assert.deepEqual(calls, [[['eh', 1, 'a']], [['eh', 1, 'b']]]);
});

test('元数据：眼前项先查，第二批错误只返回本批空映射；第四批后等满 5100ms', async (t) => {
  const { hydrate, missingMetadata } = await import('../rules.js?pace');
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 10000 });
  const books = Array.from({ length: 101 }, (_, i) => ({ site: 'eh', gid: i + 1, token: 'a' }));
  const results = [],
    fourth = Promise.withResolvers();
  const work = hydrate(
    books,
    {
      async metadata(batch) {
        if (results.length === 1) throw Error('断线');
        return new Map(batch.map((b) => [b, { pages: b.gid, tags: [] }]));
      },
    },
    new AbortController().signal,
    (batch, found) => {
      results.push([batch[0].gid, batch.length, found.size]);
      if (results.length === 4) fourth.resolve();
    },
    { visible: (b) => b.gid === 101 },
  );
  await fourth.promise;
  t.mock.timers.tick(5099);
  await Promise.resolve();
  assert.equal(results.length, 4);
  t.mock.timers.tick(1);
  await work;
  assert.deepEqual(results, [
    [101, 25, 25],
    [25, 25, 0],
    [50, 25, 25],
    [75, 25, 25],
    [100, 1, 1],
  ]);
  assert.deepEqual(
    missingMetadata(books, true, true).map((b) => b.gid),
    books.slice(24, 49).map((b) => b.gid),
  );
  assert.deepEqual([books[0].pages, books[24].pages, books[100].pages], [1, undefined, 101]);
});
