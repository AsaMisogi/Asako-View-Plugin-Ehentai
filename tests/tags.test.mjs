import test from 'node:test';
import assert from 'node:assert/strict';
import { tagChinese } from '../tags.js';

test('常见语言、翻译状态、分类和内容标签只返回中文释义', () => {
  for (const [tag, expected] of [
    ['language:english', '英语'],
    ['language:chinese', '中文'],
    ['language:japanese', '日语'],
    ['language:translated', '已翻译'],
    ['language:poor grammar', '语法欠佳'],
    ['reclass:doujinshi', '同人志'],
    ['other:full color', '全彩'],
    ['other:artbook', '画集'],
    ['other:tankoubon', '单行本'],
    ['other:uncensored', '无码'],
    ['other:incomplete', '不完整'],
    ['female:angel', '天使'],
    ['male:glasses', '眼镜'],
    ['mixed:body swap', '身体互换'],
  ]) assert.equal(tagChinese(tag), expected, tag);
});

test('详情、列表、建议的大小写、下划线和空白差异不影响匹配', () => {
  for (const tag of ['  OtHeR : FULL__color  ', 'full color', 'misc:Full_Color', 'temp:full\tcolor'])
    assert.equal(tagChinese(tag), '全彩', tag);
  assert.equal(tagChinese('  Female : Schoolgirl__Uniform '), '女生校服');
  assert.equal(tagChinese('language:Traditional_Chinese'), '繁体中文');
  assert.equal(tagChinese('English'), '英语');
  assert.equal(tagChinese('reclass:IMAGE_SET'), '图集');
});

test('专名、未知命名空间和不完整词条不猜译，不把查询语法当成标签', () => {
  for (const ns of ['artist', 'group', 'parody', 'character', 'cosplayer', 'unknown'])
    assert.equal(tagChinese(ns + ':angel'), '', ns);
  for (const tag of [
    null, undefined, 0, {}, '', ':angel', 'other:', 'language:angel', 'reclass:chinese',
    'artist:full color', 'other:full color sample', 'other:full color$', 'other:angel:angel',
    'language:"english$"', 'female:*', 'other:constructor', '__proto__', 'toString',
  ]) assert.equal(tagChinese(tag), '', String(tag));
});
