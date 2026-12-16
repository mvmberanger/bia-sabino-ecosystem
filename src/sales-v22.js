'use strict';
const fs = require('node:fs');
const path = require('node:path');

const checkouts = [
  'https://pay.cakto.com.br/mmojb8o_1401039',
  'https://pay.cakto.com.br/i86p27r_1432222'
];
const tracking = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content',
  'utm_term', 'utm_id', 'src', 'sck', 'fbclid'];
const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.webp': 'image/webp'
};

function activate(template, query) {
  const urls = checkouts.map(base => {
    const url = new URL(base);
    for (const name of tracking) {
      const value = query.get(name);
      if (value && value.length <= 500) url.searchParams.set(name, value);
    }
    return url.href.replaceAll('&', '&amp;');
  });
  const button = '<button class="btn disabled" disabled="">Checkout pendente de validação</button>';
  const sections = template.split(button);
  if (sections.length !== 3) throw Error('Incomplete sales template');
  return sections.map((part, i) => i === 0 ? part :
    '<a class="btn" href="' + urls[i-1] + '">Quero este plano →</a>' + part)
    .join('').replace(/<div class="preview">[^<]*<\/div>/, '')
    .replace('Especial de Natal · Prévia da página V2.2', 'Especial de Natal');
}

function createSalesV22(root) {
  return (req, res, pathname, enabled = false) => {
    const page = pathname === '/v22' || pathname === '/v22/';
    const asset = /^\/sales-v22\/(photo-(?:0[1-9]|1[0-4])\.webp|compare\.webp|demo\.(?:css|js))$/.exec(pathname);
    if (!page && !asset) return false;
    if (!['HEAD', 'GET'].includes(req.method)) {
      res.writeHead(405, {Allow: 'GET, HEAD'});
      res.end();
      return true;
    }
    const file = page ? 'index.html' : asset[1];
    const headers = {
      'Content-Type': types[path.extname(file)],
      'Cache-Control': page ? 'no-store' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex, nofollow',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"
    };
    try {
      let body = fs.readFileSync(path.join(root, file));
      if (page && enabled === true) {
        body = Buffer.from(activate(body.toString(), new URL(req.url, 'http://localhost').searchParams));
      }
      res.writeHead(200, {...headers, 'Content-Length': body.length});
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(page ? 503 : 404, {'Cache-Control': 'no-store'});
      res.end();
    }
    return true;
  };
}
module.exports = {createSalesV22};
