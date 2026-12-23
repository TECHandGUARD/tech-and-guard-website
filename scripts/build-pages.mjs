import fs from 'node:fs';
import {createServer, loadEnv} from 'vite';
import {createElement} from 'react';
import {renderToString} from 'react-dom/server';
import {blogHome, blogPages} from '../src/blog-content.ts';
import {resolveStoreConfig} from '../src/store-config.ts';
import {designThemes} from '../src/store-themes.ts';
import {demoPages,themeDemoUrl} from '../src/theme-demo-content.ts';
const {url:storeUrl} = resolveStoreConfig(loadEnv('production', process.cwd(), 'VITE_STORE_'));
const pages={account:['Your account | Tech & Guard','Protected customer account and order requests.'],services:['Website Design, Online Stores and Custom Apps | Tech & Guard','Business websites, independent online stores, custom applications and technology support.'],projects:['Projects | Tech & Guard','Explore SmartBridge FET and the independent Tech & Guard store.'],about:['About | Tech & Guard','Learn about TECH AND GUARD (Pty) Ltd, a South African technology company.'],store:['Store | Tech & Guard','Browse the published Tech & Guard product catalogue.'],'design-themes':['Design themes | Tech & Guard','Explore design directions for business websites, independent online stores and custom web applications.'],'store-themes':['Build an online store | Tech & Guard','Compare store design options and request a quote for your online store.'],contact:['Contact | Tech & Guard','Discuss your next website, store or digital project with Tech & Guard.'],terms:['Store terms | Tech & Guard','Read the Tech & GUARD store terms and current online checkout status.'],returns:['Returns and refunds | Tech & Guard','Read return, cancellation and refund information for Tech & GUARD store purchases.'],delivery:['Delivery and collection | Tech & Guard','Check current Tech & GUARD delivery and collection information.'],privacy:['Privacy notice | Tech & Guard','Learn how TECH AND GUARD (Pty) Ltd handles enquiry and store information.'],admin:['Store administration | Tech & Guard','Protected store administrator sign-in.']};
// Give crawlers and social previews the same editorial content as the interactive site.
const blogMarkup = new Map();
let brief;
const company = {
 '@context':'https://schema.org', '@type':'Organization',
 '@id':'https://www.techandguard.co.za/#organization',
 name:'Tech & Guard', legalName:'Tech and Guard (Pty) Ltd',
 url:'https://www.techandguard.co.za/', areaServed:'South Africa'
};
const schema = data => '<script type="application/ld+json">'+JSON.stringify(data).replaceAll('<','\\u003c')+'</script>';
const renderer = await createServer({
 appType: 'custom',
 server: {middlewareMode: true, hmr: false, watch: null},
 optimizeDeps: {noDiscovery: true, include: []},
});
try {
 const {ServiceBrief} = await renderer.ssrLoadModule('/src/ServiceBrief.tsx');
 brief = renderToString(createElement(ServiceBrief));
 const {Blog} = await renderer.ssrLoadModule('/src/Blog.tsx');
 for (const post of blogPages) {
  const key = post.path.slice(1);
  pages[key] = [post.title + ' | Tech & Guard', post.description];
  blogMarkup.set(key, renderToString(createElement(Blog, {path: post.path})));
 }
} finally {
 await renderer.close();
}
const demoRoutes = new Set();
for (const theme of designThemes) {
 for (const page of demoPages[theme.id]) {
  const route = themeDemoUrl(theme.id,page.id).slice(1,-1);
  demoRoutes.add(route);
  pages[route] = [page.label+' · '+theme.name+' | Tech & Guard','Explore the '+page.label.toLowerCase()+' page in the '+theme.name+' interactive demo.'];
 }
}
const policy=`default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' https://images.unsplash.com ${storeUrl}/storage/v1/object/public/corporate-product-images/; connect-src 'self' ${storeUrl}; object-src 'none'; base-uri 'none'; form-action 'self'; upgrade-insecure-requests`;
const revision = process.env.AWS_COMMIT_ID ?? '';
const releaseMeta = /^[0-9a-f]{40}$/.test(revision) ? `<meta name="release-revision" content="${revision}"/>` : '';
const html=fs.readFileSync('dist/index.html','utf8').replace('</head>',`<meta http-equiv="Content-Security-Policy" content="${policy}"/><meta name="referrer" content="no-referrer"/>${releaseMeta}</head>`);
fs.writeFileSync('dist/index.html',html.replace('</head>',schema(company)+'<meta property="og:url" content="https://www.techandguard.co.za/"/><link rel="canonical" href="https://www.techandguard.co.za/"/></head>'));
for (const [page, [title, description]] of Object.entries(pages)) {
 const url = `https://www.techandguard.co.za/${page}/`;
 const blogPage = blogPages.find(post => post.path === '/' + page);
 const image = blogPage ? 'https://www.techandguard.co.za' + blogPage.image : page === 'store' ? 'https://www.techandguard.co.za/images/store-editorial.webp' : null;
 fs.mkdirSync('dist/' + page, {recursive:true});
 let content = html.replace(/<title>.*?<\/title>/, `<title>${title}</title>`)
  .replace(/(<meta name="description" content=")[^"]*/, `$1${description}`)
  .replace(/(<meta property="og:title" content=")[^"]*/, `$1${title}`)
  .replace(/(<meta property="og:description" content=")[^"]*/, `$1${description}`);
 if (page === 'services') {
  content = content.replace('<div id="root"></div>', () => '<div id="root"><main><h1>Website design, online stores and custom applications</h1>'+brief+'</main></div>');
  content = content.replace('</head>',schema({'@context':'https://schema.org','@type':'ItemList',url,
   itemListElement:['Business website design','Independent online stores','Custom applications'].map((name,i)=>({
    '@type':'ListItem',position:i+1,item:{'@type':'Service',name,provider:company,areaServed:'South Africa'}
   }))})+'</head>');
 }
 if (blogPage) {
  content = content.replace('<div id="root"></div>', () => '<div id="root"><main id="main">' + blogMarkup.get(page) + '</main></div>');
  if (blogPage !== blogHome) content = content.replace('property="og:type" content="website"', 'property="og:type" content="article"');
 }
 if (image) content = content.replace(/(<meta property="og:image" content=")[^"]*/, `$1${image}`);
 const robots = page === 'admin' || page === 'account' || demoRoutes.has(page) ? '<meta name="robots" content="noindex,nofollow"/>' : '';
 content = content.replace('</head>', `<link rel="canonical" href="${url}"/><meta property="og:url" content="${url}"/>${robots}</head>`);
 fs.writeFileSync('dist/' + page + '/index.html', content);
}
console.log('Built public pages and private account/admin entry routes.');

fs.writeFileSync('dist/robots.txt','User-agent: *\nAllow: /\nDisallow: /admin/\nDisallow: /account/\nSitemap: https://www.techandguard.co.za/sitemap.xml\n');
fs.writeFileSync('dist/sitemap.xml','<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+['',...Object.keys(pages).filter(p=>p!=='admin'&&p!=='account'&&!demoRoutes.has(p))].map(p=>`<url><loc>https://www.techandguard.co.za/${p?p+'/':''}</loc></url>`).join('')+'</urlset>');
