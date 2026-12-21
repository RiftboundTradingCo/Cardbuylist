'use strict';
const conditions = { NM:'Near Mint', LP:'Lightly Played', MP:'Moderately Played' };

function offers(rows) {
  return Object.fromEntries(rows.map(({sku,name,image,set_code,card_number,rarity,foil,...row}) => {
    const prices = {}, max = {};
    for (const tab of Object.keys(conditions)) {
      const code = tab.toLowerCase();
      prices[tab] = Number(row['price_'+code] || 0) / 100;
      max[tab] = prices[tab] > 0 ? Number(row['max_'+code] || 0) : 0;
    }
    return [sku,{name,image,set_code,card_number,rarity,foil,prices,max}];
  }));
}

async function reserveOffers(client,order) {
  const lines = [];
  const conflict = () => Object.assign(new Error('Offer changed. Refresh your sell cart and check prices and quantities.'),{offerConflict:true});
  for (const item of order) {
    const sku = String(item?.sku || '').trim();
    const qty = Number(item?.qty);
    const tab = Object.keys(conditions).find(t => item?.condition === t || item?.condition === conditions[t]);
    if (!sku || !tab || !Number.isSafeInteger(qty) || qty < 1) throw conflict();
    const code = tab.toLowerCase();
    // Only the fixed condition keys above can be used as column suffixes.
    const {rows} = await client.query(
      `UPDATE app.selllist SET max_${code}=max_${code}-$2, updated_at=NOW()
       WHERE sku=$1 AND max_${code} >= $2 AND price_${code} > 0
       RETURNING name, price_${code} AS cents`, [sku,qty]);
    const unitPriceCents = Number(rows[0]?.cents);
    const lineTotalCents = unitPriceCents * qty;
    if (!rows.length || !Number.isSafeInteger(lineTotalCents) || unitPriceCents !== Number(item.unitPriceCents)) throw conflict();
    lines.push({sku,name:rows[0].name || sku,qty,condition:conditions[tab],unitPriceCents,lineTotalCents});
  }
  return lines;
}
module.exports = {offers,reserveOffers};
