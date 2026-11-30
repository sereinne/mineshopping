const fs = require('node:fs');
const path = require('node:path');
const { preserveDescriptions } = require('./catalog-descriptions.cjs');

const lizOrigin = 'https://www.tokyokawaiilife.jp';
const mineOrigin = 'https://www.lafary.shop';
const lilimOrigin = 'https://lilimpark.jp';
const lilimBrands = ['MA*RS', 'Princess Melody', 'LiLimPark'];
const brands = new Set(['LIZ LISA', 'mine by LAFARY', ...lilimBrands]);

async function download(url) {
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(30000) });
  if (!response.ok) throw Error('Store returned HTTP ' + response.status + ' for ' + url);
  return response;
}

function unescapeHtml(value) {
  const named = { amp: '&', quot: '"', apos: "'", lt: '<', gt: '>', nbsp: ' ' };
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (entity, key) => {
    if (!key.startsWith('#')) return named[key.toLowerCase()] ?? entity;
    const code = key[1].toLowerCase() === 'x' ? parseInt(key.slice(2), 16) : Number(key.slice(1));
    return code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  }).replace(/<[^>]*>/g, '').trim();
}

async function lizLisa() {
  const response = await download(lizOrigin + '/fs/lizlisaadmin/c/new');
  const html = new TextDecoder('shift_jis').decode(await response.arrayBuffer());
  return html.split(/<div class="gl_Item"/).slice(1).flatMap(card => {
    const heading = card.match(/<h2 class="itemGroup"><a href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/);
    const price = card.match(/<span class="itemPrice">\s*([\d,]+)/);
    const images = [...new Set([...card.matchAll(/<img src="(https:\/\/lizlisaadmin\.fs-storage\.jp\/fs2cabinet\/[^"]+)"/g)]
      .map(([,url]) => url.replace(/-ls\.jpg$/i, '-ll.jpg')))];
    if (!heading || !price || !images.length) return [];
    const url = new URL(heading[1], lizOrigin);
    const code = url.pathname.split('/').at(-1);
    if (url.origin !== lizOrigin || !/^[\w-]+$/.test(code)) return [];
    const name = unescapeHtml(heading[2]);
    const type = name.match(/セットアップ|ワンピース|ブラウス|スカート|カーディガン|バッグ|パンプス|コート|ジャケット|ソックス|ニット/)?.[0] ?? '新着';
    return [{ id: 'liz-' + code, name, brand: 'LIZ LISA', type, price: Number(price[1].replaceAll(',', '')), url: url.href, photo: images[0], images }];
  });
}

