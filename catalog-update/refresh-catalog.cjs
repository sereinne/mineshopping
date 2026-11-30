const fs=require('node:fs'), path=require('node:path');
const root=path.join(__dirname,'../preview');
const {loadNewStores}=require('./refresh-new-stores.cjs');
const {preserveDescriptions}=require('./catalog-descriptions.cjs');
async function html(url){for(let n=0;n<3;n++)try{if(!['search.rakuten.co.jp','shop.gekirock.com','api.frankfurter.dev'].includes(new URL(url).hostname))throw Error('Unexpected source');const r=await fetch(url,{method:'GET',redirect:'error',signal:AbortSignal.timeout(45000)});if(!r.ok)throw Error(r.status);return await r.text()}catch(e){if(n===2)throw e}}
function searchData(page){
 const marker='"ichibaSearch":{"pagination"';const at=page.indexOf(marker);if(at<0)throw Error('Catalog data missing');
 const start=page.indexOf('{',at);let quote=false,depth=0;
 for(let i=start;i<page.length;i++){const c=page[i];if(quote){if(c==='\\')i++;else if(c==='"')quote=false;}else if(c==='"')quote=true;else if(c==='{')depth++;else if(c==='}'&&!--depth)return JSON.parse(page.slice(start,i+1));}
 throw Error('Incomplete catalog');
}
async function honey(){const base='https://search.rakuten.co.jp/search/mall/?sid=299320';const data=searchData(await html(base));let items=data.items;
 for(let p=2;p<=Math.ceil(data.pagination.numFound/data.pagination.pageSize);p++){const next=searchData(await html(base+'&p='+p));items=items.concat(next.items);}
 return items.filter(p=>p.shop.id===299320 && p.images.length).map(p=>({id:'sh-'+p.code,brand:'Secret Honey',name:p.name.split(/(?:\d{1,2}\/\d{1,2}|secrethoney|シークレットハニー)/i)[0].trim()||p.name.slice(0,32),price:p.price,url:p.originalItemUrl,photo:p.images[0].url,type:p.genres?.at(-2)?.name||'ウェア'}));}
async function galfy(){const base='https://shop.gekirock.com/brand/galfy/';const first=await html(base);const count=Number(first.match(/(\d+)ページ中/)?.[1]||1);let rows=[];
 for(let p=1;p<=count;p++){const page=p===1?first:await html(base+'?page='+p);
 for(const m of page.matchAll(/href="(\/products\/detail\.php\?product_id=(\d+))" title="([^"]*)"><img src="([^"]+)" class="item-img"[^>]*><\/a>\s*<h5>[^<]*<\/h5>\s*<h6>([^<]*)<\/h6>\s*<h4>[\s\S]*?<\/span>([\d,]+)/g))rows.push({id:'gf-'+m[2],brand:'GALFY',name:m[3],type:m[5],url:new URL(m[1],base).href,photo:new URL(m[4],base).href,price:Number(m[6].replaceAll(',',''))});}
 return rows;}
(async () => {
 const [a, b, extra] = await Promise.all([honey(), galfy(), loadNewStores()]);
 if (!a.length || !b.length) throw Error('Incomplete source');
 const refreshed = [...new Map([...a, ...b, ...extra].map(p => [p.id, p])).values()];
 const rate = JSON.parse(await html('https://api.frankfurter.dev/v1/latest?base=JPY&symbols=CNY'));
 const file = path.join(root, 'catalog.json');
 const previous = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')).items : [];
 const items = preserveDescriptions(refreshed, previous);
 fs.writeFileSync(file + '.tmp', JSON.stringify({rate:rate.rates.CNY, date:rate.date, items}));
 fs.renameSync(file + '.tmp', file);
 console.log(a.length, b.length, items.length, rate.date);
})().catch(error => { console.error(error); process.exitCode = 1; });

