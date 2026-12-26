(function () {
  'use strict';

  window.addEventListener('error', function (e) {
    var el = document.getElementById('err');
    if (el) { el.style.display = 'block'; el.textContent = 'JS 错误：' + (e.message || e.error); }
  });

  var GEO = window.RIDE_GEO, PROV = window.RIDE_PROV, COUNTRY = window.RIDE_COUNTRY, S = window.RIDE_SCORES;
  var ROUTES = window.RIDE_ROUTES || { byCounty: {}, bonus: {} };
  var RIDE_COUNT = window.RIDE_COUNT || { counts: {}, dates: {}, since: '2026-12-15' };
  function cntOf(id) { return (RIDE_COUNT.counts && RIDE_COUNT.counts[id]) || 0; }
  function ctHtml(id) {
    var n = cntOf(id);
    return '<i class="ct' + (n ? '' : ' zero') + '" title="自 ' + (RIDE_COUNT.since || '2026-12-15') + ' 起拿到 100 分的次数">' + n + '</i>';
  }
  if (!GEO || !S || !S.data || !S.days || !S.days.length) { document.getElementById('boot').textContent = '数据文件没有加载成功'; return; }

  var META = Object.create(null);
  var SOC_ADJ = Object.create(null);
  // 口碑作为路线推荐加成，不再改变天气分。
  (function applySocial() {
    var SOCIAL = window.RIDE_SOCIAL || { byCounty: {} };
    for (var sid in SOCIAL.byCounty) {
      var arr = S.data[sid]; if (!arr) continue;
      var list = SOCIAL.byCounty[sid], sum = 0, n = 0;
      for (var k = 0; k < list.length; k++) {
        if (typeof list[k].score === 'number') { sum += list[k].score; n++; }
      }
      if (!n) continue;
      var adj = Math.round(Math.max(-4, Math.min(4, (sum / n - 55) / 10)));
      if (!adj) continue;
      SOC_ADJ[sid] = adj;

    }
  })();
  // v1.0 数据兼容：分数未封顶时减去路线加成；封顶时从已公布的子项近似重算。
  function weatherScore(r) {
    if (!r || r[0] < 0 || (r[8] === -1 && r.slice(1,8).every(function(v){return v===0;}) && r.slice(9,15).every(function(v){return v===0;}))) return -1;
    if (Number.isFinite(r[16])) return r[16];
    if (r[0] === 0) return 0;
    var bonus = r[15] || 0;
    if (!bonus || r[0] < 100) return Math.max(0,r[0]-bonus);
    var score = .4*r[9]+.25*r[11]+.2*r[10]+.09*r[12]+.06*r[13];
    if (r[9]<32) score*=.42+.58*r[9]/32;
    if (r[11]<45) score*=.45+.55*r[11]/45;
    return Math.max(100-bonus, Math.min(100, Math.round(score)));
  }
  function recommendScore(id,r) {
    var wx=weatherScore(r);
    return wx < 40 ? wx : Math.min(100, Math.max(0,Math.round(wx+(r[15]||0)+(SOC_ADJ[id]||0))));
  }
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"']/g,function(ch){return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[ch];}); }
  GEO.features.forEach(function (f) {
    META[f.properties.a] = f.properties;
    var rows = S.data[f.properties.a];
    if (rows) for (var i = 0; i < rows.length; i++) f.properties['s' + i] = weatherScore(rows[i]);
  });
  var DAYS = S.days, SC = S.data;

  var MAP_COLORS = ['#D2C3B9', '#DCBB9C', '#E4D0A2', '#7FAE8C', '#2E7D5C'];
  var TXT_COLORS = ['#A2604F', '#A4713F', '#8A732F', '#3F7D62', '#1F6B4F'];
  var TIP_COLORS = ['#EBB9AC', '#EDC79E', '#EFDCA9', '#A6D7BD', '#7DCFA6'];
  var BAND_NAMES = ['不宜', '较差', '一般', '很好', '极佳'];
  var TH = [40, 55, 68, 80];
  var WMO = { 0: '晴', 1: '晴间多云', 2: '多云', 3: '阴', 45: '雾', 48: '雾凇', 51: '小毛雨', 53: '毛雨', 55: '大毛雨', 61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '冻雨', 71: '小雪', 73: '中雪', 75: '大雪', 77: '雪粒', 80: '阵雨', 81: '阵雨', 82: '强阵雨', 85: '阵雪', 86: '强阵雪', 95: '雷阵雨', 96: '雷阵雨', 99: '强雷雨' };

  function bandIdx(s) { var i = 0; for (var k = 0; k < TH.length; k++) if (s >= TH[k]) i = k + 1; return i; }
  function bandColor(s) { return TXT_COLORS[bandIdx(s)]; }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function bj(d) { return new Date(d.getTime() + 8*3600000); }
  function ymd(d) { return bj(d).toISOString().slice(0,10); }
  function shortProv(n) { return String(n || '').replace(/(省|市|壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区)$/, '') || n; }
  function hav(a1, o1, a2, o2) {
    var R = 6371, r = Math.PI / 180;
    var dA = (a2 - a1) * r, dO = (o2 - o1) * r;
    var h = Math.sin(dA / 2) * Math.sin(dA / 2) + Math.cos(a1 * r) * Math.cos(a2 * r) * Math.sin(dO / 2) * Math.sin(dO / 2);
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  // ---------- 城市索引 ----------
  var CITY = Object.create(null);
  Object.keys(META).forEach(function (id) {
    var m = META[id], c = CITY[m.c];
    if (!c) { CITY[m.c] = { n: m.c, p: m.p, x: m.x, y: m.y, k: 1 }; }
    else { c.x += m.x; c.y += m.y; c.k++; }
  });

  var state = { day: 0, origin: null, radius: 0, sel: null, filterRoute: false, showLow: false };
  var shareParams = new URLSearchParams(location.search);

  // ---------- 日期：以「今天」为起点，丢掉已经过去的天 ----------
  var TODAY = ymd(new Date());
  var START = 0;
  while (START < DAYS.length - 1 && DAYS[START].date < TODAY) START++;
  var ALL_STALE = DAYS[DAYS.length - 1].date < TODAY;

  (function initDay() {
    var h = bj(new Date()).getUTCHours();
    state.day = START;
    if (h >= 17 && START + 1 < DAYS.length) state.day = START + 1;
    var requested = DAYS.findIndex(function(d,i){return i>=START && d.date===shareParams.get('day');});
    if (requested>=0) state.day=requested;
  })();

  function dayDiff(i) {
    var a = new Date(DAYS[i].date + 'T00:00:00Z');
    var b = new Date(TODAY + 'T00:00:00Z');
    return Math.round((a - b) / 864e5);
  }
  function dayLabel(i) {
    var d = dayDiff(i);
    if (d === 0) return '今天';
    if (d === 1) return '明天';
    if (d === 2) return '后天';
    if (d === -1) return '昨天';
    return DAYS[i].label;
  }


  function dayDate(i) { var p = DAYS[i].date.split('-'); return p[1] + '/' + p[2]; }

  // ---------- 地图 ----------
  var map = new maplibregl.Map({
    container: 'map',
    style: { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#e6ecea' } }] },
    center: [104.5, 35], zoom: 3.5, minZoom: 1, maxZoom: 9,
    attributionControl: false, dragRotate: false, pitchWithRotate: false, fadeDuration: 0
  });

  window.__map = map;

  function isMobile() { return window.innerWidth <= 820; }
  function isLandscapePhone() { return window.innerHeight <= 520 && window.innerWidth > window.innerHeight; }
  var COUNTRY_BOUNDS=[[73.2, 17.6], [135.4, 53.9]];
  function mobilePad() {var p=document.querySelector('.panel'); return Math.min(Math.round(window.innerHeight*.65),Math.round((p?p.getBoundingClientRect().height:window.innerHeight*.46)+10));}
  function sidebarRight(){var p=document.querySelector('.panel');return Math.ceil(p.getBoundingClientRect().right+14);}
  function fitPad() {
    if (isLandscapePhone()) return {top:58,bottom:16,left:sidebarRight(),right:62};
    if (isMobile()) {
      var box=document.getElementById('layerBar'),legend=document.querySelector('.legend');
      var top=Math.max(box.getBoundingClientRect().bottom,legend.getBoundingClientRect().bottom)+12;
      var bottom=Math.min(mobilePad(), Math.max(86,window.innerHeight-top-105));
      return {top:Math.round(top),bottom:bottom,left:12,right:58};
    }
    return {top:126,bottom:54,left:sidebarRight(),right:90};
  }
  function flyPad() {
    if (isLandscapePhone()) return {top:10,bottom:10,left:12,right:Math.min(350,window.innerWidth-110)};
    if (isMobile()) return fitPad();
    return {top:116,bottom:52,left:sidebarRight(),right:Math.min(466,window.innerWidth-sidebarRight()-100)};
  }
  function resetMap(duration){map.fitBounds(COUNTRY_BOUNDS,{padding:fitPad(),duration:duration||0});}
  var reframeTimer;
  function scheduleMapFit(){
    clearTimeout(reframeTimer);
    reframeTimer=setTimeout(function(){
      if(map.getLayer('county-fill')&&!state.sel&&map.getZoom()<4.5&&document.querySelector('.panel').dataset.sheet!=='full')resetMap(350);
    },250);
  }
  function zoomMap(delta){
    if(!map.loaded())return;
    map.easeTo({zoom:Math.max(map.getMinZoom(),Math.min(map.getMaxZoom(),map.getZoom()+delta)),duration:220});
  }
  document.getElementById('mapReset').addEventListener('click',function(){if(map.getLayer('county-fill')){if(state.sel)closeDetail();resetMap(400);}});
  document.getElementById('mapZoomIn').addEventListener('click',function(){zoomMap(1);});
  document.getElementById('mapZoomOut').addEventListener('click',function(){zoomMap(-1);});

  // 有国家级路线的区县点位
  function routePts() {
    var feats = [];
    for (var id in ROUTES.byCounty) {
      var m = META[id];
      if (!m) continue;
      feats.push({ type: 'Feature', properties: { n: m.n, id: id },
        geometry: { type: 'Point', coordinates: [m.x, m.y] } });
    }
    return { type: 'FeatureCollection', features: feats };
  }

  // 星标图标（canvas 现画，带白描边和投影）
  function makeStar(d, fill, stroke) {
    var c = document.createElement('canvas');
    c.width = c.height = d;
    var g = c.getContext('2d');
    var R = d * 0.43, r = R * 0.44, cx = d / 2, cy = d / 2;
    g.translate(cx, cy);
    g.beginPath();
    for (var i = 0; i < 10; i++) {
      var a = -Math.PI / 2 + i * Math.PI / 5;
      var rad = i % 2 ? r : R;
      var x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.closePath();
    g.shadowColor = 'rgba(30,42,36,.32)';
    g.shadowBlur = d * 0.12;
    g.shadowOffsetY = d * 0.04;
    g.fillStyle = fill;
    g.fill();
    g.shadowColor = 'transparent';
    g.lineJoin = 'round';
    g.lineWidth = d * 0.10;
    g.strokeStyle = stroke;
    g.stroke();
    return { data: g.getImageData(0, 0, d, d), size: d };
  }

  function fillExpr(d) {    var k = 's' + d;
    return ['case',
      ['<', ['coalesce', ['get', k], -1], 0], '#BCC3C0',
      ['step', ['coalesce', ['get', k], 0],
        MAP_COLORS[0], 40, MAP_COLORS[1], 55, MAP_COLORS[2], 68, MAP_COLORS[3], 80, MAP_COLORS[4]]
    ];
  }

  map.on('load', function () {
    map.addSource('country', { type: 'geojson', data: COUNTRY });
    map.addSource('prov', { type: 'geojson', data: PROV });
    map.addSource('county', { type: 'geojson', data: GEO, promoteId: 'a' });
    map.addSource('routes', { type: 'geojson', data: routePts() });

    map.addLayer({
      id: 'country-shadow', type: 'fill', source: 'country',
      paint: { 'fill-color': 'rgba(57,69,64,.10)', 'fill-translate': [3, 5] }
    });
    map.addLayer({ id: 'country-fill', type: 'fill', source: 'country', paint: { 'fill-color': '#e4e5dc' } });
    map.addLayer({
      id: 'county-fill', type: 'fill', source: 'county',
      paint: { 'fill-color': fillExpr(state.day), 'fill-opacity': 0.98 }
    });
    map.addLayer({
      id: 'county-line', type: 'line', source: 'county',
      paint: { 'line-color': 'rgba(255,255,255,.28)', 'line-width': ['interpolate',['linear'],['zoom'],2,.25,5,.55,8,1] }
    });
    map.addLayer({
      id: 'prov-line', type: 'line', source: 'prov',
      paint: { 'line-color': 'rgba(255,255,255,.92)', 'line-width': ['interpolate',['linear'],['zoom'],2,.7,6,1.2] }
    });
    map.addLayer({
      id: 'country-line', type: 'line', source: 'country',
      paint: { 'line-color': '#8d9b91', 'line-width': 1.0 }
    });
    map.addSource('ring', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'ring-line', type: 'line', source: 'ring',
      paint: { 'line-color': '#2E7D5C', 'line-width': 1.3, 'line-dasharray': [2.5, 2.5], 'line-opacity': 0.55 }
    });
    map.addLayer({
      id: 'county-hl', type: 'line', source: 'county',
      paint: {
        'line-color': '#1E2A24',
        'line-width': ['case', ['boolean', ['feature-state', 'sel'], false], 2.6,
          ['boolean', ['feature-state', 'hover'], false], 1.9, 0]
      }
    });

    var star = makeStar(64, '#B08A3E', 'rgba(255,255,255,.95)');
    map.addImage('route-star', star.data, { pixelRatio: 2 });
    map.addLayer({
      id: 'route-star', type: 'symbol', source: 'routes',
      layout: {
        'icon-image': 'route-star',
        'icon-size': ['interpolate', ['linear'], ['zoom'], 2, 0.25, 3, 0.30, 5.5, 0.5, 7.5, 0.66, 9, 0.78],
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'icon-padding': 0
      }
    });

    initCloudLayer();
    resetMap(0);

    buildLabels();
    if (state.origin) setOrigin(state.origin);
    if (!BD.on && shareParams.get('county') && META[shareParams.get('county')]) select(shareParams.get('county'),true);
    if (BD.on) setTimeout(bdStart, 900);
    document.getElementById('boot').classList.add('off');
    document.body.classList.remove('is-loading');
    setTimeout(function () { var b = document.getElementById('boot'); if (b) b.remove(); }, 600);
  });

  // ---------- 省份标签 ----------
  var LABELS = [];
  var pinEl = document.getElementById('originPin');
  var SMALL = { '北京': 1, '天津': 1, '上海': 1, '香港': 1, '澳门': 1 };
  function buildLabels() {
    var layer = document.getElementById('labelLayer');
    var seen = {};
    PROV.features.forEach(function (f) {
      var p = f.properties, c = p.c;
      if (!c || !c.length) return;
      var name = shortProv(p.n);
      if (seen[name]) return;
      seen[name] = 1;
      var el = document.createElement('div');
      el.className = 'pvlabel';
      el.textContent = name;
      layer.appendChild(el);
      LABELS.push({ el: el, lng: c[0], lat: c[1], small: !!SMALL[name] });
    });
    syncLabels();
    map.on('move', syncLabels);
    map.on('zoom', syncLabels);
  }
  function syncLabels() {
    var z = map.getZoom();
    var op = z > 6.4 ? 0 : (z < 3.4 ? 0.95 : 0.72);
    for (var i = 0; i < LABELS.length; i++) {
      var L = LABELS[i], pt = map.project([L.lng, L.lat]);
      L.el.style.transform = 'translate(-50%,-50%) translate(' + pt.x + 'px,' + pt.y + 'px)';
      L.el.style.opacity = (L.small && z < 4.8) ? 0 : op;
    }
    if (state.origin) {
      var pt2 = map.project([state.origin.lon, state.origin.lat]);
      pinEl.style.transform = 'translate(-50%,-50%) translate(' + pt2.x + 'px,' + pt2.y + 'px)';
    }
  }

  // ---------- 出发点 / 半径圈 ----------
  function ringGeo(o, km) {
    var pts = [], R = 6371, br = km / R;
    var la1 = o.lat * Math.PI / 180, lo1 = o.lon * Math.PI / 180;
    for (var a = 0; a <= 360; a += 4) {
      var th = a * Math.PI / 180;
      var la2 = Math.asin(Math.sin(la1) * Math.cos(br) + Math.cos(la1) * Math.sin(br) * Math.cos(th));
      var lo2 = lo1 + Math.atan2(Math.sin(th) * Math.sin(br) * Math.cos(la1), Math.cos(br) - Math.sin(la1) * Math.sin(la2));
      pts.push([lo2 * 180 / Math.PI, la2 * 180 / Math.PI]);
    }
    return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts } };
  }
  function updateRing() {
    var src = map.getSource && map.getSource('ring');
    if (!src) return;
    if (!state.origin || !state.radius) {
      src.setData({ type: 'FeatureCollection', features: [] });
      return;
    }
    src.setData({ type: 'FeatureCollection', features: [ringGeo(state.origin, state.radius)] });
  }
  function setOrigin(o) {
    if (!o) { pinEl.style.display = 'none'; updateRing(); return; }
    pinEl.style.display = 'block';
    pinEl.querySelector('b').textContent = o.name;
    updateRing();
    syncLabels();
  }

  // ---------- 日期条 ----------
  var daysEl = document.getElementById('days');
  function bestOf(d) {
    var best = -1, who = null;
    for (var id in SC) { var r = SC[id][d], w=weatherScore(r); if (!/0000$/.test(id) && w>best) { best=w; who=id; } }
    return { s: best, id: who };
  }
  function renderDays() {
    var n = DAYS.length - START;
    daysEl.style.gridTemplateColumns = 'repeat(' + Math.max(1, n) + ', minmax(0, 1fr))';
    var html = '';
    for (var i = START; i < DAYS.length; i++) {
      var b = bestOf(i);
      html += '<button class="day' + (i === state.day ? ' on' : '') + '" aria-pressed="' + (i === state.day) + '" data-i="' + i + '">' +
        '<span class="w">' + dayLabel(i) + '</span>' +
        '<span class="d">' + dayDate(i) + '</span>' +
        '<span class="bar" style="background:' + (b.s >= 0 ? MAP_COLORS[bandIdx(b.s)] : '#DCD5C6') + '"></span>' +
        '</button>';
    }
    daysEl.innerHTML = html;
  }
  daysEl.addEventListener('click', function (e) {
    var btn = e.target.closest('.day');
    if (!btn) return;
    state.day = +btn.dataset.i;
    onDayChange();
  });

  function onDayChange() {
    renderDays();
    map.setPaintProperty('county-fill', 'fill-color', fillExpr(state.day));
    renderStats();
    renderList();
    if (state.sel) renderDetail();
    cloudDayChanged();
  }

  // ---------- 统计 ----------
  function renderStats() {
    var res=currentRows(), good=res.allRows.filter(function(x){return x.wx>=68;});
    var great=good.filter(function(x){return x.wx>=80;}).length;
    var best=res.allRows.slice().sort(function(a,b){return b.wx-a.wx;})[0];
    var freshDate=S.generated_date || DAYS[0].date;
    var who=best && best.m;
    var scope=state.origin && state.radius ? esc(state.origin.name)+' '+state.radius+' km 内' : '全国';
    document.getElementById('stats').innerHTML =
      '<div class="stats-main"><div><span class="stats-kicker">'+scope+' · 适骑区县</span><strong>'+good.length+'<small> 个</small></strong></div><div class="stats-counts"><span><i class="status-dot great"></i>极佳 <b>'+great+'</b></span><span><i class="status-dot good"></i>很好 <b>'+(good.length-great)+'</b></span></div></div>'+
      (who? '<div class="stats-best">天气最佳 <b>'+Math.round(best.wx)+' 分</b> · '+esc(shortProv(who.p)+' '+who.n)+'</div>':'')+
      (good.length===0? '<div class="stats-warn">当前范围没有天气优秀的去处，可换一天或扩大范围。</div>':'')+
      (freshDate<TODAY && !ALL_STALE?'<div class="stats-warn">沿用 '+esc(S.generated)+' 的预报，请出发前复核。</div>':'')+
      (ALL_STALE?'<div class="stats-warn">预报已过期（'+DAYS[DAYS.length-1].date+'），不可作为出发依据。</div>':'');
    var fs=document.getElementById('filterState');
    fs.textContent=(state.origin?state.origin.name:'全国')+' · '+(state.radius?state.radius+' km 内':'不限距离')+(state.filterRoute?' · 优质路线':'');
    renderWeekend();
  }

  // ---------- 榜单 ----------
  var listEl = document.getElementById('list');
  function currentRows(day, ignoreLow) {
    var d = day == null ? state.day : day, o = state.origin, rad = state.radius;
    var arr = [];
    for (var id in SC) {
      var m = META[id]; if (!m) continue;
      if (/0000$/.test(id)) continue; // 省级伪区县不进榜单
      if (state.filterRoute && !ROUTES.byCounty[id]) continue;
      var r = SC[id][d], wx=weatherScore(r); if (wx<0) continue;
      var dist = o ? hav(o.lat, o.lon, m.y, m.x) : null;
      if (o && rad && dist > rad) continue;
      arr.push({ id: id, m: m, r: r, dist: dist, wx:wx, rec:recommendScore(id,r) });
    }
    arr.sort(function (a, b) {
      if (b.rec !== a.rec) return b.rec - a.rec;
      return (a.dist || 0) - (b.dist || 0);
    });
    var out = [], seen = {}, good = 0;
    for (var g = 0; g < arr.length; g++) if (arr[g].wx >= 55) good++;
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i];
      if (!ignoreLow && !state.showLow && it.wx<55) continue;
      if (!o) { var p = it.m.p; if ((seen[p] || 0) >= 2) continue; seen[p] = (seen[p] || 0) + 1; }
      out.push(it);
      if (out.length >= 50) break;
    }
    return { all: arr.length, good: good, rows: out, allRows: arr };
  }

  function renderList() {
    var res = currentRows();
    document.getElementById('listcount').textContent = '天气≥55分：' + res.good + ' 个';
    if (!res.rows.length) {
      listEl.innerHTML = '<li class="empty">这个范围内没有天气≥55分的去处<br>可换一天、扩大范围或切换「含较差」</li>';
      return;
    }
    var html = '';
    for (var i = 0; i < res.rows.length; i++) {
      var it = res.rows[i], m = it.m, r = it.r;
      var sub = shortProv(m.p);
      if (m.c && m.c !== m.n) sub += ' · ' + m.c;
      if (it.dist != null) sub += ' · ' + Math.round(it.dist) + ' km';
      sub += ' · ' + Math.round(r[3]) + '°C · 阵风 ' + r[4].toFixed(0)+' m/s';
      html += '<li class="row' + (state.sel === it.id ? ' on' : '') + '" tabindex="0" role="button" data-id="' + it.id + '">' +
        '<span class="rank">' + (i + 1) + '</span>' +
        '<span class="body"><span class="nm">' +
        (ROUTES.byCounty[it.id] ? '<i class="star">★</i>' : '') + m.n + ctHtml(it.id) +
        '</span><span class="pl">' + sub + '</span></span>' +
        '<span class="score" style="color:' + bandColor(it.wx) + '"><b>' + it.rec + '</b><i>天气 '+Math.round(it.wx)+' · ' + BAND_NAMES[bandIdx(it.wx)] + '</i></span>' +
        '</li>';
    }
    listEl.innerHTML = html;
    listEl.scrollTop = 0;
  }

  listEl.addEventListener('click', function (e) {
    var row = e.target.closest('.row');
    if (!row) return;
    select(row.dataset.id, true);
  });

  listEl.addEventListener('keydown',function(e){if((e.key==='Enter'||e.key===' ')&&e.target.matches('.row')){e.preventDefault();select(e.target.dataset.id,true);}});
  var lowBtn=document.getElementById('chipLow');
  lowBtn.addEventListener('click',function(){state.showLow=!state.showLow;lowBtn.classList.toggle('on',state.showLow);lowBtn.setAttribute('aria-pressed',state.showLow);renderList();});
  function renderWeekend(){
    var wrap=document.getElementById('weekend'); if(!wrap)return;
    var ids=[];
    for(var i=START;i<DAYS.length;i++){if(DAYS[i].wd===5||DAYS[i].wd===6){if(ids.length&&i>ids[0]+1)break;ids.push(i);}}
    var html='';
    if(ALL_STALE||!ids.length){wrap.innerHTML=html+'<p>暂无有效周末预报</p>';return;}
    ids.forEach(function(d){
      var candidates=currentRows(d,true).allRows.filter(function(x){return x.wx>=55;});
      var top=candidates.find(function(x){return ROUTES.byCounty[x.id];}) || candidates[0];
      html+='<button class="weekend-row" data-day="'+d+'"'+(top?' data-county="'+top.id+'"':'')+'><span>'+DAYS[d].label+' '+dayDate(d)+'</span>'+
      (top?'<strong>'+esc(top.m.c&&top.m.c!==top.m.n?top.m.c+' · '+top.m.n:top.m.n)+'</strong><small>'+ (top.dist!=null?Math.round(top.dist)+' km · ':'')+'天气 '+Math.round(top.wx)+' · 推荐 '+top.rec+'</small>':'<strong>暂不推荐</strong><small>天气不足55分</small>')+'</button>';
    });
    wrap.innerHTML=html;
  }
  document.getElementById('weekend').addEventListener('click',function(e){
    var b=e.target.closest('[data-day]');if(!b)return; state.day=+b.dataset.day;onDayChange();if(b.dataset.county)select(b.dataset.county,true);
  });
  // ---------- 位置 ----------
  var locInput = document.getElementById('loc');
  var cityList = document.getElementById('citylist');
  (function fillCities() {
    var names = Object.keys(CITY).sort(function (a, b) { return a.localeCompare(b, 'zh'); });
    var html = '';
    for (var i = 0; i < names.length; i++) html += '<option value="' + names[i] + '">';
    cityList.innerHTML = html;
  })();

  function resolveCity(name) {
    name = (name || '').trim();
    if (!name) return null;
    var c = CITY[name];
    if (c) return { lat: c.y / c.k, lon: c.x / c.k, name: name };
    for (var k in CITY) { if (k.indexOf(name) >= 0) { var q = CITY[k]; return { lat: q.y / q.k, lon: q.x / q.k, name: k }; } }
    return null;
  }
  locInput.addEventListener('change', function () {
    var o = resolveCity(locInput.value);
    state.origin = o;
    locInput.setCustomValidity(!o && locInput.value.trim()?'请选择列表中的城市':'');
    if(o)locInput.value=o.name;
    setOrigin(o);
    renderStats();renderList();
  });
  document.getElementById('radius').addEventListener('change', function (e) {
    state.radius = +e.target.value;
    updateRing();
    renderStats();renderList();
  });
  var chipRoute = document.getElementById('chipRoute');
  if (chipRoute) chipRoute.addEventListener('click', function () {
    state.filterRoute = !state.filterRoute;
    chipRoute.classList.toggle('on', state.filterRoute);
    chipRoute.setAttribute('aria-pressed',state.filterRoute);
    renderStats();renderList();
  });

  // ---------- 选中 ----------
  function select(id, fly) {
    if(!META[id])return;
    if (state.sel && state.sel !== id) {
      map.setFeatureState({ source: 'county', id: state.sel }, { sel: false });
    }
    state.sel = id;
    map.setFeatureState({ source: 'county', id: id }, { sel: true });
    if (fly) {
      var m = META[id];
      map.flyTo({ center: [m.x, m.y], zoom: Math.max(map.getZoom(), 5.4), duration: 900, padding: flyPad() });
    }
    renderDetail();
    var rows = listEl.querySelectorAll('.row');
    for (var i = 0; i < rows.length; i++) rows[i].classList.toggle('on', rows[i].dataset.id === id);
  }

  // ---------- 详情 ----------
  var detailEl = document.getElementById('detail');

  function reasonOf(r) {
    var score = weatherScore(r), tmax = r[1], gust = r[4], prob = r[7], aqi = r[8], code = r[14], tapp = r[3];
    var c = r[9], w = r[10], rn = r[11], a = r[12], o = r[13];
    var bad = [];
    if (code >= 95) bad.push('有雷阵雨');
    else if ([71, 73, 75, 77, 85, 86].indexOf(code) >= 0) bad.push('有降雪');
    else if ([65, 67, 82].indexOf(code) >= 0) bad.push('有明显降雨');
    if (!bad.length && rn < 62) bad.push(prob > 60 ? '降水概率 ' + prob + '%' : '预计有 ' + r[6] + 'mm 降水');
    if (w < 66 && bad.length < 2) bad.push(gust >= 12 ? '阵风偏大（' + gust.toFixed(0) + ' m/s）' : '风有点大');
    if (c < 66 && bad.length < 2) {
      if (tmax >= 30) bad.push('偏热，最高 ' + tmax + '°');
      else if (tmax <= 5) bad.push('偏冷，最高 ' + tmax + '°');
      else if (tapp < 14) bad.push('偏凉，体感 ' + tapp + '°');
      else if (tapp > 26) bad.push('偏热，体感 ' + tapp + '°');
      else bad.push('体感一般');
    }
    if (a < 62 && bad.length < 2) bad.push(aqi >= 0 ? '空气一般（AQI ' + aqi + '）' : '空气质量缺数据');
    if (o < 72 && bad.length < 2) bad.push('紫外线偏强');
    if (!bad.length) {
      return score >= 80 ? '气温、风、降水都很合适，适合出门骑游。' : '整体条件不错，注意早晚温差即可。';
    }
    return bad.slice(0, 2).join('，') + '。';
  }

  function bar(label, v) {
    var pct = Math.max(2, Math.min(100, v));
    var col = v >= 80 ? '#2E7D5C' : v >= 60 ? '#6FA88A' : v >= 40 ? '#C6A45E' : '#C07349';
    return '<div class="brow"><span>' + label + '</span><span class="track">' +
      '<span class="fill" style="width:' + pct + '%;background:' + col + '"></span></span>' +
      '<span class="v">' + Math.round(v) + '</span></div>';
  }

  function fmtDate(d) {
    if (!d) return '';
    var m = String(d).match(/^(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/);
    if (!m) return d;
    return m[1] + '年' + (m[2] ? (+m[2]) + '月' : '');
  }

  function routeUrl(name) {
    return 'https://search.bilibili.com/all?keyword=' + encodeURIComponent(name);
  }

  // ---------- 想骑清单 / 补充链接（localStorage） ----------
  var WISH_KEY = 'ride-wish-v1', LINK_KEY = 'ride-links-v1', DONE_KEY = 'ride-done-v1';
  function loadStore(k) { try { return JSON.parse(localStorage.getItem(k)) || {}; } catch (e) { return {}; } }
  function saveStore(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
  var WISH = loadStore(WISH_KEY), LINKS = loadStore(LINK_KEY), DONE = loadStore(DONE_KEY), OPEN = {}, ROWS = [];

  function rowKey(it) { return it.kind + '|' + it.adcode + '|' + it.title; }
  function domainOf(u) { try { return new URL(u).hostname.replace(/^www\./, ''); } catch (e) { return ''; } }

  function oneRow(it) {
    var i = ROWS.length; ROWS.push(it);
    var k = rowKey(it), w = !!WISH[k], links = LINKS[k] || [], open = !!OPEN[k], dn = !!DONE[k];
    var h = '<div class="rtline">' +
      '<a class="rt" href="' + it.url + '" target="_blank" rel="noopener">' +
      '<span class="rt-main"><b>' + it.title + '</b><em>' + it.meta + '</em></span><i class="rt-go">↗</i></a>' +
      '<button class="ic done' + (dn ? ' on' : '') + '" data-i="' + i + '" title="' + (dn ? '已骑过，点击取消' : '标记为已骑过') + '">✓</button>' +
      '<button class="ic wish' + (w ? ' on' : '') + '" data-i="' + i + '" title="' + (w ? '已在想骑清单' : '加入想骑清单') + '">' + (w ? '★' : '☆') + '</button>' +
      '<button class="ic addlink" data-i="' + i + '" title="补充链接">＋' +
      (links.length ? '<sup>' + links.length + '</sup>' : '') + '</button>' +
      '</div>';
    if (open) {
      h += '<div class="rt-extra on">';
      for (var j = 0; j < links.length; j++) {
        h += '<div class="xrow"><a class="xlink" href="' + esc(links[j].url) + '" target="_blank" rel="noopener">' +
          esc(links[j].t || links[j].url) + '</a><span class="xdom">' + domainOf(links[j].url) + '</span>' +
          '<button class="del" data-i="' + i + '" data-j="' + j + '" title="删除">×</button></div>';
      }
      h += '<form class="xform" data-i="' + i + '">' +
        '<input class="xu" placeholder="粘贴 B站 / 小红书 / 任意链接">' +
        '<input class="xt" placeholder="标题（可选）">' +
        '<button type="submit">添加</button></form></div>';
    }
    return h;
  }

  function toggleWish(it) {
    var k = rowKey(it);
    if (WISH[k]) delete WISH[k];
    else WISH[k] = { k: k, adcode: it.adcode, title: it.title, kind: it.kind, meta: it.meta, url: it.url, ts: Date.now() };
    saveStore(WISH_KEY, WISH);
    updateWishBtn();
    renderDetail();
  }

  function toggleDone(it) {
    var k = rowKey(it);
    if (DONE[k]) delete DONE[k];
    else DONE[k] = { k: k, adcode: it.adcode, title: it.title, kind: it.kind, meta: it.meta, url: it.url, ts: Date.now() };
    saveStore(DONE_KEY, DONE);
    updateWishBtn();
    renderDetail();
  }

  var wlBtn = document.getElementById('wlBtn'), dnBtn = document.getElementById('dnBtn'),
      wlEl = document.getElementById('wl'), wlMask = document.getElementById('wlMask'),
      wlBody = document.getElementById('wlBody'), wlN = document.getElementById('wlN'),
      dnN = document.getElementById('dnN'), wlSub = document.getElementById('wlSub'),
      wlTitle = document.getElementById('wlTitle'), WROWS = [], LIST_MODE = 'wish';

  function updateWishBtn() {
    wlN.textContent = Object.keys(WISH).length;
    dnN.textContent = Object.keys(DONE).length;
    var rk = document.getElementById('rkN');
    if (rk) rk.textContent = Object.keys(RIDE_COUNT.counts || {}).length;
  }

  function renderModal() {
    if (LIST_MODE === 'rank') {
      var counts = RIDE_COUNT.counts || {};
      var ids = Object.keys(counts).filter(function (id) { return META[id]; })
        .sort(function (a, b) { return counts[b] - counts[a]; });
      WROWS = ids.map(function (id) { return { adcode: id, title: META[id].n }; });
      wlTitle.textContent = '满分榜 · 100 分次数';
      wlSub.textContent = ids.length ? ids.length + ' 个区县 · 自 ' + (RIDE_COUNT.since || '2026-12-15') + ' 起' : '';
      if (!ids.length) {
        wlBody.innerHTML = '<div class="wl-empty">还没有区县拿到 100 分</div>';
        return;
      }
      var hk = '';
      for (var k = 0; k < ids.length && k < 80; k++) {
        var mk = META[ids[k]] || {};
        hk += '<div class="wl-item"><div class="t">' + (k + 1) + '. ' + mk.n +
          ' <span style="color:#B08A3E">' + counts[ids[k]] + '</span></div>' +
          '<div class="m">' + shortProv(mk.p) + (mk.c && mk.c !== mk.n ? ' · ' + mk.c : '') + '</div>' +
          '<div class="acts"><button data-act="go" data-i="' + k + '">在地图上看</button></div></div>';
      }
      wlBody.innerHTML = hk;
      return;
    }
    var src = LIST_MODE === 'done' ? DONE : WISH;
    var arr = Object.keys(src).map(function (k) { return src[k]; }).sort(function (a, b) { return b.ts - a.ts; });
    WROWS = arr;
    wlTitle.textContent = LIST_MODE === 'done' ? '已骑路线' : '想骑清单';
    wlSub.textContent = arr.length ? arr.length + ' 条' : '';
    if (!arr.length) {
      wlBody.innerHTML = '<div class="wl-empty">' + (LIST_MODE === 'done'
        ? '还没有记录<br>在路线右侧点 ✓ 就能标成已骑过'
        : '还没有收藏<br>在区县详情里点路线右侧的 ☆ 就能加进来') + '</div>';
      return;
    }
    var h = '';
    for (var i = 0; i < arr.length; i++) {
      var it = arr[i], m = META[it.adcode] || {};
      h += '<div class="wl-item"><div class="t">' + it.title + '</div>' +
        '<div class="m">' + (m.n || '') + (m.c && m.c !== m.n ? ' · ' + m.c : '') + ' · ' + it.meta + '</div>' +
        '<div class="acts"><button data-act="go" data-i="' + i + '">在地图上看</button>' +
        '<a href="' + it.url + '" target="_blank" rel="noopener">打开 ↗</a>' +
        '<button data-act="rm" data-i="' + i + '">' + (LIST_MODE === 'done' ? '取消打勾' : '移除') + '</button></div></div>';
    }
    wlBody.innerHTML = h;
  }

  function openList(mode) { LIST_MODE = mode; renderModal(); wlEl.classList.add('on'); wlMask.classList.add('on'); }
  function closeWish() { wlEl.classList.remove('on'); wlMask.classList.remove('on'); }

  wlBtn.addEventListener('click', function () { openList('wish'); });
  dnBtn.addEventListener('click', function () { openList('done'); });
  var rkBtn = document.getElementById('rkBtn');
  if (rkBtn) rkBtn.addEventListener('click', function () { openList('rank'); });
  document.getElementById('wlClose').addEventListener('click', closeWish);
  wlMask.addEventListener('click', closeWish);
  wlBody.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-act]');
    if (!b) return;
    var it = WROWS[+b.dataset.i];
    if (!it) return;
    if (b.dataset.act === 'go') { closeWish(); select(it.adcode, true); }
    else if (b.dataset.act === 'rm') {
      if (LIST_MODE === 'done') { delete DONE[it.k]; saveStore(DONE_KEY, DONE); }
      else { delete WISH[it.k]; saveStore(WISH_KEY, WISH); }
      updateWishBtn(); renderModal();
      if (state.sel) renderDetail();
    }
  });

  detailEl.addEventListener('click', function (e) {
    var btn = e.target.closest('[data-i]');
    if (!btn) return;
    var it = ROWS[+btn.dataset.i];
    if (!it) return;
    var k = rowKey(it);
    if (btn.classList.contains('done')) toggleDone(it);
    else if (btn.classList.contains('wish')) toggleWish(it);
    else if (btn.classList.contains('addlink')) { OPEN[k] = !OPEN[k]; renderDetail(); }
    else if (btn.classList.contains('del')) {
      var j = +btn.dataset.j;
      if (LINKS[k]) { LINKS[k].splice(j, 1); if (!LINKS[k].length) delete LINKS[k]; saveStore(LINK_KEY, LINKS); }
      renderDetail();
    }
  });

  detailEl.addEventListener('submit', function (e) {
    var f = e.target.closest('.xform');
    if (!f) return;
    e.preventDefault();
    var it = ROWS[+f.dataset.i];
    if (!it) return;
    var u = f.querySelector('.xu').value.trim();
    if (!/^https?:\/\//i.test(u)) { f.querySelector('.xu').focus(); return; }
    var t = f.querySelector('.xt').value.trim();
    var k = rowKey(it);
    (LINKS[k] = LINKS[k] || []).push({ t: t, url: u });
    saveStore(LINK_KEY, LINKS);
    renderDetail();
  });

  function renderDetail() {
    var id = state.sel, m = META[id], r = SC[id] && SC[id][state.day];
    if (!m) return;
    var wx=weatherScore(r);
    if(wx<0){detailEl.innerHTML='<div class="dt-top"><b>'+esc(m.n)+'</b><button class="dt-close" id="dtClose" aria-label="关闭地点详情">×</button></div><div class="reason">这一区县当天暂无完整天气数据，请换一天。</div>';detailEl.classList.add('on');document.body.classList.add('detail-open');document.getElementById('dtClose').onclick=closeDetail;return;}
    var band = bandIdx(wx);
    var sub = shortProv(m.p);
    if (m.c && m.c !== m.n) sub += ' · ' + m.c;

    var wks = '';
    for (var i = START; i < DAYS.length; i++) {
      var rr = SC[id][i], sc = weatherScore(rr);
      wks += '<button class="wk' + (i === state.day ? ' on' : '') + '" data-d="' + i + '">' +
        '<span class="w">' + dayLabel(i) + '</span>' +
        '<span class="s" style="color:' + (sc >= 0 ? bandColor(sc) : '#AAA') + '">' + (sc >= 0 ? sc : '–') + '</span></button>';
    }

    var aqi = r[8];
    var rt = ROUTES.byCounty[id], bonus = r[15] || 0;
    var socList = (window.RIDE_SOCIAL && window.RIDE_SOCIAL.byCounty[id]) || null;
    var socAdj = SOC_ADJ[id] || 0;
    ROWS = [];
    var rtHtml = '';
    if (rt) {
      for (var j = 0; j < rt.length; j++) {
        rtHtml += oneRow({
          kind: 'route', adcode: id, title: rt[j].name,
          meta: [fmtDate(rt[j].d), rt[j].src].filter(Boolean).join(' · '),
          url: routeUrl(rt[j].name)
        });
      }
    }
    var socHtml = '';
    if (socList) {
      for (var s = 0; s < Math.min(2, socList.length); s++) {
        var so = socList[s];
        socHtml += oneRow({
          kind: 'video', adcode: id, title: so.note,
          meta: [fmtDate(so.date), (so.src || '').replace('B站 @', '')].filter(Boolean).join(' · '),
          url: so.url || routeUrl(so.note)
        });
      }
      if (socList.length > 2) socHtml += '<div class="rtm">还有 ' + (socList.length - 2) + ' 条视频</div>';
    }
    var addParts = [];
    if (bonus) addParts.push('路线 +' + bonus);
    if (socAdj) addParts.push('骑友口碑 '+(socAdj>0?'+':'')+socAdj);
    var _st = detailEl.scrollTop;
    detailEl.innerHTML =
      '<div class="dt-top"><div><div class="dt-name">' + m.n + '</div><div class="dt-sub">' + sub + ' · ' + dayLabel(state.day) + ' ' + dayDate(state.day) + '</div></div>' +
      '<button class="dt-close" id="dtClose" aria-label="关闭地点详情">×</button></div>' +
      '<div class="dt-scoreline"><span class="dt-num" style="color:' + bandColor(wx) + '">' + Math.round(wx) + '</span><span class="score-label">天气分</span>' +
      '<span class="dt-band" style="background:' + TXT_COLORS[band] + '">' + BAND_NAMES[band] + '</span>' +
      '<span class="dt-dayhint">' + (WMO[r[14]] || '—') + '</span></div>' +
      '<div class="reason">' + reasonOf(r) + '</div>' +
      '<div class="rec-card"><span>综合推荐 <b>'+recommendScore(id,r)+'</b></span><span>路线吸引力 '+(bonus? '+'+bonus:'暂无加成')+(socAdj?' · 口碑 '+(socAdj>0?'+':'')+socAdj:'')+'</span></div>'+
      (wx<40 && addParts.length?'<div class="bonusline">天气较差，路线不提升推荐分</div>':'')+
      '<div class="ride-window" id="rideWindow"><b>最佳骑行时间窗</b><p>正在分析逐小时体感、风雨…</p></div>' +
      (DAYS[state.day].date===ymd(new Date())?'<div class="instant-ride" id="instantRide"><b>即刻骑行</b><p>正在分析今日剩余天气与日照…</p></div>':'') +
      (rt ? '<div class="sec-title">优质骑行路线</div><div class="routes">' + rtHtml + '</div>' : '') +
      (socList ? '<div class="sec-title">骑友实拍 · ' + socList[0].src + '</div><div class="routes">' + socHtml + '</div>' : '') +
      '<div class="sec-title">评分构成</div>' +
      '<div class="bars">' + bar('体感', r[9]) + bar('风', r[10]) + bar('降水', r[11]) + bar('空气', r[12]) + bar('其他', r[13]) + '</div>' +
      '<div class="sec-title">这一周</div><div class="week">' + wks + '</div>' +
      '<div class="sec-title">关键数据</div>' +
      '<div class="metrics">' +
      mcell('气温', r[2] + '° ~ ' + r[1] + '°') +
      mcell('体感', r[3] + '°') +
      mcell('天气', WMO[r[14]] || '—') +
      mcell('风', r[5].toFixed(0) + ' <small>/ 阵风 ' + r[4].toFixed(0) + ' m/s</small>') +
      mcell('降水', r[6] + ' <small>mm · ' + r[7] + '%</small>') +
      mcell('空气', aqi >= 0 ? '欧洲 AQI ' + aqi : '缺数据') +
      mcell('历史综合满分', cntOf(id) + ' <small>次 · '+esc(RIDE_COUNT.since)+' 起</small>') +
      '</div>' +
      '<div class="sec-title">逐小时（6–21 时）</div><div class="local-cloud" id="localCloud">正在获取区县云量…</div>' +
      '<div class="chartbox" id="chartbox"><div class="chart-fail">正在取小时数据…</div></div>';

    detailEl.classList.add('on');
    document.body.classList.add('detail-open');
    detailEl.scrollTop = _st;
    document.getElementById('dtClose').addEventListener('click', closeDetail);
    detailEl.querySelectorAll('.wk').forEach(function (b) {
      b.addEventListener('click', function () {
        state.day = +b.dataset.d;
        onDayChange();
      });
    });
    loadChart(m, state.day);
  }

  function mcell(k, v) { return '<div class="metric"><div class="k">' + k + '</div><div class="v">' + v + '</div></div>'; }

  function closeDetail() {
    detailEl.classList.remove('on');
    document.body.classList.remove('detail-open');
    if (state.sel) map.setFeatureState({ source: 'county', id: state.sel }, { sel: false });
    state.sel = null;
    var rows = listEl.querySelectorAll('.row');
    for (var i = 0; i < rows.length; i++) rows[i].classList.remove('on');
  }

  // ---------- 小时曲线 ----------
  var HCACHE = {}, chartToken=0;
  function ensureHourly(m) {
    var cached=HCACHE[m.a];
    if(cached && Date.now()-cached.at<30*60000)return cached.promise;
    var url='https://api.open-meteo.com/v1/forecast?latitude='+m.y+'&longitude='+m.x+
      '&hourly=temperature_2m,apparent_temperature,precipitation,precipitation_probability,wind_speed_10m,wind_gusts_10m,weather_code,cloud_cover&daily=sunrise,sunset&forecast_days=8&wind_speed_unit=ms&timezone=Asia%2FShanghai';
    var promise=fetch(url).then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.json();}).then(function(j){if(!j.hourly||!j.hourly.time)throw Error('no hourly data');j.hourly.daily=j.daily;return j.hourly;})
      .catch(function(){delete HCACHE[m.a];return null;});
    HCACHE[m.a]={at:Date.now(),promise:promise};return promise;
  }
  function hoursFor(h,date){
    var fields=['temperature_2m','apparent_temperature','precipitation','precipitation_probability','wind_speed_10m','wind_gusts_10m','weather_code','cloud_cover'];
    return (h.time||[]).map(function(t,i){var row={time:t,hour:+t.slice(11,13)};fields.forEach(function(f){row[f]=h[f]&&h[f][i];});return row;})
      .filter(function(r){return r.time.slice(0,10)===date ;});
  }
  // Solar times come from the same free hourly forecast request (local Beijing time).
  function solarMinutes(h,date) {
    var d=h.daily, i=d&&d.time?d.time.indexOf(date):-1;
    if(i<0)return null;
    function minute(t){return typeof t==='string'&&t.slice(0,10)===date?Number(t.slice(11,13))*60+Number(t.slice(14,16)):NaN;}
    var rise=minute(d.sunrise&&d.sunrise[i]),set=minute(d.sunset&&d.sunset[i]);
    return Number.isFinite(rise)&&Number.isFinite(set)&&set>rise?{rise:rise,set:set}:null;
  }
  function timeText(n){return pad2(Math.floor(n/60))+':'+pad2(n%60);}
  // Open-Meteo hourly precipitation, probability, gust and precipitation WMO codes
  // describe the PRECEDING hour. Evaluate [H:00,H+1:00] with those fields
  // from the end row; instantaneous temperature/wind/fog at both endpoints.
  function rideInterval(hours,hour){
    var a=hours.find(function(h){return h.hour===hour;});
    var b=hours.find(function(h){return h.hour===hour+1;});
    var point=['temperature_2m','apparent_temperature','wind_speed_10m','weather_code'];
    var accum=['precipitation','precipitation_probability','wind_gusts_10m'];
    if(!a||!b||!point.every(function(k){return Number.isFinite(a[k])&&Number.isFinite(b[k]);})||
      !accum.every(function(k){return Number.isFinite(b[k]);}))return null;
    var code=b.weather_code>=51?b.weather_code:
      a.weather_code===45||a.weather_code===48?Math.max(a.weather_code,b.weather_code):b.weather_code;
    return {hour:hour,temperature_2m:Math.min(a.temperature_2m,b.temperature_2m),
      apparent_temperature:Math.min(a.apparent_temperature,b.apparent_temperature),
      apparent_max:Math.max(a.apparent_temperature,b.apparent_temperature),
      wind_speed_10m:Math.max(a.wind_speed_10m,b.wind_speed_10m),
      precipitation:b.precipitation,precipitation_probability:b.precipitation_probability,
      wind_gusts_10m:b.wind_gusts_10m,weather_code:code};
  }
  function hardRisk(h){
    return h.wind_gusts_10m>=12||h.wind_speed_10m>=8||h.precipitation>=1||h.precipitation_probability>=70||
      h.weather_code>=45||h.apparent_temperature<=-8||h.apparent_max>=38;
  }
  function bestWindow(hours,date,wx,solar){
    if(ALL_STALE||wx===0||!solar)return null;
    var now=bj(new Date()),nowMinute=date===ymd(new Date())?now.getUTCHours()*60+now.getUTCMinutes():0,best=null;
    function comfortable(h){
      return !!h&&!hardRisk(h)&&h.apparent_temperature>=6&&h.apparent_max<=32&&h.precipitation<=.2&&h.precipitation_probability<=45&&h.wind_speed_10m<7&&h.weather_code<=3;
    }
    for(var len=2;len<=4;len++)for(var i=0;i+len<=hours.length;i++){
      var start=hours[i].hour;
      if(start*60<Math.max(solar.rise,nowMinute)||(start+len)*60>solar.set-15)continue;
      var seg=Array.from({length:len},function(_,j){return rideInterval(hours,start+j);});
      if(!seg.every(comfortable))continue;
      var score=seg.reduce(function(a,h){return a+100-Math.abs(h.apparent_temperature-19)*4-h.wind_gusts_10m*2-h.precipitation_probability*.25;},0)/len+len*3;
      if(!best||score>best.score)best={score:score,seg:seg};
    }
    return best;
  }
  function windowHtml(hours,date,wx,aq,solar){
    if(ALL_STALE)return '<b>最佳骑行时间窗</b><p>日预报已过期，请等待更新。</p>';
    if(!solar)return '<b>最佳骑行时间窗</b><p>日出日落数据暂不可用，暂无时间窗建议。</p>';
    if(wx===0)return '<b>最佳骑行时间窗</b><p>当天日尺度存在否决条件，不建议专程骑游。</p>';
    var best=bestWindow(hours,date,wx,solar);
    if(!best)return '<b>最佳骑行时间窗</b><p>暂无连续 2 小时的舒适日间天气，或数据不足。</p>';
    var seg=best.seg, h0=seg[0], h1=seg[seg.length-1], temps=seg.reduce(function(a,h){return a.concat(h.apparent_temperature,h.apparent_max);},[]);
    return '<b>最佳骑行时间窗</b><strong>'+pad2(h0.hour)+':00–'+pad2(h1.hour+1)+':00</strong><p>体感 '+Math.round(Math.min.apply(null,temps))+'～'+Math.round(Math.max.apply(null,temps))+'°C · 阵风 ≤'+Math.round(Math.max.apply(null,seg.map(function(h){return h.wind_gusts_10m;})))+' m/s · 降水概率 ≤'+Math.max.apply(null,seg.map(function(h){return h.precipitation_probability;}))+'%</p><small>区县中心逐小时模型推算；不保证沿途条件。日落 '+timeText(solar.set)+'。'+(aq<0?'空气质量缺数据。':aq>=60?'当天空气质量需额外关注。':'')+'</small>';
  }
  var instantSpeed=18,instantDuration=60,instantTimer=null;
  function instantPlan(hours,date,solar,now,duration,speed,wx){
    var minute=now.getUTCHours()*60+now.getUTCMinutes(),limit=solar?solar.set-15:null;
    var result={minute:minute,limit:limit,available:0,km:0,risk:[],gear:[],level:'unknown'};
    if(!solar||date!==now.toISOString().slice(0,10)||ALL_STALE||wx<0){result.risk.push('当日预报或日出日落不可用');return result;}
    if(minute<solar.rise||minute>=limit){result.level='stop';result.risk.push('当前不在建议的日间骑行时段');result.gear.push('若必须夜骑，使用前白后红灯及反光装备，选择照明道路');return result;}
    if(wx===0){result.risk.push('全天预报存在否决条件，请核实当地情况');}
    var start=Math.floor(minute/60),maxEnd=Math.min(minute+duration,limit),safeEnd=minute,used=[],unknown=false;
    for(var i=start;i*60<maxEnd;i++){
      var h=rideInterval(hours,i);
      if(!h){unknown=true;result.risk.push('逐小时数据不完整');break;}
      if(hardRisk(h)){
        if(h.wind_gusts_10m>=12||h.wind_speed_10m>=8)result.risk.push('强风风险，预计阵风 '+Math.round(h.wind_gusts_10m*3.6)+' km/h');
        if(h.precipitation>=1||h.precipitation_probability>=70||h.weather_code>=51)result.risk.push('降水或恶劣天气风险');
        if(h.weather_code===45||h.weather_code===48)result.risk.push('雾或雾凇风险');
        if(h.apparent_temperature<=-8||h.apparent_max>=38)result.risk.push('极端体感温度');
        break;
      }
      used.push(h);safeEnd=Math.min(maxEnd,(i+1)*60);
      if(safeEnd===maxEnd)break;
    }
    if(!used.length){result.level=unknown?'unknown':'stop';return result;}
    var temp=Math.min.apply(null,used.map(function(h){return h.temperature_2m;})),feel=Math.min.apply(null,used.map(function(h){return h.apparent_temperature;})),gust=Math.max.apply(null,used.map(function(h){return h.wind_gusts_10m;}));
    if(feel<6){result.risk.push('风寒明显，体感约 '+Math.round(feel)+'℃');result.gear.push('速干保暖内层、防风外套、全指手套、护耳与脚部保暖');}
    else if(feel<14)result.gear.push('薄保暖层、防风外套及手套');
    else result.gear.push('按体感分层穿衣、及时补水');
    if(gust>=7)result.risk.push('阵风约 '+Math.round(gust*3.6)+' km/h，避开迎风开阔路段');
    if(used.some(function(h){return h.precipitation>.2||h.precipitation_probability>=45;}))result.risk.push('可能降雨，留意湿滑路面');
    else {
      var previous=hours.find(function(h){return h.hour===start;});
      if(previous&&((Number.isFinite(previous.precipitation)&&previous.precipitation>.2)||
        (Number.isFinite(previous.weather_code)&&previous.weather_code>=51)))result.risk.push('上一小时预报有降水，留意湿滑路面');
    }
    var recent=hours.filter(function(h){return h.hour>=Math.max(0,start-6)&&h.hour<=start;});
    if(temp<=1||recent.some(function(h){return Number.isFinite(h.temperature_2m)&&h.temperature_2m<=0;}))result.risk.push('低温结冰风险（气温推断，非路面实测）');
    result.gear.push('头盔、温水、检查胎压/刹车；携带前后灯，临近日落提前开灯');
    result.available=Math.max(0,safeEnd-minute);
    if(result.available<15||wx===0){result.level='stop';result.available=0;return result;}
    result.km=Math.floor(result.available/60*speed*.9);
    result.level=result.risk.length?'caution':'ok';
    return result;
  }
  function renderInstant(el,hours,date,solar,wx,aq){
    if(!el)return;
    var now=bj(new Date()),r=instantPlan(hours,date,solar,now,instantDuration,instantSpeed,wx);
    var heading=r.level==='ok'?'可安排短骑':r.level==='caution'?'谨慎短骑':r.level==='stop'?'暂不建议出发':'暂无可靠建议';
    var finish=r.available?r.minute+r.available:null;
    var maxReturn=r.limit===null?'—':timeText(r.limit);
    el.querySelector('.instant-result').innerHTML='<div class="instant-heading"><b>即刻骑行</b><span class="instant-status '+r.level+'">'+heading+'</span></div>'+
      '<div class="instant-metrics"><span><b>'+(r.available?r.km+' km':'—')+'</b><small>'+(r.available?r.available+' 分钟 · ':'')+'往返估计</small></span><span><b>'+(finish===null?'—':timeText(finish))+'</b><small>建议结束</small></span><span><b>'+maxReturn+'</b><small>日间最迟结束</small></span></div>'+
      '<p>'+esc(r.risk.length?r.risk.join('；'):'按模型预报未见明显风险，留意沿途路况')+(aq>=60?'；当天空气质量需关注':'')+'</p>'+
      '<small>区县中心模型预报，非实测。日落前预留15分钟；里程为往返估计，含10%余量。</small>';
    el.querySelector('.instant-gear').textContent=r.gear.length?r.gear.join('；'):'天气或日间窗口不足，暂不生成装备建议。';
  }
  function mountInstant(el,hours,date,solar,wx,aq){
    if(!el)return;
    el.innerHTML='<div class="instant-result"></div><details><summary>装备与骑行设置</summary><div class="instant-settings"><label>预计时长 <select aria-label="预计骑行时长" class="instant-duration"><option value="30">30 分钟</option><option value="60">60 分钟</option><option value="90">90 分钟</option><option value="120">120 分钟</option></select></label><label>均速 <select aria-label="预计骑行均速" class="instant-speed"><option value="15">15 km/h</option><option value="18">18 km/h</option><option value="20">20 km/h</option><option value="25">25 km/h</option></select></label></div><p class="instant-gear"></p></details>';
    var dur=el.querySelector('.instant-duration'),spd=el.querySelector('.instant-speed');
    dur.value=instantDuration;spd.value=instantSpeed;
    var observedAt=Date.now();
    function refresh(){if(!el.isConnected||!state.sel){clearInterval(instantTimer);instantTimer=null;return;}if(Date.now()-observedAt>=30*60000){el.querySelector('.instant-result').innerHTML='<b>即刻骑行</b><p>预报缓存已超过30分钟，请重新打开区县详情刷新。</p>';el.querySelector('.instant-gear').textContent='请先刷新预报。';return;}renderInstant(el,hours,date,solar,wx,aq);}
    dur.onchange=function(){instantDuration=+dur.value;refresh();};
    spd.onchange=function(){instantSpeed=+spd.value;refresh();};
    if(instantTimer)clearInterval(instantTimer);
    refresh();instantTimer=setInterval(refresh,60000);
  }
  function loadChart(m, day) {
    var box=document.getElementById('chartbox'), win=document.getElementById('rideWindow'), instant=document.getElementById('instantRide'),token=++chartToken,date=DAYS[day].date;
    function fail(){box.innerHTML='<div class="chart-fail">该日小时数据暂不可用 <button id="chartRetry">重试</button></div>';if(win)win.innerHTML='<b>最佳骑行时间窗</b><p>小时数据不可用，暂无建议。</p>';if(instant)instant.innerHTML='<b>即刻骑行</b><p>小时数据不可用，暂无建议。</p>';var lc=document.getElementById('localCloud');if(lc)lc.textContent='区县云量暂不可用。';var retry=document.getElementById('chartRetry');if(retry)retry.onclick=function(){delete HCACHE[m.a];loadChart(m,day);};}
    ensureHourly(m).then(function(h){
      if(token!==chartToken||state.sel!==m.a||state.day!==day||!box||!box.isConnected)return;
      if(!h){fail();return;}
      var wholeDay=hoursFor(h,date);window.__localCloud={id:m.a,day:day,rows:wholeDay};updateLocalCloud();
      var hours=wholeDay.filter(function(r){return r.hour>=6&&r.hour<=21;});
      if(hours.length!==16||!hours.every(function(r,i){return r.hour===6+i&&Number.isFinite(r.temperature_2m)&&Number.isFinite(r.precipitation); })){fail();return;}
      box.innerHTML=chartSVG(hours);var r=SC[m.a][day],solar=solarMinutes(h,date);
      if(win)win.innerHTML=windowHtml(wholeDay,date,weatherScore(r),r[8],solar);
      if(instant)mountInstant(instant,wholeDay,date,solar,weatherScore(r),r[8]);
    }).catch(function(){if(token===chartToken&&box&&box.isConnected)fail();});
  }
  function chartSVG(hours) {
    var N=hours.length;
    var temps=hours.map(function(h){return h.temperature_2m;}),precs=hours.map(function(h){return h.precipitation;}),labels=hours.map(function(h){return h.hour;});
    var W = 330, H = 142, PL = 10, PR = 12, PT = 14, PB = 40;
    var plotB = H - PB;
    var tmin = Math.min.apply(null, temps), tmax = Math.max.apply(null, temps);
    var lo = Math.min(tmin, 13) - 2, hi = Math.max(tmax, 25) + 2;
    if (hi - lo < 8) { var mid = (hi + lo) / 2; lo = mid - 4; hi = mid + 4; }
    function X(i) { return PL + i * (W - PL - PR) / (N - 1); }
    function Y(t) { return PT + (hi - t) / (hi - lo) * (plotB - PT); }

    var s = [];
    s.push('<svg viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg">');
    s.push('<defs><linearGradient id="gT" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0%" stop-color="#2E7D5C" stop-opacity=".22"/>' +
      '<stop offset="100%" stop-color="#2E7D5C" stop-opacity="0"/></linearGradient></defs>');

    // 舒适区
    if (hi > 13 && lo < 25) {
      var y1 = Y(Math.min(25, hi)), y2 = Y(Math.max(13, lo));
      s.push('<rect x="' + PL + '" y="' + y1 + '" width="' + (W - PL - PR) + '" height="' + (y2 - y1) +
        '" fill="rgba(46,125,92,.075)" rx="3"/>');
      s.push('<text x="' + (W - PR) + '" y="' + (y1 + 11) + '" text-anchor="end" font-size="9" fill="#8B968E" opacity=".9">舒适 13–25°</text>');
    }

    // 面积
    var area = 'M' + X(0) + ',' + plotB;
    for (var i = 0; i < N; i++) area += ' L' + X(i) + ',' + Y(temps[i]);
    area += ' L' + X(N - 1) + ',' + plotB + ' Z';
    s.push('<path d="' + area + '" fill="url(#gT)"/>');

    // 温度线
    var line = '';
    for (var i = 0; i < N; i++) line += (i ? ' L' : 'M') + X(i) + ',' + Y(temps[i]);
    s.push('<path d="' + line + '" fill="none" stroke="#2E7D5C" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>');

    // 最高点标注
    var mi = temps.indexOf(tmax);
    s.push('<circle cx="' + X(mi) + '" cy="' + Y(tmax) + '" r="3.2" fill="#fff" stroke="#2E7D5C" stroke-width="2"/>');
    s.push('<text x="' + X(mi) + '" y="' + (Y(tmax) - 8) + '" text-anchor="middle" font-size="9.5" font-weight="600" fill="#2E7D5C">' + Math.round(tmax) + '°</text>');

    // 降水柱
    var pmax = Math.max(2, Math.max.apply(null, precs));
    for (var i = 0; i < N; i++) {
      if (precs[i] <= 0) continue;
      var hh = Math.max(1.5, precs[i] / pmax * 22);
      s.push('<rect x="' + (X(i) - 4.5) + '" y="' + (plotB + 26 - hh) + '" width="9" height="' + hh +
        '" rx="1.6" fill="rgba(86,132,164,.55)"/>');
    }
    s.push('<line x1="' + PL + '" y1="' + (plotB + 27) + '" x2="' + (W - PR) + '" y2="' + (plotB + 27) + '" stroke="rgba(30,42,36,.12)" stroke-width="1"/>');

    // 刻度
    [0, 6, 12].forEach(function (i) {
      s.push('<text x="' + X(i) + '" y="' + (H - 6) + '" text-anchor="' + (i === 0 ? 'start' : (i === 12 ? 'end' : 'middle')) +
        '" font-size="9" fill="#9AA49C">' + labels[i] + '时</text>');
    });
    s.push('</svg>');
    return s.join('');
  }

  // ---------- 悬停 ----------
  var hoverId = null, tipEl = document.getElementById('tip'), raf = 0, lastEvt = null;
  map.on('mousemove', 'county-fill', function (e) {
    if (!e.features || !e.features.length) return;
    var f = e.features[0];
    var id = f.properties.a;
    if (hoverId !== id) {
      if (hoverId) map.setFeatureState({ source: 'county', id: hoverId }, { hover: false });
      hoverId = id;
      map.setFeatureState({ source: 'county', id: id }, { hover: true });
      map.getCanvas().style.cursor = 'pointer';
    }
    lastEvt = e;
    if (raf) return;
    raf = requestAnimationFrame(function () {
      raf = 0;
      if (!lastEvt) return;
      var m = META[id], r = SC[id] && SC[id][state.day], wx=weatherScore(r);
      if (!m) return;
      tipEl.innerHTML = '<b>' + m.n + '</b><span class="s" style="color:' + TIP_COLORS[bandIdx(wx)] + '">' + (wx<0?'无数据':Math.round(wx)+' · '+BAND_NAMES[bandIdx(wx)]) + '</span>';
      tipEl.style.left = lastEvt.originalEvent.clientX + 'px';
      tipEl.style.top = lastEvt.originalEvent.clientY + 'px';
      tipEl.classList.add('on');
    });
  });
  map.on('mouseleave', 'county-fill', function () {
    if (hoverId) { map.setFeatureState({ source: 'county', id: hoverId }, { hover: false }); hoverId = null; }
    tipEl.classList.remove('on');
    map.getCanvas().style.cursor = '';
  });

  map.on('click', 'county-fill', function (e) {
    if (!e.features || !e.features.length) return;
    select(e.features[0].properties.a, false);
  });
  map.on('click', 'route-star', function (e) {
    if (!e.features || !e.features.length) return;
    select(e.features[0].properties.id, false);
  });
  // 点空白处才关闭；点在区县/路线点上时由上面的图层事件处理
  map.on('click', function (e) {
    var hit = map.queryRenderedFeatures(e.point, { layers: ['county-fill', 'route-star'] });
    if (zjDr && zjDr.classList.contains('on')) closeZJ();
    if (!hit || !hit.length) closeDetail();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    if (zjDr && zjDr.classList.contains('on')) { closeZJ(); return; }
    if (wlEl && wlEl.classList.contains('on')) { closeWish(); return; }
    closeDetail();
  });

  // ---------- 个性签名 ----------
  var signEl = document.getElementById('sign'), SIGN_KEY = 'ride-sign-v1';
  try { signEl.textContent = localStorage.getItem(SIGN_KEY) || ''; } catch (e) {}
  signEl.addEventListener('input', function () {
    try { localStorage.setItem(SIGN_KEY, signEl.textContent.trim()); } catch (e) {}
  });
  signEl.addEventListener('keydown', function (e) {
    if (e.key === 'Enter') { e.preventDefault(); signEl.blur(); }
  });

  // ---------- 骑享浙里合集抽屉 ----------
  var ZJ = [];
  for (var zid in ROUTES.byCounty) {
    var zrs = ROUTES.byCounty[zid];
    for (var zi = 0; zi < zrs.length; zi++) {
      if (zrs[zi].t === 'zj') ZJ.push({ id: zid, name: zrs[zi].name, d: zrs[zi].d });
    }
  }
  ZJ.sort(function (a, b) { return a.id < b.id ? -1 : 1; });

  var zjDr = document.getElementById('zjDr'), zjBody = document.getElementById('zjBody');

  function renderZJ() {
    var uniq = {};
    for (var u = 0; u < ZJ.length; u++) uniq[ZJ[u].name.replace(/（.*?）/, '')] = 1;
    document.getElementById('zjN').textContent = Object.keys(uniq).length;
    var h = '';
    for (var i = 0; i < ZJ.length; i++) {
      var z = ZJ[i], m = META[z.id] || {};
      var k = 'route|' + z.id + '|' + z.name;
      h += '<div class="zj-i" data-id="' + z.id + '">' +
        '<div><div class="n">' + z.name + '</div>' +
        '<div class="m">' + (m.n || '') + ' · ' + shortProv(m.p) + ' · ' + (m.c || '') + ' · ' + fmtDate(z.d) + '</div></div>' +
        '<span class="ic2">' + (DONE[k] ? '<span class="y">✓</span>' : '') +
        (WISH[k] ? '<span class="w">★</span>' : '') + '</span></div>';
    }
    if (ZJ.length > Object.keys(uniq).length) {
      h += '<div class="zj-tip">雁楠公路跨永嘉、乐清两县，按两段分别列出。</div>';
    }
    zjBody.innerHTML = h;
  }
  renderZJ();

  function closeZJ() { zjDr.classList.remove('on'); }
  function openZJ() {
    if (zjDr.classList.contains('on')) { closeZJ(); return; }
    renderZJ();
    zjDr.classList.add('on');
    closeDetail();
  }

  document.getElementById('zjBtn').addEventListener('click', openZJ);
  document.getElementById('zjClose').addEventListener('click', closeZJ);
  zjBody.addEventListener('click', function (e) {
    var it = e.target.closest('.zj-i');
    if (!it) return;
    closeZJ();
    select(it.dataset.id, true);
  });

  // ---------- 区县 / 景点快速搜索 ----------
  var SEARCH = (function buildSearch() {
    var idx = [];
    for (var id in META) {
      if (/0000$/.test(id)) continue;
      var m = META[id];
      var s = shortProv(m.p);
      if (m.c && shortProv(m.c) !== s) s += ' · ' + m.c;
      idx.push({ id: id, n: m.n, sub: s, via: '', text: (m.n + ' ' + m.c + ' ' + shortProv(m.p)).toLowerCase() });
    }
    for (var rid in ROUTES.byCounty) {
      var m2 = META[rid]; if (!m2) continue;
      var rs = ROUTES.byCounty[rid];
      for (var k = 0; k < rs.length; k++) {
        var s2 = shortProv(m2.p);
        if (m2.c && shortProv(m2.c) !== s2) s2 += ' · ' + m2.c;
        idx.push({ id: rid, n: m2.n, sub: s2, via: rs[k].name, text: (rs[k].name + ' ' + m2.n).toLowerCase() });
      }
    }
    return idx;
  })();

  function searchQ(q) {
    q = q.trim().toLowerCase();
    if (!q) return [];
    var out = [];
    for (var i = 0; i < SEARCH.length; i++) {
      var it = SEARCH[i];
      var name = it.n.toLowerCase(), rank = -1;
      if (name === q) rank = 0;
      else if (name.indexOf(q) === 0) rank = 1;
      else if (name.indexOf(q) >= 0) rank = 2;
      else if (it.text.indexOf(q) >= 0) rank = 3;
      if (rank < 0) continue;
      var row = SC[it.id] && SC[it.id][state.day];
      out.push({ it: it, rank: rank, score: weatherScore(row) });
    }
    out.sort(function (a, b) { return a.rank - b.rank || b.score - a.score; });
    var seen = {}, res = [];
    for (var j = 0; j < out.length && res.length < 8; j++) {
      if (seen[out[j].it.id]) continue;
      seen[out[j].it.id] = 1;
      res.push(out[j]);
    }
    return res;
  }

  var qEl = document.getElementById('q'), sugEl = document.getElementById('sug');
  var qList = [], actIdx = 0;

  function renderSug(list, q) {
    if (!q) { sugEl.className = 'sug'; sugEl.innerHTML = ''; return; }
    if (!list.length) {
      sugEl.className = 'sug on';
      sugEl.innerHTML = '<div class="sug-empty">没找到「' + esc(q) + '」，试试区县名或景点名</div>';
      return;
    }
    var html = '';
    for (var i = 0; i < list.length; i++) {
      var it = list[i].it, sc = list[i].score;
      html += '<div class="sitem' + (i === actIdx ? ' act' : '') + '" data-id="' + it.id + '">' +
        (sc >= 0 ? '<span class="dot" style="background:' + MAP_COLORS[bandIdx(sc)] + '"></span>' : '') +
        '<span class="sn">' + it.n + '</span>' +
        (it.via ? '<span class="via">' + it.via + '</span>' : '') +
        '<span class="sc">' + it.sub + (sc >= 0 ? ' · ' + sc : '') + '</span></div>';
    }
    sugEl.className = 'sug on';
    sugEl.innerHTML = html;
  }

  function pick(it) {
    qEl.value = it.n;
    sugEl.className = 'sug';
    qEl.blur();
    select(it.id, true);
  }

  qEl.addEventListener('input', function () {
    actIdx = 0;
    qList = searchQ(qEl.value);
    renderSug(qList, qEl.value);
  });
  qEl.addEventListener('focus', function () {
    if (qEl.value.trim()) { qList = searchQ(qEl.value); actIdx = 0; renderSug(qList, qEl.value); }
  });
  qEl.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { sugEl.className = 'sug'; qEl.blur(); e.stopPropagation(); return; }
    if (!qList.length) return;
    if (e.key === 'ArrowDown') { actIdx = (actIdx + 1) % qList.length; renderSug(qList, qEl.value); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { actIdx = (actIdx - 1 + qList.length) % qList.length; renderSug(qList, qEl.value); e.preventDefault(); }
    else if (e.key === 'Enter') { pick(qList[actIdx].it); e.preventDefault(); }
  });
  sugEl.addEventListener('mousedown', function (e) { e.preventDefault(); });
  sugEl.addEventListener('click', function (e) {
    var row = e.target.closest('.sitem');
    if (!row) return;
    for (var i = 0; i < qList.length; i++) {
      if (qList[i].it.id === row.dataset.id) { pick(qList[i].it); break; }
    }
  });
  document.addEventListener('click', function (e) {
    if (!e.target.closest('.search')) sugEl.className = 'sug';
  });

  // ---------- 播报模式（?broadcast=1） ----------
  var BD = { on: /[?&]broadcast=(1|manual)/.test(location.search), manual: /[?&]broadcast=manual/.test(location.search), noCap: /[?&]nocap=1/.test(location.search), delay: +(location.search.match(/[?&]delay=(\d+)/) || [0, 0])[1] || 0, scenes: [], i: 0, timer: null, run: true };

  function bdScan(day) {
    var cntProv = {}, good = 0, great = 0, bad = 0, rows = [];
    for (var id in SC) {
      if (/0000$/.test(id)) continue;
      var m = META[id]; if (!m) continue;
      var r = SC[id][day], s=weatherScore(r); if(s<0)continue;
      rows.push({ id: id, m: m, r: r, wx:s });
      if (s >= 80) great++;
      if (s >= 68) { good++; var p = shortProv(m.p); cntProv[p] = (cntProv[p] || 0) + 1; }
      if (s < 40) bad++;
    }
    rows.sort(function (a, b) { return b.wx - a.wx; });
    var prov = Object.keys(cntProv).map(function (p) { return { p: p, n: cntProv[p] }; })
      .sort(function (a, b) { return b.n - a.n; });
    return { rows: rows, good: good, great: great, bad: bad, prov: prov };
  }

  function bdBounds(rows, n) {
    var a = rows.slice(0, n || 6), minx = 1e9, maxx = -1e9, miny = 1e9, maxy = -1e9;
    a.forEach(function (o) {
      minx = Math.min(minx, o.m.x); maxx = Math.max(maxx, o.m.x);
      miny = Math.min(miny, o.m.y); maxy = Math.max(maxy, o.m.y);
    });
    return [[minx - 0.8, miny - 0.6], [maxx + 0.8, maxy + 0.6]];
  }

  function bdSelect(id) {
    if (state.sel) map.setFeatureState({ source: 'county', id: state.sel }, { sel: false });
    state.sel = id || null;
    if (id) map.setFeatureState({ source: 'county', id: id }, { sel: true });
  }

  function bdBuild() {
    var d0 = START, d1 = Math.min(START + 1, DAYS.length - 1);
    var A = bdScan(d0), B = bdScan(d1), out = [];
    var ds = DAYS[d0].date.split('-');
    var BDPAD = { top: 70, bottom: BD.noCap ? 70 : 210, left: 70, right: 70 };

    out.push({
      cap: '预报日期 ' + ds[1] + ' 月 ' + ds[2] + ' 日，' + DAYS[d0].label + '。全国 2800 多个区县里，有 <b>' + A.good + '</b> 个适合骑游，其中极佳 ' + A.great + ' 个',
      dur: 7500,
      run: function () {
        state.day = d0; onDayChange();
        map.fitBounds([[73.2, 17.6], [135.4, 53.9]], { padding: BDPAD, duration: 1800 });
      }
    });

    if (A.prov.length) {
      var top = A.prov.slice(0, 4).map(function (x) { return x.p + ' ' + x.n + ' 个'; }).join('、');
      var p0 = A.prov[0].p;
      var rowsP = A.rows.filter(function (o) { return shortProv(o.m.p) === p0; });
      out.push({
        cap: '最适宜的区域集中在 ' + top,
        dur: 7500,
        run: function () { map.fitBounds(bdBounds(rowsP, 6), { padding: BDPAD, duration: 2200 }); }
      });
      if (rowsP.length) {
        var names = rowsP.slice(0, 5).map(function (o) { return o.m.n; }).join('、');
        var topRow = rowsP[0];
        out.push({
          cap: names + ' 等地适宜度达到 <b>' + Math.round(topRow.wx) + '</b> 分，体感约 ' + Math.round(topRow.r[3]) + '°，阵风 ' + Math.round(topRow.r[4]) + ' 米每秒',
          dur: 8500,
          run: function () {
            map.flyTo({ center: [topRow.m.x, topRow.m.y], zoom: 6.2, duration: 2000, padding: BDPAD });
            bdSelect(topRow.id);
          }
        });
      }
    }

    out.push({
      cap: '全国有 ' + A.bad + ' 个区县天气评分低于 40，请综合关注风雨和温度',
      dur: 7500,
      run: function () {
        bdSelect(null);
        map.fitBounds([[73.2, 17.6], [135.4, 53.9]], { padding: BDPAD, duration: 1800 });
      }
    });

    if (d1 !== d0) {
      var p1 = B.prov.slice(0, 3).map(function (x) { return x.p + ' ' + x.n + ' 个'; }).join('、');
      var rowsB = B.rows.filter(function (o) { return shortProv(o.m.p) === (B.prov[0] ? B.prov[0].p : ''); });
      out.push({
        cap: '明天，适宜区县 <b>' + B.good + '</b> 个，' + p1,
        dur: 7500,
        run: function () {
          state.day = d1; onDayChange();
          if (rowsB.length) map.fitBounds(bdBounds(rowsB, 6), { padding: BDPAD, duration: 2200 });
        }
      });
    }

    out.push({
      cap: '打开赤墀路书，输入县名，就能查到你家门口的骑游天气',
      dur: 7000,
      run: function () { map.fitBounds([[73.2, 17.6], [135.4, 53.9]], { padding: BDPAD, duration: 1600 }); }
    });

    return out;
  }

  function bdShow() {
    var sc = BD.scenes[BD.i];
    if (!sc) return;
    BD.started = true;
    BD.startedAt = Date.now();
    var cap = document.getElementById('bdCap');
    cap.innerHTML = sc.cap;
    cap.classList.add('on');
    sc.run();
    clearTimeout(BD.timer);
    BD.timer = setTimeout(function () {
      if (!BD.run || BD.manual) return;
      if (BD.i + 1 < BD.scenes.length) { BD.i++; bdShow(); }
    }, sc.dur);
  }

  function bdTagText() {
    return '指数由赤墀路书基于 Open-Meteo 公开预报计算，仅供参考 · ' +
      (BD.manual ? '→ / N 下一幕 · ' : '空格暂停 · ') +
      (BD.noCap ? 'C 显示报幕' : 'C 隐藏报幕') + ' · R 重播 · Esc 退出';
  }

  function bdSetNoCap(on) {
    BD.noCap = !!on;
    document.body.classList.toggle('bd-nocap', BD.noCap);
    var tagEl = document.querySelector('.bd-tag');
    if (tagEl) tagEl.textContent = bdTagText();
  }

  // 可选功能：在播报模式下点「导出视频」，浏览器录制当前画面并下载 mp4/webm
  function bdExport() {
    if (BD.recording) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia || typeof MediaRecorder === 'undefined') {
      alert('当前浏览器不支持导出视频，请用 Chrome 或 Edge 打开');
      return;
    }
    navigator.mediaDevices.getDisplayMedia({ video: { displaySurface: 'browser' }, audio: false }).then(function (stream) {
      var mime = MediaRecorder.isTypeSupported('video/mp4;codecs=avc3') ? 'video/mp4;codecs=avc3'
        : MediaRecorder.isTypeSupported('video/mp4;codecs=avc1') ? 'video/mp4;codecs=avc1'
        : (MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm');
      var mr;
      try {
        mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 10 * 1024 * 1024 });
      } catch (err) {
        alert('无法开始录制：' + err.message);
        stream.getTracks().forEach(function (t) { t.stop(); });
        return;
      }
      var chunks = [];
      mr.ondataavailable = function (e) { if (e.data && e.data.size) chunks.push(e.data); };
      mr.onstop = function () {
        stream.getTracks().forEach(function (t) { t.stop(); });
        var isMp4 = mime.indexOf('mp4') >= 0;
        var blob = new Blob(chunks, { type: isMp4 ? 'video/mp4' : 'video/webm' });
        var a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = '赤墀路书-播报-' + ymd(new Date()) + (isMp4 ? '.mp4' : '.webm');
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
        BD.recording = false;
        document.body.classList.remove('bd-recording');
        var b = document.getElementById('bdRec');
        if (b) { b.classList.remove('on'); b.textContent = '● 导出视频'; }
        var tg = document.querySelector('.bd-tag');
        if (tg) tg.textContent = bdTagText();
      };
      BD.recording = true;
      BD.recorder = mr;
      document.body.classList.add('bd-recording');
      var recBtn = document.getElementById('bdRec');
      if (recBtn) { recBtn.classList.add('on'); recBtn.textContent = '● 录制中…'; }
      var tg = document.querySelector('.bd-tag');
      if (tg) tg.textContent = '指数由赤墀路书基于 Open-Meteo 公开预报计算，仅供参考，不构成气象预报';
      // 从第 1 幕重新开始
      clearTimeout(BD.timer);
      BD.i = 0;
      BD.run = true;
      bdShow();
      mr.start(1000);
      var started = Date.now(), lastAt = null;
      var iv = setInterval(function () {
        if (!BD.recording) { clearInterval(iv); return; }
        if (BD.i === BD.scenes.length - 1) { if (lastAt === null) lastAt = Date.now(); }
        var done = lastAt !== null && Date.now() - lastAt > BD.scenes[BD.i].dur + 500;
        if (done || Date.now() - started > 90000) {
          clearInterval(iv);
          if (mr.state !== 'inactive') mr.stop();
        }
      }, 200);
    }).catch(function (err) {
      if (err && err.name !== 'NotAllowedError' && err.name !== 'AbortError') console.warn(err);
    });
  }

  function bdStart() {
    document.body.classList.add('bd-on');
    bdSetNoCap(BD.noCap);
    var recBtn0 = document.getElementById('bdRec');
    if (recBtn0) recBtn0.addEventListener('click', bdExport);
    var ds = DAYS[START].date.split('-');
    document.getElementById('bdDate').textContent = ds[1] + '月' + ds[2] + '日 ' + DAYS[START].label;
    BD.scenes = bdBuild();
    BD.i = 0;
    BD.run = true;
    window.__bd = BD;
    if (BD.delay > 0) {
      BD.timer = setTimeout(function () { if (BD.run && BD.i === 0) bdShow(); }, BD.delay);
    } else {
      bdShow();
    }
    window.addEventListener('keydown', function (e) {
      if (!BD.on) return;
      if (e.key === ' ') {
        e.preventDefault();
        BD.run = !BD.run;
        if (BD.run) bdShow(); else clearTimeout(BD.timer);
      } else if (e.key === 'r' || e.key === 'R') {
        clearTimeout(BD.timer); BD.i = 0; BD.run = true; bdShow();
      } else if (e.key === 'ArrowRight' || e.key === 'n' || e.key === 'N') {
        if (BD.manual && BD.i + 1 < BD.scenes.length) { BD.i++; BD.run = true; bdShow(); }
      } else if (e.key === 'c' || e.key === 'C') {
        bdSetNoCap(!BD.noCap);
      } else if (e.key === 'Escape') {
        if (BD.recording && BD.recorder && BD.recorder.state !== 'inactive') { BD.recorder.stop(); return; }
        BD.on = false; BD.run = false; clearTimeout(BD.timer);
        document.body.classList.remove('bd-on');
        bdSelect(null);
      }
    });
  }

  // ---------- 分享 / 清单备份 / 手机抽屉 ----------
  document.getElementById('shareBtn').addEventListener('click',function(){
    var u=new URL(location.href);u.search='';u.searchParams.set('v','1.205');u.searchParams.set('day',DAYS[state.day].date);
    if(state.sel)u.searchParams.set('county',state.sel);
    if(state.origin){u.searchParams.set('origin',state.origin.name);u.searchParams.set('radius',state.radius);}
    if(state.filterRoute)u.searchParams.set('routes','1');
    var b=this.querySelector('span');
    if(navigator.clipboard&&navigator.clipboard.writeText)navigator.clipboard.writeText(u.href).then(function(){b.textContent='已复制';setTimeout(function(){b.textContent='分享';},1700);}).catch(function(){window.prompt('复制这个链接',u.href);});
    else window.prompt('复制这个链接',u.href);
  });
  document.getElementById('backupBtn').addEventListener('click',function(){
    var a=document.createElement('a'),blob=new Blob([JSON.stringify({version:1,wish:WISH,done:DONE,links:LINKS},null,2)],{type:'application/json'}),u=URL.createObjectURL(blob);
    a.href=u;a.download='赤墀路书-清单备份-'+TODAY+'.json';a.click();setTimeout(function(){URL.revokeObjectURL(u);},2000);
  });
  var handle=document.getElementById('sheetHandle'), panel=document.querySelector('.panel'), levels=['peek','mid','full'], level=1, startY=null;
  function setSheet(n){level=Math.max(0,Math.min(2,n));panel.dataset.sheet=levels[level];handle.setAttribute('aria-label','地图面板：'+['收起','半屏','展开'][level]+'，点击切换');if(isMobile()&&!isLandscapePhone()&&map.getLayer('county-fill'))scheduleMapFit();}
  handle.addEventListener('click',function(){if(handle.dataset.dragged==='1'){handle.dataset.dragged='0';return;}setSheet((level+1)%3);});
  handle.addEventListener('pointerdown',function(e){startY=e.clientY;handle.dataset.dragged='0';if(handle.setPointerCapture)handle.setPointerCapture(e.pointerId);});
  handle.addEventListener('pointerup',function(e){if(startY==null)return;var dy=e.clientY-startY;startY=null;if(Math.abs(dy)>30){handle.dataset.dragged='1';setSheet(level+(dy<0?1:-1));}});
  handle.addEventListener('pointercancel',function(){startY=null;});setSheet(isMobile()&&!isLandscapePhone()&&window.innerHeight<640?0:1);
  document.getElementById('filterBox').open=false;
  document.getElementById('weekendBox').open=!isMobile()&&!isLandscapePhone()&&window.innerHeight>=800;
  var from=shareParams.get('origin');if(from){state.origin=resolveCity(from);if(state.origin){locInput.value=state.origin.name;var rad=+shareParams.get('radius');if([0,100,200,400].indexOf(rad)>=0)state.radius=rad;document.getElementById('radius').value=state.radius;}}
  if(shareParams.get('routes')==='1'){state.filterRoute=true;chipRoute.classList.add('on');chipRoute.setAttribute('aria-pressed','true');}
  // ---------- ver1.205: unified cloud timeline, colored imagery, double-buffer fades ----------
  var LAYER={mode:'score',kind:null,hour:12,obs:[],timeline:[],idx:0,seq:0,serial:0,front:null,pending:null,
    playing:false,playTimer:null,playLimit:0,cache:null,priorSheet:1,syncing:false};
  var GIBS='https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/';
  var SAT={id:'Himawari_AHI_Band13_Clean_Infrared',matrix:'GoogleMapsCompatible_Level6',max:6};
  var cloudGrid=(S.cloud&&S.cloud.dates&&S.cloud.cover)?S.cloud:window.RIDE_CLOUD;
  if(window.RIDE_CLOUD&&cloudGrid&&window.RIDE_CLOUD.generated>cloudGrid.generated)cloudGrid=window.RIDE_CLOUD;
  var lbar=document.getElementById('layerBar'),controls=document.getElementById('cloudControls'),slider=document.getElementById('cloudTime'),
      status=document.getElementById('cloudStatus'),play=document.getElementById('cloudPlay'),kindLabel=document.getElementById('cloudKind'),
      timeLabel=document.getElementById('cloudTimeLabel'),sourceLabel=document.getElementById('cloudSource');
  var ramp=[[0,20,36,75],[.25,38,80,156],[.50,23,156,181],[.73,47,191,140],[.88,238,196,66],[1,245,122,46]];
  function colorAt(v){
    v=Math.max(0,Math.min(1,v));
    for(var j=1;j<ramp.length;j++)if(v<=ramp[j][0]){var a=ramp[j-1],b=ramp[j],f=(v-a[0])/(b[0]-a[0]);return [Math.round(a[1]+(b[1]-a[1])*f),Math.round(a[2]+(b[2]-a[2])*f),Math.round(a[3]+(b[3]-a[3])*f)];}
    return ramp[ramp.length-1].slice(1);
  }
  var LUT=Array.from({length:256},function(_,i){return colorAt(i/255);});
  // Colorize the actual grayscale observation, preserving transparent pixels.
  // This maps relative image brightness, NOT precipitation intensity or cloud fraction.
  var tileCache=new Map(),MAX_TILES=160;
  maplibregl.addProtocol('bikecloud',async function(params,controller){
    var url=params.url.replace(/^bikecloud:\/\//,'https://');
    if(!url.startsWith(GIBS+SAT.id+'/default/'))throw Error('Invalid cloud tile');
    if(tileCache.has(url)){var hit=tileCache.get(url);tileCache.delete(url);tileCache.set(url,hit);return {data:hit.slice(0)};}
    var response=await fetch(url,{signal:controller.signal});if(!response.ok)throw Error('Satellite tile HTTP '+response.status);
    var blob=await response.blob(),bmp;
    if(typeof createImageBitmap==='function')bmp=await createImageBitmap(blob);
    else bmp=await new Promise(function(resolve,reject){var img=new Image(),object=URL.createObjectURL(blob);img.onload=function(){URL.revokeObjectURL(object);resolve(img);};img.onerror=function(){URL.revokeObjectURL(object);reject(Error('Image decode'));};img.src=object;});
    var cv=document.createElement('canvas');cv.width=bmp.width;cv.height=bmp.height;
    var ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(bmp,0,0);if(bmp.close)bmp.close();
    var id=ctx.getImageData(0,0,cv.width,cv.height),d=id.data;
    for(var i=0;i<d.length;i+=4){if(!d[i+3])continue;var c=LUT[Math.round((d[i]+d[i+1]+d[i+2])/3)];d[i]=c[0];d[i+1]=c[1];d[i+2]=c[2];}
    ctx.putImageData(id,0,0);if(controller.signal.aborted)throw new DOMException('Aborted','AbortError');
    var out=await new Promise(function(resolve,reject){cv.toBlob(function(x){x?resolve(x):reject(Error('PNG encode'));},'image/png');});
    var buffer=await out.arrayBuffer();if(!controller.signal.aborted){tileCache.set(url,buffer);if(tileCache.size>MAX_TILES)tileCache.delete(tileCache.keys().next().value);}
    return {data:buffer.slice(0)};
  });
  function layerBJ(iso){var d=new Date(iso);return isNaN(d.getTime())?'时间未知':new Date(d.getTime()+8*3600000).toISOString().slice(0,16).replace('T',' ');}
  function rangeVal(){return Math.min(LAYER.timeline.length-1,Math.max(0,+slider.value));}
  function stopCloud(){LAYER.playing=false;if(LAYER.playTimer)clearTimeout(LAYER.playTimer);LAYER.playTimer=null;play.textContent='▶';play.setAttribute('aria-pressed','false');}
  function removeCloudLayer(id){if(!id)return;if(map.getLayer(id))map.removeLayer(id);if(map.getSource(id))map.removeSource(id);}
  function cancelPending(){var p=LAYER.pending;if(!p)return;LAYER.pending=null;p.cleanup();removeCloudLayer(p.id);}
  function clearCloud(){cancelPending();if(LAYER.front){removeCloudLayer(LAYER.front.id);LAYER.front=null;}map.getStyle().layers.filter(function(l){return l.id.indexOf('cloud-frame-')===0;}).forEach(function(l){removeCloudLayer(l.id);});LAYER.kind=null;}
  function initCloudLayer(){/* raster layers are created lazily, one current and one loading. */}
  function layerSet(mode){
    if(!map.getLayer('county-fill')||BD.on||mode===LAYER.mode)return;
    if(isMobile()&&!isLandscapePhone()){
      if(mode==='cloud'){LAYER.priorSheet=level;setSheet(0);}
      else setSheet(LAYER.priorSheet);
    }
    LAYER.seq++;stopCloud();clearCloud();LAYER.mode=mode;
    document.body.dataset.cloudMode=mode;
    lbar.querySelectorAll('[data-layer]').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.layer===mode));});
    controls.hidden=mode!=='cloud';
    map.setPaintProperty('county-fill','fill-opacity',mode==='score'?.98:.10);
    map.setPaintProperty('county-line','line-opacity',mode==='score'?1:.35);
    map.setPaintProperty('prov-line','line-opacity',mode==='score'?1:.80);
    // Remove legacy gray background without altering the score-map palette.
    map.setPaintProperty('bg','background-color',mode==='score'?'#e6ecea':'#152944');
    if(isMobile()&&!isLandscapePhone()&&map.getZoom()<4.5){
      // Wait for the sheet transition and cloud panel to occupy their new geometry.
      scheduleMapFit();
    }
    if(mode==='cloud'){
      buildTimeline();
      var prefer=DAYS[state.day].date!==TODAY;
      if(prefer)chooseDate(DAYS[state.day].date,LAYER.hour);
      refreshObs(false,!prefer);
    }
  }
  function parseDomains(xml,start,end){
    var doc=new DOMParser().parseFromString(xml,'application/xml');if(doc.getElementsByTagName('parsererror').length)throw Error('Invalid time index');
    var all=[];Array.from(doc.getElementsByTagName('Domain')).forEach(function(node){node.textContent.trim().split(',').forEach(function(seg){
      var x=seg.trim().split('/'),a=Date.parse(x[0]),b=x.length>1?Date.parse(x[1]):a;
      if(!Number.isFinite(a)||!Number.isFinite(b)||a>b)return;var m=x[2]&&x[2].match(/^PT(\d+)M$/),step=m?+m[1]*60000:600000;
      if(step<=0)return;for(var t=a+Math.max(0,Math.ceil((start-a)/step))*step;t<=Math.min(end,b);t+=step)all.push(new Date(t).toISOString().replace('.000',''));
    });});return Array.from(new Set(all)).sort().slice(-13);
  }
  function buildTimeline(){
    var previous=LAYER.timeline[LAYER.idx], now=Math.floor(Date.now()/3600000)*3600000,latest=LAYER.obs.length?Date.parse(LAYER.obs[LAYER.obs.length-1]):-Infinity;
    var frames=LAYER.obs.map(function(iso){return {key:'s'+iso,kind:'sat',ts:iso,t:Date.parse(iso)};});
    if(cloudGrid&&cloudGrid.dates&&cloudGrid.cover)cloudGrid.dates.forEach(function(date,d){
      for(var h=0;h<24;h++){var iso=date+'T'+pad2(h)+':00:00+08:00',t=Date.parse(iso);
        if(t>=now&&t>latest)frames.push({key:'f'+date+'-'+h,kind:'forecast',t:t,ts:iso,date:date,hour:h,index:d*24+h});
      }
    });
    LAYER.timeline=frames;var same=previous?frames.findIndex(function(e){return e.key===previous.key;}):-1;
    LAYER.idx=same>=0?same:Math.max(0,LAYER.obs.length-1);
    slider.max=String(Math.max(0,frames.length-1));slider.value=String(LAYER.idx);slider.disabled=!frames.length;
    var boundary=frames.length>1?100*Math.max(0,LAYER.obs.length-1)/(frames.length-1):0;
    slider.style.setProperty('--obs-end',boundary+'%');
    play.disabled=frames.length<2;
  }
  function refreshObs(force,preferLatest){
    stopCloud();var seq=++LAYER.seq,cache=LAYER.cache;
    function apply(frames){
      if(seq!==LAYER.seq||LAYER.mode!=='cloud')return;
      LAYER.obs=frames;buildTimeline();
      if(preferLatest||!LAYER.front&&!LAYER.pending){
        var idx=frames.length?frames.length-1:0;
        if(LAYER.timeline.length)chooseFrame(idx);
        else status.textContent='暂无可用卫星与预报云量时刻。';
      }
    }
    if(!force&&cache&&Date.now()-cache.at<5*60000){apply(cache.frames);return;}
    if(preferLatest&&!LAYER.front)status.textContent='正在获取最近的卫星观测时刻…';
    var end=Date.now(),start=end-3*3600000;
    var fmt=function(t){return new Date(Math.floor(t/600000)*600000).toISOString().replace('.000','');};
    var url=GIBS+'1.0.0/'+SAT.id+'/default/'+SAT.matrix+'/all/'+fmt(start)+'--'+fmt(end)+'.xml';
    fetch(url).then(function(r){if(!r.ok)throw Error('HTTP '+r.status);return r.text();}).then(function(text){
      var frames=parseDomains(text,start,end);if(!frames.length)throw Error('No recent imagery');
      LAYER.cache={at:Date.now(),frames:frames};apply(frames);
    }).catch(function(){if(seq!==LAYER.seq||LAYER.mode!=='cloud')return;
      if(cache&&cache.frames.length)apply(cache.frames);
      else{LAYER.obs=[];buildTimeline();if(LAYER.timeline.length&&(preferLatest||!LAYER.front&&!LAYER.pending))chooseFrame(0);
        status.textContent='实况暂不可用；仍可查看未来预报，稍后点击「实况」重试。';}
    });
  }
  function chooseDate(date,hour){
    var want=Date.parse(date+'T'+pad2(hour)+':00:00+08:00'),best=-1,delta=Infinity;
    LAYER.timeline.forEach(function(e,i){if(e.kind==='forecast'&&e.date===date&&Math.abs(e.t-want)<delta){best=i;delta=Math.abs(e.t-want);}});
    if(best>=0){chooseFrame(best);return;}
    if(date===TODAY&&LAYER.obs.length)chooseFrame(LAYER.obs.length-1);
    else status.textContent='该日期暂未取得云量预报。';
  }
  function cloudDayChanged(){
    if(LAYER.mode==='cloud'&&!LAYER.syncing){stopCloud();chooseDate(DAYS[state.day].date,LAYER.hour);}
  }
  function updateLabel(e){
    if(!e)return;
    kindLabel.textContent=e.kind==='sat'?'实况':'预报';
    kindLabel.dataset.kind=e.kind;timeLabel.textContent=layerBJ(e.ts);
    document.getElementById('cloudLow').textContent=e.kind==='sat'?'相对暗':'少云 0%';
    document.getElementById('cloudHigh').textContent=e.kind==='sat'?'相对亮':'阴云 100%';
    sourceLabel.innerHTML=e.kind==='sat'?'Himawari-9 红外亮度伪彩 · 非降水/云量 · <a href="https://nasa-gibs.github.io/gibs-api-docs/" target="_blank" rel="noopener">NASA GIBS</a> / JMA':'Open-Meteo 2°网格平滑显示 · 非实拍 · 区县详情另有云量';
  }
  function displayMeta(e){
    updateLabel(e);LAYER.kind=e.kind;
    if(e.kind==='forecast'){
      LAYER.hour=e.hour;
      var d=DAYS.findIndex(function(x){return x.date===e.date;});
      if(d>=0&&d!==state.day){LAYER.syncing=true;state.day=d;onDayChange();LAYER.syncing=false;}
      updateLocalCloud();
    }else {
      var today=DAYS.findIndex(function(x){return x.date===TODAY;});
      if(today>=0&&today!==state.day){LAYER.syncing=true;state.day=today;onDayChange();LAYER.syncing=false;}
    }
  }
  function statusFor(e,partial){
    if(e.kind==='sat')return '实况观测 '+Math.max(0,Math.round((Date.now()-e.t)/60000))+' 分钟前'+(partial?' · 部分图块不可用':'');
    var valid=e.valid==null?'-':e.valid;
    return '生成 '+layerBJ(cloudGrid.generated)+' · '+valid+'/'+cloudGrid.cover.length+' 网格有效'+(cloudGrid.generated.slice(0,10)<TODAY?' · 非今日更新':'')+' · 插值仅作视觉平滑';
  }
  function rasterForForecast(e){
    var rows=cloudGrid.lats,cols=cloudGrid.lons,step=cloudGrid.step,west=cols[0]-step/2,east=cols[cols.length-1]+step/2,
      south=rows[0]-step/2,north=rows[rows.length-1]+step/2;
    var vals=cloudGrid.cover.map(function(series){var v=(series||'')[e.index];return v==='A'?100:/^[0-9]$/.test(v||'')?+v*10:-1;});
    e.valid=vals.filter(function(v){return v>=0;}).length;
    var cv=document.createElement('canvas');cv.width=384;cv.height=256;var ctx=cv.getContext('2d'),img=ctx.createImageData(cv.width,cv.height),a=img.data,nx=cols.length,ny=rows.length;
    function merc(lat){return Math.log(Math.tan(Math.PI/4+lat*Math.PI/360));}
    var mn=merc(north),ms=merc(south);
    for(var y=0;y<cv.height;y++){
      var my=mn+(ms-mn)*(y+.5)/cv.height,lat=(2*Math.atan(Math.exp(my))-Math.PI/2)*180/Math.PI;
      var yy=Math.max(0,Math.min(ny-1,(lat-rows[0])/step)),y0=Math.floor(yy),y1=Math.min(ny-1,y0+1),fy=yy-y0;
      for(var x=0;x<cv.width;x++){
        var lon=west+(east-west)*(x+.5)/cv.width,xx=Math.max(0,Math.min(nx-1,(lon-cols[0])/step)),x0=Math.floor(xx),x1=Math.min(nx-1,x0+1),fx=xx-x0;
        var v00=vals[y0*nx+x0],v01=vals[y0*nx+x1],v10=vals[y1*nx+x0],v11=vals[y1*nx+x1],i=(y*cv.width+x)*4;
        if([v00,v01,v10,v11].some(function(v){return v<0;})){a[i]=a[i+1]=a[i+2]=0;a[i+3]=0;continue;}
        var v=(v00*(1-fx)+v01*fx)*(1-fy)+(v10*(1-fx)+v11*fx)*fy,c=LUT[Math.round(v*2.55)];
        a[i]=c[0];a[i+1]=c[1];a[i+2]=c[2];a[i+3]=255;
      }
    }
    ctx.putImageData(img,0,0);
    return {type:'image',url:cv.toDataURL('image/png'),coordinates:[[west,north],[east,north],[east,south],[west,south]]};
  }
  function sourceFor(e){
    if(e.kind==='forecast')return rasterForForecast(e);
    var tile=(GIBS+SAT.id+'/default/'+e.ts+'/'+SAT.matrix+'/{z}/{y}/{x}.png').replace('https://','bikecloud://');
    return {type:'raster',tiles:[tile],tileSize:256,minzoom:0,maxzoom:SAT.max,bounds:[55,-20,155,65],attribution:'NASA GIBS / JMA Himawari-9 (false color by Bikemap)'};
  }
  function scheduleAdvance(){
    if(!LAYER.playing)return;
    clearTimeout(LAYER.playTimer);
    LAYER.playTimer=setTimeout(function(){
      if(!LAYER.playing||LAYER.mode!=='cloud')return;
      if(LAYER.idx>=LAYER.timeline.length-1||LAYER.playLimit<=0){stopCloud();return;}
      LAYER.playLimit--;chooseFrame(LAYER.idx+1);
    },1000);
  }
  function chooseFrame(i){
    if(LAYER.mode!=='cloud'||!LAYER.timeline[i])return;
    LAYER.idx=i;slider.value=String(i);var e=LAYER.timeline[i];
    if(LAYER.front&&LAYER.front.entry.key===e.key){cancelPending();displayMeta(e);status.textContent=statusFor(e,false);scheduleAdvance();return;}
    cancelPending();var id='cloud-frame-'+(++LAYER.serial),source=sourceFor(e),old=LAYER.front;
    // Layer remains barely visible while tiles load. The front is never cleared.
    // Keep the displayed timestamp attached to the on-screen frame until the replacement is ready.
    if(!old)updateLabel(e);
    status.textContent='正在预加载 '+layerBJ(e.ts)+' '+(e.kind==='sat'?'实况':'预报')+'…'+(old?'（保留当前帧）':'');
    map.addSource(id,source);
    map.addLayer({id:id,type:'raster',source:id,paint:{'raster-opacity':.01,'raster-opacity-transition':{duration:520,delay:0},'raster-fade-duration':0}},'county-line');
    var timeout,checkTimer,errors=0,loaded=0,done=false;
    function cleanup(){clearTimeout(timeout);clearTimeout(checkTimer);map.off('sourcedata',onData);map.off('error',onError);map.off('idle',onIdle);}
    function failure(){
      if(done||!LAYER.pending||LAYER.pending.id!==id)return;
      done=true;cleanup();removeCloudLayer(id);LAYER.pending=null;stopCloud();
      if(old){var oldIndex=LAYER.timeline.findIndex(function(x){return x.key===old.entry.key;});if(oldIndex>=0){LAYER.idx=oldIndex;slider.value=String(oldIndex);}displayMeta(old.entry);}
      status.textContent='该时刻图像暂不可用'+(old?'；保留上一帧':'')+'。请重试。';
    }
    function ready(){
      if(done||!LAYER.pending||LAYER.pending.id!==id||LAYER.mode!=='cloud')return;
      if(!map.getSource(id)||!map.isSourceLoaded(id))return;
      if(errors&&!loaded&&e.kind==='sat'){failure();return;}
      done=true;cleanup();LAYER.pending=null;LAYER.front={id:id,entry:e};
      map.setPaintProperty(id,'raster-opacity',.96);
      if(old&&map.getLayer(old.id)){map.setPaintProperty(old.id,'raster-opacity',0);setTimeout(function(){removeCloudLayer(old.id);},580);}
      displayMeta(e);status.textContent=statusFor(e,errors>0);scheduleAdvance();
    }
    function check(){clearTimeout(checkTimer);checkTimer=setTimeout(ready,170);}
    function onData(ev){if(ev.sourceId===id){if(ev.sourceDataType==='content')loaded++;check();}}
    function onError(ev){if(ev.sourceId===id){errors++;check();}}
    function onIdle(){check();}
    LAYER.pending={id:id,cleanup:cleanup};map.on('sourcedata',onData);map.on('error',onError);map.on('idle',onIdle);
    timeout=setTimeout(failure,15000);check();
  }
  lbar.addEventListener('click',function(e){var b=e.target.closest('[data-layer]');if(b)layerSet(b.dataset.layer);});
  document.getElementById('cloudLatest').addEventListener('click',function(){refreshObs(true,true);});
  document.getElementById('cloudBack').addEventListener('click',function(){stopCloud();chooseFrame(Math.max(0,LAYER.idx-1));});
  document.getElementById('cloudNext').addEventListener('click',function(){stopCloud();chooseFrame(Math.min(LAYER.timeline.length-1,LAYER.idx+1));});
  slider.addEventListener('input',function(){
    stopCloud();var e=LAYER.timeline[rangeVal()];if(e)status.textContent='选择 '+(e.kind==='sat'?'实况 ':'预报 ')+layerBJ(e.ts)+' · 松手加载';
  });
  slider.addEventListener('change',function(){chooseFrame(rangeVal());});
  play.addEventListener('click',function(){
    if(LAYER.playing){stopCloud();return;}if(LAYER.timeline.length<2)return;
    LAYER.playing=true;LAYER.playLimit=30;play.textContent='Ⅱ';play.setAttribute('aria-pressed','true');
    if(LAYER.idx>=LAYER.timeline.length-1||LAYER.front&&LAYER.front.entry.kind==='sat')chooseFrame(0);
    else if(!LAYER.pending)scheduleAdvance();
  });
  document.addEventListener('visibilitychange',function(){if(document.hidden)stopCloud();});
  function updateLocalCloud(){
    var box=document.getElementById('localCloud'),h=window.__localCloud;
    if(!box||!h||h.id!==state.sel||h.day!==state.day)return;
    var hour=LAYER.mode==='cloud'&&LAYER.kind==='forecast'?LAYER.hour:12,rows=h.rows.filter(function(r){return r.hour===hour;});
    if(rows.length&&Number.isFinite(rows[0].cloud_cover))box.textContent='区县中心 '+pad2(hour)+':00 预报云量 '+Math.round(rows[0].cloud_cover)+'%（Open-Meteo）';
    else box.textContent='该时段区县中心云量暂不可用。';
  }

  // ---------- 启动 ----------
  window.__select = select;
  updateWishBtn();
  var gt = document.getElementById('genTime'); if (gt) gt.textContent = S.generated;
  document.getElementById('headerTime').textContent=S.generated||'—';
  window.__closeDetail = closeDetail;
  renderDays();
  renderStats();
  renderList();
})();
