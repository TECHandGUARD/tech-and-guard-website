import {useEffect, useState} from 'react';

type Post = {network: string; caption: string; image: string; date: string; url: string};
const format = new Intl.DateTimeFormat('en-ZA', {dateStyle: 'medium', timeZone: 'Africa/Johannesburg'});

export function SocialFeed() {
  const [posts, setPosts] = useState<Post[]>([]);
  useEffect(() => {
    const endpoint = import.meta.env.VITE_SOCIAL_FEED_URL ||
      'https://vthjdkwfvbfryofsmtdb.supabase.co/functions/v1/social-feed';
    const controller = new AbortController();
    fetch(endpoint, {signal: controller.signal}).then(async response => {
      if (response.ok) setPosts(await response.json());
    }).catch(() => {});
    return () => controller.abort();
  }, []);
  if (!posts.length) return null;
  return <section className="journal-guides" aria-labelledby="social-heading">
    <h2 id="social-heading">Latest from Tech and Guard</h2>
    {posts.map(post => <article key={post.url} className="journal-guide-card">
      {post.image && <img src={post.image} loading="lazy" alt="" referrerPolicy="no-referrer"/>}
      <div><p className="journal-kicker">{post.network} · <time dateTime={post.date}>{format.format(new Date(post.date))}</time></p>
      {post.caption && <p style={{whiteSpace:'pre-line', overflowWrap:'anywhere'}}>{post.caption}</p>}
      <a className="journal-link" href={post.url}>View on {post.network}</a></div>
    </article>)}
  </section>;
}
