/* Offline regressions against the actual browser planner functions. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8');
const excerpt = source.slice(source.indexOf('  function rideInterval('), source.indexOf('  function renderInstant('));
const context = vm.createContext({ALL_STALE:false, bj:d=>d,ymd:d=>d.toISOString().slice(0,10),
  Date: class extends Date{constructor(...args){super(...(args.length?args:['2026-12-26T15:00:00Z']))}}});
vm.runInContext(excerpt,context);
const date='2026-12-26', solar={rise:420,set:18*60+15}, wet={precipitation:2,precipitation_probability:85,weather_code:61};
const rows=()=>Array.from({length:24},(_,hour)=>({hour,temperature_2m:18,apparent_temperature:18,wind_speed_10m:2,wind_gusts_10m:3,precipitation:0,precipitation_probability:0,weather_code:0}));
const ride=(rs,minute=930,duration=30)=>context.instantPlan(rs,date,solar,new Date(Date.UTC(2026,11,26,Math.floor(minute/60),minute%60)),duration,18,70);
const test=(label,fn)=>{fn();console.log('PASS',label);};
test('15:30–16:00 rain at 16:00 blocks',()=>{let r=rows();Object.assign(r[16],wet);assert.equal(ride(r).level,'stop');});
test('15:00–16:00 same interval blocked',()=>{let r=rows();Object.assign(r[16],wet);assert.equal(ride(r,900,60).level,'stop');});
test('precipitation at 15:00 is preceding-only, cautions not blocks',()=>{let r=rows();Object.assign(r[15],wet);let p=ride(r);assert.equal(p.level,'caution');assert.equal(p.available,30);assert.ok(p.risk.some(x=>x.includes('上一小时')));});
test('17:00 precipitation excluded when finishing 16:00, included when riding past',()=>{let r=rows();Object.assign(r[17],wet);assert.equal(ride(r).level,'ok');let p=ride(r,930,60);assert.equal(p.level,'caution');assert.equal(p.available,30);});
test('end-row gust blocks, missing end row yields unknown',()=>{let r=rows();r[16].wind_gusts_10m=12;assert.equal(ride(r).level,'stop');r.splice(16,1);assert.equal(ride(r).level,'unknown');});
test('start or end fog blocks, preceding rain code is not fog',()=>{for(const h of [15,16]){let r=rows();r[h].weather_code=45;assert.equal(ride(r).level,'stop');}let r=rows();r[15].weather_code=61;assert.equal(ride(r).level,'caution');});
test('instantaneous sustained wind and heat at either endpoint block',()=>{for(const h of [15,16]){let r=rows();r[h].wind_speed_10m=8;assert.equal(ride(r).level,'stop');r=rows();r[h].apparent_temperature=38;assert.equal(ride(r).level,'stop');}});
test('cold short ride remains caution, daylight buffer preserved',()=>{let r=rows();r.forEach(h=>{h.apparent_temperature=2;h.temperature_2m=5;});let p=context.instantPlan(r,date,{rise:420,set:1024},new Date('2026-12-26T15:30Z'),90,18,70);assert.equal(p.level,'caution');assert.equal(p.available,79);assert.equal(p.km,21);});
test('best 2h window uses end row of final hour',()=>{let r=rows();Object.assign(r[17],wet);assert.equal(context.bestWindow(r,date,70,{rise:420,set:1035}),null);r[17]=rows()[17];let p=context.bestWindow(r,date,70,{rise:420,set:1035});assert.equal(p.seg[0].hour,15);assert.equal(p.seg.at(-1).hour,16);});
test('best window cannot span missing ending row',()=>{let r=rows().filter(h=>h.hour!==17);assert.equal(context.bestWindow(r,date,70,{rise:420,set:1035}),null);});
