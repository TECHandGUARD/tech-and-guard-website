import test from 'node:test';
import assert from 'node:assert/strict';
import {publicPosts} from '../supabase/functions/social-feed/feed.mjs';
test('only owned public unrestricted Facebook posts enter the blog', () => {
  const post = {from:{id:'1'}, privacy:{value:'EVERYONE'}, created_time:'2026-12-10', permalink_url:'https://www.facebook.com/posts/1'};
  assert.equal(publicPosts([post], [], '1').length, 1);
  for (const change of [{from:{id:'2'}}, {privacy:{}}, {targeting:{countries:['ZA']}}, {permalink_url:'https://facebook.com.invalid'}]) {
    assert.deepEqual(publicPosts([{...post,...change}], [], '1'), []);
  }
});
test('manually published Instagram reels render using their thumbnail and stable permalink', () => {
  const reel = {permalink:'https://www.instagram.com/reel/abc/', timestamp:'2026-12-10', media_type:'VIDEO',
    thumbnail_url:'https://example.cdninstagram.com/reel.jpg', caption:'Written on my phone'};
  const posts = publicPosts([], [reel,reel], '1');
  assert.equal(posts.length, 1);
  assert.equal(posts[0].caption, reel.caption);
  assert.equal(posts[0].image, reel.thumbnail_url);
});
