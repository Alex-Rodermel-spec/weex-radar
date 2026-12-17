import test from 'node:test';
import assert from 'node:assert/strict';
import {primaryPublication} from '../lib/news-memory.mjs';
const a='2026-12-17T09:30:00Z',b='2026-12-17T09:36:00Z';
const meta=t=>'<meta property="article:published_time" content="'+t+'">';
const json=t=>'<script type="application/ld+json">'+JSON.stringify({'@type':'NewsArticle',datePublished:t})+'</script>';
test('conflicting explicit publisher timestamps cannot verify publication',()=>{
 assert.equal(primaryPublication(meta(a)+meta(b)),null);
 assert.equal(primaryPublication(meta(a)+json(b)),null);
 assert.equal(primaryPublication(json(a)+json(b)),null);
});
test('equivalent zoned timestamps agree, invalid dates remain unverified',()=>{
 assert.equal(primaryPublication(meta(a)+json('2026-12-17T10:30:00+01:00')),Date.parse(a));
 assert.equal(primaryPublication(meta('2026-12-17')),null);
 assert.equal(primaryPublication(json(a)),Date.parse(a));
});
