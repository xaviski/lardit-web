/** Build accessible, responsive figures from checked teacher-salary snapshots. No network. */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = async name => JSON.parse(await readFile(path.join(root, 'assets/data/professorat', name), 'utf8'));
const sweden = await read('salaris-suecia.json');
const publicPay = await read('salaris-publics.json');
const historicalComplements = await read('complements-publics.json');
const composition = await read('components-sou-2026.json');
const teacherMarket = await read('mercat-docent.json');
const publicRows = publicPay.rows.map(r => ({ year: r.year, value: r.ordinary_monthly_base_eur }));
const cpi = await read('ipc-catalunya.json');
if (cpi.rows.length !== publicRows.length || cpi.rows[0].month !== cpi.constant_price_month ||
    cpi.rows.some(({month, index}, i) => !month.startsWith(`${publicRows[i].year}-`) || !Number.isFinite(index) || index <= 0)) {
  throw new Error('Incomplete or invalid CPI series');
}
const deflateRows = rows => rows.map(({year, value}, i) => ({
  year,
  value: value * cpi.rows[0].index / cpi.rows[i].index,
}));
const swedenRows = sweden.rows.map(r => ({ year: r.year, value: r.monthly_sek }));
for (const [rows, first, last] of [[publicRows, 2005, 2026], [swedenRows, 2014, 2025]]) {
  if (rows.length !== last - first + 1 || rows.some((r, i) => r.year !== first + i || !Number.isFinite(r.value) || r.value <= 0)) throw new Error('Incomplete or invalid salary series');
}
const esc = s => String(s).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const fmt = (n, decimals = 0) => n.toLocaleString('ca-ES', {minimumFractionDigits: decimals, maximumFractionDigits: decimals});
const text = (x, y, s, size = 14, anchor = 'start', colour = '#132a38', weight = 400) => `<text x="${x}" y="${y}" font-family="Arial,sans-serif" font-size="${size}" text-anchor="${anchor}" fill="${colour}" font-weight="${weight}">${esc(s)}</text>`;
function sectorCharts(mobile) {
  const width = mobile ? 360 : 760;
  const height = mobile ? 588 : 355;
  const radius = mobile ? 88 : 102;
  const sectors = [
    { key: 'public', label: 'Centres públics', colour: '#1c6579' },
    { key: 'private', label: 'Centres privats', colour: '#ae372f' },
  ];
  const percent = (value, total) => `${fmt(100 * value / total, 1)}%`;
  const title = 'Professorat segons la titularitat del centre';
  const desc = teacherMarket.rows.map(row => {
    const shares = sectors.map(({ key, label }) => `${label}: ${fmt(row[key])} (${percent(row[key], row.total)})`);
    return `${row.stage}: ${fmt(row.total)} docents. ${shares.join('; ')}.`;
  }).join(' ');
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc"><title id="title">${title}</title><desc id="desc">Catalunya, curs ${esc(teacherMarket.school_year)}. ${esc(desc)}</desc><rect width="${width}" height="${height}" fill="#f4efe5"/>`;
  if (!mobile) svg += '<line x1="380" y1="16" x2="380" y2="302" stroke="#d4cfc5"/>';
  teacherMarket.rows.forEach((row, index) => {
    const x = mobile ? width / 2 : width * (2 * index + 1) / 4;
    const top = mobile ? 267 * index : 0;
    const y = top + (mobile ? 147 : 163);
    const [stage, detail] = row.stage.split(' (');
    svg += text(x, top + 27, stage, mobile ? 19 : 23, 'middle', '#132a38', 700);
    if (detail) svg += text(x, top + 47, `(${detail}`, mobile ? 12 : 14, 'middle', '#52636d');

    const point = (angle, distance) => [
      (x + distance * Math.cos(angle)).toFixed(2),
      (y + distance * Math.sin(angle)).toFixed(2),
    ];
    let start = -Math.PI / 2;
    for (const { key, label, colour } of sectors) {
      const share = row[key] / row.total;
      const end = start + share * 2 * Math.PI;
      const large = share > 0.5 ? 1 : 0;
      svg += `<path d="M${x},${y} L${point(start, radius)} A${radius},${radius} 0 ${large},1 ${point(end, radius)} Z" fill="${colour}" stroke="#f4efe5" stroke-width="2"><title>${label}: ${fmt(row[key])} (${percent(row[key], row.total)})</title></path>`;
      const [labelX, labelY] = point((start + end) / 2, radius * 0.58);
      svg += text(labelX, Number(labelY) + 6, percent(row[key], row.total), mobile ? 19 : 22, 'middle', '#fff', 700);
      start = end;
    }
    svg += text(x, y + radius + 24, `${fmt(row.total)} docents`, mobile ? 14 : 16, 'middle', '#52636d');
  });
  const legendY = height - 19;
  sectors.forEach(({ label, colour }, index) => {
    const legendX = width / 2 - 126 + index * 138;
    svg += `<rect x="${legendX}" y="${legendY - 10}" width="11" height="11" fill="${colour}"/>`;
    svg += text(legendX + 18, legendY, label, 14);
  });
  return svg + '</svg>\n';
}
function chart(rows, mobile, title, subtitle, unit, max, tick, footnote, decimals, real) {
  const realRows = real?.rows;
  const width = mobile ? 360 : 760, height = mobile ? 370 : 420;
  const left = mobile ? 47 : 64, right = width - 24, top = 105, bottom = height - 65;
  const x = year => left + (year - rows[0].year) / (rows.at(-1).year - rows[0].year) * (right-left);
  const y = value => bottom - value / max * (bottom-top);
  const blue = '#1c6579', red = '#ae372f';
  const nominalLast = fmt(rows.at(-1).value, decimals);
  const nominalDesc = `${subtitle}. ${rows[0].year}: ${fmt(rows[0].value, decimals)} ${unit}; ${rows.at(-1).year}: ${nominalLast} ${unit}.`;
  const desc = realRows
    ? `${nominalDesc} La línia vermella discontínua descompta l’IPC català. ${real.label} del 2026 equival a ${fmt(realRows.at(-1).value, decimals)} euros del desembre del 2005, amb l’IPC fins a l’octubre del 2026.`
    : `${nominalDesc} Imports nominals, sense descomptar la inflació.`;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc"><title id="title">${esc(title)}</title><desc id="desc">${esc(desc)}</desc><rect width="${width}" height="${height}" fill="#f4efe5"/>`;
  svg += text(12, 25, title, mobile ? 15 : 18, 'start', '#132a38', 700);
  svg += text(12, 48, subtitle, mobile ? 12 : 15, 'start', '#52636d');
  if (realRows) {
    const legendSize = mobile ? 13 : 16;
    svg += text(12,75,'2026',legendSize,'start','#132a38',700);
    svg += text(mobile ? 56 : 68,75,`Nominal · ${nominalLast} €`,legendSize,'start',blue,700);
    svg += text(mobile ? 202 : 275,75,`Real · ${fmt(realRows.at(-1).value, decimals)} €`,legendSize,'start',red,700);
  } else {
    svg += text(12,75,`${rows.at(-1).year}: ${nominalLast} ${unit}`,mobile ? 15 : 17,'start',blue,700);
  }
  for (let value=0; value<=max; value+=tick) {
    svg += `<line x1="${left}" y1="${y(value)}" x2="${right}" y2="${y(value)}" stroke="#d4cfc5"/>`;
    svg += text(left-7,y(value)+4,fmt(value),mobile ? 10 : 13,'end','#52636d');
  }
  const first = rows[0].year, last = rows.at(-1).year;
  const middleYears = rows.length > 16
    ? rows.filter(r => r.year % 5 === 0 && r.year >= first+3 && r.year <= last-3).map(r=>r.year)
    : [first+4, first+8].filter(year => year <= last-3);
  const years = mobile ? [first, rows[Math.floor(rows.length/2)].year, last] : [first,...middleYears,last];
  for (const year of years) svg += text(x(year), bottom+24, year, mobile ? 11 : 13,'middle','#52636d');
  const series = [{rows, colour: blue, dash: '', unit}];
  if (realRows) series.push({rows: realRows, colour: red, dash: ' stroke-dasharray="6 4"', unit: '€ del desembre del 2005'});
  for (const line of series) {
    svg += `<path d="M${line.rows.map(r=>`${x(r.year).toFixed(2)},${y(r.value).toFixed(2)}`).join(' L')}" fill="none" stroke="${line.colour}" stroke-width="2.5" stroke-linejoin="round"${line.dash}/>`;
    for (const r of line.rows) svg += `<circle data-year="${r.year}" data-value="${r.value}" cx="${x(r.year).toFixed(2)}" cy="${y(r.value).toFixed(2)}" r="2.6" fill="${line.colour}"><title>${r.year}: ${fmt(r.value,decimals)} ${line.unit}</title></circle>`;
  }
  svg += text(12,height-(realRows ? 23 : 17),footnote,mobile ? 11 : 13,'start','#52636d');
  if (realRows) svg += text(12,height-7,'Real en euros del desembre del 2005 · 2026 provisional',mobile ? 11 : 13,'start','#52636d');
  return svg + '</svg>\n';
}
const cents = value => Math.round(value * 100);
if (composition.components.reduce((sum, row) => sum + cents(row.annual_eur), 0) !== cents(composition.annual_total_eur)) throw new Error('Annual pay components do not add up');
if (composition.components.reduce((sum, row) => sum + cents(row.ordinary_monthly_eur), 0) !== cents(composition.ordinary_monthly_total_eur)) throw new Error('Ordinary monthly pay components do not add up');
for (const row of composition.components) {
  const expected = row.id === 'base'
    ? cents(row.ordinary_monthly_eur) * row.ordinary_payments + cents(row.extra_component_eur) * row.extra_payments
    : row.single_payment_eur !== undefined ? cents(row.single_payment_eur) : cents(row.ordinary_monthly_eur) * row.payments;
  if (cents(row.annual_eur) !== expected) throw new Error(`Invalid annual calculation: ${row.id}`);
}
if (historicalComplements.rows.length !== publicRows.length - 1 ||
    historicalComplements.rows.some(({year, destination_eur, specific_eur}, i) =>
      year !== publicRows[i].year || ![destination_eur, specific_eur].every(value => Number.isFinite(value) && value > 0)) ||
    composition.year !== publicRows.at(-1).year) {
  throw new Error('Incomplete or invalid public complements series');
}
const complementRows = historicalComplements.rows.map(({year, destination_eur, specific_eur}) => ({
  year,
  value: (cents(destination_eur) + cents(specific_eur)) / 100,
}));
const currentComplementCents = composition.components
  .filter(row => row.id !== 'base')
  .reduce((sum, row) => sum + cents(row.ordinary_monthly_eur), 0);
