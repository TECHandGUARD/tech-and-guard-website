function httpsUrl(value, domains) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.searchParams.has('access_token')) return '';
    if (!domains.some(host => url.hostname === host || url.hostname.endsWith('.' + host))) return '';
    return url.href;
  } catch { return ''; }
}

export function publicPosts(facebook, instagram, pageId) {
  const posts = [];
  function add(network, link, caption, date, image) {
    const url = httpsUrl(link, [network === 'Facebook' ? 'facebook.com' : 'instagram.com']);
    if (!url || !Number.isFinite(Date.parse(date))) return;
    posts.push({network, url, caption: typeof caption === 'string' ? caption : '', date,
      image: httpsUrl(image, ['fbcdn.net','cdninstagram.com','facebook.com','instagram.com'])});
  }
  for (const item of facebook) {
    if (item.from?.id === pageId && item.privacy?.value === 'EVERYONE' && !item.targeting && !item.feed_targeting) {
      add('Facebook', item.permalink_url, item.message, item.created_time, item.full_picture);
    }
  }
  for (const item of instagram) {
    add('Instagram', item.permalink, item.caption, item.timestamp,
      item.media_type === 'VIDEO' ? item.thumbnail_url : item.media_url);
  }
  const unique = [];
  for (const post of posts.sort((a,b) => Date.parse(b.date) - Date.parse(a.date))) {
    if (unique.some(other => other.url === post.url)) continue;
    // Only collapse a cross-post when its caption and exact media asset both match.
    if (post.caption && post.image && unique.some(other => other.network !== post.network &&
      other.caption === post.caption && other.image === post.image)) continue;
    unique.push(post);
  }
  return unique.slice(0,12);
}
