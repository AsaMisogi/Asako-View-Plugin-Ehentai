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