complementRows.push({year: composition.year, value: currentComplementCents / 100});
const totalRows = publicRows.map(({year, value}, i) => ({
  year,
  value: (cents(value) + cents(complementRows[i].value)) / 100,
}));
if (cents(totalRows.at(-1).value) !== cents(composition.ordinary_monthly_total_eur)) {
  throw new Error('Public salary history does not match the latest composition');
}
const realPublicPay = {rows: deflateRows(publicRows), label: 'El sou base'};
const realComplements = {rows: deflateRows(complementRows), label: 'El total dels complements'};
const realTotalPay = {rows: deflateRows(totalRows), label: 'El sou brut'};
function compositionChart(mobile) {
  const width = mobile ? 360 : 760, height = mobile ? 710 : 620;
  const colours = {state:'#1c6579',generalitat:'#ae372f'};
  const componentColours = {base:colours.state,destination:'#7b253a',specific_general:'#ba4b35',service_improvement:'#b17b16',specific_single_payment:'#be6c7d'};
  const total = composition.annual_total_eur;
  const desc = composition.components.map(row => `${row.label}: ${fmt(row.annual_eur,2)} euros anuals. ${row.authority_label}. ${row.calculation_label}.`).join(' ') + ` Total: ${fmt(total,2)} euros bruts anuals; mes ordinari: ${fmt(composition.ordinary_monthly_total_eur,2)} euros. Sense antiguitat ni complements singulars. Blau: Estat; quatre tons càlids: Generalitat. Cada tram té el mateix color que la fila del seu component, en el mateix ordre. Els colors indiquen qui fixa els imports, no qui els paga.`;
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-labelledby="title desc"><title id="title">Components del sou brut d’un mestre públic a Catalunya · 2026</title><desc id="desc">${esc(desc)}</desc><rect width="${width}" height="${height}" fill="#f4efe5"/>`;
  svg += text(12,26,'Qui fixa cada part del sou?',mobile ? 19 : 24,'start','#132a38',700);
  svg += text(12,50,'Mestre públic · Catalunya · Jornada completa · 2026',mobile ? 12 : 15,'start','#52636d');
  svg += text(12,89,`${fmt(total,2)} € bruts/any`,mobile ? 26 : 30,'start','#132a38',700);
  svg += text(12,115,`Mes ordinari: ${fmt(composition.ordinary_monthly_total_eur,2)} €`,mobile ? 14 : 16,'start','#52636d');
  const legend = [[12,148,'state','Estat'],[150,148,'generalitat','Generalitat']];
  for (const [x,y,key,label] of legend) {
    const swatches = composition.components.filter(row => row.authority===key);
    swatches.forEach((row,index) => {
      svg += `<rect x="${x+index*11}" y="${y-10}" width="10" height="12" fill="${componentColours[row.id]}"/>`;
    });
    svg += text(x+swatches.length*11+8,y,label,mobile ? 13 : 14);
  }
  const barY = mobile ? 198 : 178, barWidth = width-24;
  let running = 0;
  for (const row of composition.components) {
    const w = row.annual_eur/total*barWidth;
    svg += `<rect data-component="${row.id}" data-annual="${row.annual_eur}" data-authority="${row.authority}" x="${(12+running).toFixed(3)}" y="${barY}" width="${w.toFixed(3)}" height="30" fill="${componentColours[row.id]}" stroke="#f4efe5" stroke-width="1.5"><title>${esc(row.label)}: ${fmt(row.annual_eur,2)} € · ${esc(row.authority_label)}</title></rect>`;
    running += w;
  }
  const startY = mobile ? 269 : 247, step = mobile ? 73 : 59;
  composition.components.forEach((row,index) => {
    const y=startY+index*step;
    svg += `<rect x="12" y="${y-10}" width="10" height="10" fill="${componentColours[row.id]}"/>`;
    svg += text(32,y,row.label,mobile ? 13 : 16,'start','#132a38',700);
    svg += text(width-12,y,`${fmt(row.annual_eur,2)} €`,mobile ? 14 : 16,'end','#132a38',700);
    if (row.id==='destination') {
      svg += text(32,y+(mobile ? 23 : 18),'Generalitat · Nivell retributiu del lloc',mobile ? 11.5 : 13,'start',colours.generalitat);
      svg += text(32,y+(mobile ? 40 : 34),`${fmt(row.ordinary_monthly_eur,2)} € per paga · ${row.payments} pagues`,mobile ? 11.5 : 13,'start',colours.generalitat);
    } else {
      const detail = row.id==='base'?'Estat · 12 ordinàries + 2 extres':`Generalitat · ${row.calculation_label}`;
      svg += text(32,y+23,detail,mobile ? 11.5 : 13,'start',colours[row.authority]);
    }
    const lineY = y+(row.id==='destination' ? (mobile ? 55 : 43) : 39);
    svg += `<line x1="12" y1="${lineY}" x2="${width-12}" y2="${lineY}" stroke="#d4cfc5"/>`;
  });
  const footY = mobile ? 645 : 569;
  svg += text(12,footY,'Sense antiguitat, estadis ni complements singulars.',mobile ? 11.5 : 13,'start','#52636d');
  svg += text(12,footY+20,'Complements autonòmics dins del marc estatal.',mobile ? 11.5 : 13,'start','#52636d');
  svg += text(12,footY+40,'Els colors no indiquen l’origen del finançament.',mobile ? 11.5 : 13,'start','#52636d');
  return svg+'</svg>\n';
}
const dir = path.join(root,'assets/charts/professorat');
await mkdir(dir,{recursive:true});
for (const mobile of [false,true]) {
  const suffix = mobile ? '-mobile' : '';
  await writeFile(path.join(dir,`sou-base-public${suffix}.svg`),chart(publicRows,mobile,'Sou base dels mestres · Pública','2005–2026 · Brut mensual ordinari','€',1400,200,'Sense complements ni pagues extres',2,realPublicPay));
  await writeFile(path.join(dir,`complements-publics${suffix}.svg`),chart(complementRows,mobile,'Complements fixos dels mestres','2005–2026 · Brut mensual ordinari','€',1600,200,'Destinació, específic general i millora del servei (2026)',2,realComplements));
  await writeFile(path.join(dir,`sou-total-public${suffix}.svg`),chart(totalRows,mobile,'Sou brut dels mestres · Pública','2005–2026 · Brut mensual ordinari','€',3000,500,'Sou base i complements fixos · Sense pagues extres',2,realTotalPay));
  await writeFile(path.join(dir,`sou-suecia${suffix}.svg`),chart(swedenRows,mobile,'Salari docent mitjà · Suècia','2014–2025 · Jornada completa equivalent','SEK',50000,10000,'Primària i secundària obligatòria · Nominal',0));
  await writeFile(path.join(dir,`components-sou${suffix}.svg`),compositionChart(mobile));
  await writeFile(path.join(dir,`titularitat-centres${suffix}.svg`),sectorCharts(mobile));
}
console.log('Creats els gràfics accessibles amb les variants de mòbil; desglossaments mensual i anual validats.');