async function lafary() {
  const rows = [];
  for (let page = 1; ; page++) {
    const response = await download(mineOrigin + '/collections/mine/products.json?limit=250&page=' + page);
    const { products } = await response.json();
    for (const product of products) {
      const images = [...new Set(product.images.map(image => image.src).filter(url => /^https:\/\//.test(url)))];
      const prices = product.variants.map(variant => Number(variant.price)).filter(price => Number.isFinite(price) && price > 0);
      if (!images.length || !prices.length || !/^[\p{L}\p{N}-]+$/u.test(product.handle)) continue;
      rows.push({
        id: 'mine-' + product.id,
        name: product.title,
        brand: 'mine by LAFARY',
        type: product.product_type.replace(/^MN\s*/i, '') || 'コレクション',
        price: Math.min(...prices),
        url: mineOrigin + '/products/' + encodeURIComponent(product.handle),
        photo: images[0],
        images,
      });
    }
    if (products.length < 250) return rows;
  }
}

function lilimType(name) {
  const title = name.replace(/【[^】]*】/g, '');
  if (/セットアップ/.test(title)) return 'セットアップ';
  if (/ワンピース|ジャンスカ/.test(title)) return 'ワンピース';
  if (/コート/.test(title)) return 'コート';
  if (/ブラウス/.test(title)) return 'ブラウス';
  if (/ジャケット/.test(title)) return 'Jacket';
  if (/スカート|スカパン|パンツ/.test(title)) return 'ボトムス';
  if (/ニット|カーディガン/.test(title)) return 'ニット';
  if (/トップス|パーカー|シャツ/.test(title)) return 'トップス';
  if (/ソックス|ニーハイ|タイツ/.test(title)) return 'ソックス';
  if (/バッグ|ポーチ/.test(title)) return 'バッグ・ポーチ';
  if (/ヘアピン|ヘアクリップ|バレッタ/.test(title)) return 'ヘアアクセサリー';
  if (/靴|ブーツ|パンプス|スニーカー|ローファー/.test(title)) return 'ファッション小物';
  return '新着';
}

async function loadLilimpark() {
  const listing = lilimOrigin + '/shopbrand/ct120/';
  const decoder = new TextDecoder('euc-jp');
  const rows = [];
  let total = 0;
  let pages = 1;
  for (let page = 1; page <= pages; page++) {
    const response = await download(page === 1 ? listing : listing + 'page' + page + '/order/');
    const html = decoder.decode(await response.arrayBuffer());
    const cards = [...html.matchAll(/<div class="category-list-inner">([\s\S]*?)<\/li>/g)];
    if (!cards.length) throw Error('LiLimPark returned no product cards on page ' + page);
    if (page === 1) {
      const count = html.match(/class="list-total">\s*全\s*([\d,]+)\s*件/);
      total = Number(count?.[1].replaceAll(',', ''));
      if (!Number.isSafeInteger(total) || total < cards.length) throw Error('Invalid LiLimPark product count');
      pages = Math.ceil(total / cards.length);
    }

    for (const [, card] of cards) {
      const heading = card.match(/<p class="name">\s*<a href="\/shopdetail\/(\d+)(?:\/[^"]*)?">([\s\S]*?)<\/a>/);
      const priceText = card.match(/<em class="price">([\s\S]*?)<\/em>/)?.[1] ?? '';
      const price = Number(priceText.match(/税込\s*([\d,]+)\s*円/)?.[1].replaceAll(',', ''));
      const photo = card.match(/<img\b[^>]*\bsrc="(https:\/\/[^"]+\/lilimpark\/itemimages\/[^"]+)"/)?.[1];
      if (!heading || !photo || !Number.isSafeInteger(price) || price <= 0) {
        throw Error('Could not read a LiLimPark product on page ' + page);
      }
      const [, code, title] = heading;
      const name = unescapeHtml(title);
      const brandTag = name.normalize('NFKC').match(/(?:^|【)(MA\*RS|Princess Melody)】/);
      const brand = brandTag?.[1] ?? 'LiLimPark';
      rows.push({
        id: 'lilim-' + code, name, brand, type: lilimType(name), price,
        url: lilimOrigin + '/shopdetail/' + code + '/',
        photo, images: [photo],
      });
    }
  }
  if (new Set(rows.map(product => product.id)).size !== total || rows.length !== total) {
    throw Error('Incomplete LiLimPark catalog');
  }
  return rows;
}

async function loadNewStores() {
  const groups = await Promise.all([lizLisa(), lafary(), loadLilimpark()]);
  if (groups.some(group => !group.length)) throw Error('A new storefront returned no products');
  return [...new Map(groups.flat().map(product => [product.id, product])).values()];
}

module.exports = { loadNewStores, loadLilimpark };

if (require.main === module) {
  (async () => {
    const file = path.join(__dirname, '../preview/catalog.json');
    const additions = await loadNewStores();
    const catalog = JSON.parse(fs.readFileSync(file, 'utf8'));
    catalog.items = [
      ...catalog.items.filter(product => !brands.has(product.brand)),
      ...preserveDescriptions(additions, catalog.items),
    ];
    fs.writeFileSync(file + '.tmp', JSON.stringify(catalog));
    fs.renameSync(file + '.tmp', file);
    for (const brand of brands) console.log(brand, additions.filter(product => product.brand === brand).length);
  })().catch(error => { console.error(error); process.exitCode = 1; });
}

