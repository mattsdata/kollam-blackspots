/* Crash patterns tab (Cluster tab redesign, 2026-11-29).
   Clustering (what kinds of crash happen) and classification (why crashes turn fatal, where black spots form),
   shown side by side, one method at a time. Each method opens with a study card that explains the method.
   Data: window.CRASH_PATTERNS from pipeline/build_patterns.py; crash points from crashes.js (window.__kbs.C);
   black spots live from the Hotspot view engine (window.__hsSpots). Location is never an input to any model. */
(function(){
  'use strict';
  var P = window.CRASH_PATTERNS;
  var WINS = [['2021-2023', '2021–2023'], ['2023-2025', '2023–2025']];
  var COLORS = ['#2a6fdb', '#e8590c', '#0f9d76', '#c2185b', '#7b3fa0', '#a07800', '#00838f', '#6d4c41', '#5c6bc0', '#8d6e63'];
  var S = {win: '2023-2025', side: 'cluster', cm: 'lca', km: 'logit', target: 'fatal', group: null, factor: null, rule: null, spot: '', studyOpen: true};
  var FIRST = false, ROOT = null, OPTS = {}, MAP = null, LAYER = null, SPOTLAYER = null, SPOTS = {};

  // ---------------------------------------------------------------- small helpers
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
  function fmt(n){ return Number(n).toLocaleString('en-IN'); }
  function pct(x, d){ return (x == null ? '–' : (+x).toFixed(d == null ? 0 : d) + '%'); }
  function W(){ return P.windows[S.win]; }
  function feat(k){ for (var i = 0; i < P.features.length; i++) if (P.features[i].k === k) return P.features[i]; return {k:k, label:k, phrase:k, topic:''}; }
  function fbit(k){ for (var i = 0; i < P.features.length; i++) if (P.features[i].k === k) return i; return -1; }
  function hasF(i, b){ var fm = P.crash.fm; return b < 30 ? ((fm[0][i] >> b) & 1) === 1 : ((fm[1][i] >> (b - 30)) & 1) === 1; }
  function K(){ return window.__kbs; }
  function winIdx(){
    var k = K(); if (!k || !k.C) return [];
    var w = S.win.split('-'), f = +w[0], t = +w[1], C = k.C, lab = P.crash.windows[S.win].lab.lca;
    var out = []; for (var i = 0; i < lab.length; i++) if (lab[i] >= 0 && C.yr[i] >= f && C.yr[i] <= t) out.push(i);
    return out;
  }
  function spotsNow(){
    if (SPOTS[S.win]) return SPOTS[S.win];
    var w = S.win.split('-'), list = [];
    try { if (window.__hsSpots) list = window.__hsSpots(+w[0], +w[1]) || []; } catch (e) { list = []; }
    list = list.slice().sort(function(a, b){ return b.n - a.n || b.fc - a.fc; });
    list.forEach(function(s, r){ s._r = r + 1; });
    SPOTS[S.win] = list; return list;
  }
  function spotByKey(k){ var l = spotsNow(); for (var i = 0; i < l.length; i++) if (l[i].key === k) return l[i]; return null; }
  function plainARI(a){ return a >= 0.5 ? 'strong' : a >= 0.2 ? 'partial' : 'weak'; }
  function aucWords(a){ return a >= 0.8 ? 'good' : a >= 0.7 ? 'fair' : a >= 0.6 ? 'weak but better than chance' : 'close to chance'; }

  var CM = {lca:'Latent class (LCA)', kproto:'K-prototypes', mca:'MCA + HDBSCAN', gower:'Hierarchical (Gower)', geo:'Location clusters'};
  var KM = {logit:'Logistic regression', gboost:'Gradient boosting', forest:'Random forest', rules:'Association rules'};
  var TG = {fatal:['Fatal or not', 'why crashes turn fatal'], bspot:['Black spot or not', 'where black spots form']};

  // ---------------------------------------------------------------- method study cards
  var STUDY = {
    lca: {
      plain: 'Latent class analysis assumes there are a few hidden “crash types”. Every crash belongs to one type, and each type has its own typical mix of time, road, vehicle, people and collision. The method finds the types that best explain the records, and gives each crash a chance of belonging to each type.',
      input: '14 category columns per crash: time of day, weekday or weekend, road type, lanes, divider, junction, rural or urban, type of spot, visibility and weather, vehicle at fault, collision, people involved, helmet or seat belt, offence. No location, no severity.',
      steps: ['Start with a random guess of k crash types.', 'For each crash, work out how likely it is to come from each type (the E step).', 'Re-estimate each type’s mix of categories from the crashes that likely belong to it (the M step).', 'Repeat until nothing changes. Restart 8 times and keep the best fit.', 'Do this for k = 3 to 9 and pick k with the BIC score: the point where adding a type stops helping much, and no type is smaller than 2% of crashes.'],
      example: 'If 900 crashes are mostly “pedestrian, local road, rush hour, two-wheeler at fault”, LCA puts them in one type, even if a few of them happened in the afternoon. A crash that fits two types equally gets about 50% for each.',
      plus: ['Built for category data like police forms.', 'Gives a certainty for each crash, not only a label.', 'Has a proper score (BIC) to choose the number of groups.'],
      minus: ['Assumes the columns are unrelated inside a type, which is only roughly true.', 'Different starts can give slightly different groups.', 'Groups describe what happened, not what caused it.'],
      check: 'The BIC curve below, the average certainty, and whether the other three methods find similar groups (the agreement strip).',
      ref: 'Lazarsfeld and Henry (1968); used for crash data by Depaire, Wets and Vanhoof (2008), Accident Analysis and Prevention.'
    },
    kproto: {
      plain: 'K-prototypes is k-means made for mixed data. Each group has a “prototype”: the most common value of every category column, and the average of the number columns. Every crash joins the group whose prototype it differs from least.',
      input: 'The same 14 category columns as LCA, plus the hour of the day (as a clock position, so 23:00 is close to 01:00) and single-lane yes or no, scaled to the same size.',
      steps: ['Pick k crashes at random as starting prototypes.', 'Give each crash to the nearest prototype: count the category columns that differ, and add a weighted distance on the numbers.', 'Recompute each prototype: the most common value in each column, the average of each number.', 'Repeat until no crash changes group. Restart 5 times and keep the lowest total distance.', 'k is set to the same number as LCA, so the two can be compared fairly. The cost curve is shown for reference.'],
      example: 'A prototype “Night, national highway, head-on, car at fault, clear weather” attracts crashes that match most of those values. A crash that matches 11 of 14 columns joins it.',
      plus: ['Simple and fast, easy to explain.', 'Handles categories and numbers together.'],
      minus: ['Every crash must join a group, even odd ones.', 'Results depend on the starting points and the weight between categories and numbers.', 'No certainty per crash.'],
      check: 'The cost curve, how well its groups match the LCA groups, and whether the group names make sense on the ground.',
      ref: 'Huang (1998), Data Mining and Knowledge Discovery.'
    },
    mca: {
      plain: 'MCA (multiple correspondence analysis) turns the 14 category columns into a few number axes that carry most of the differences between crashes, like a map of crash profiles that has nothing to do with geography. HDBSCAN then looks for dense crowds on that map. Crashes outside any crowd are left as “not grouped”.',
      input: 'The 14 category columns, turned into yes or no columns for every value, then squeezed by MCA into 3 to 5 axes.',
      steps: ['Build one yes or no column for every category value.', 'MCA finds the axes that best separate crash profiles. The first two axes are drawn as the scatter chart.', 'HDBSCAN looks for areas on those axes where many crashes sit close together.', 'Several settings were tried (number of axes, smallest group size). The one with a sensible number of groups and little noise is kept.'],
      example: 'Pedestrian crashes share so many values (pedestrian, pedestrian hit, often a two-wheeler at fault) that they form a clear crowd of their own on the MCA map.',
      plus: ['Does not force a number of groups.', 'Leaves odd crashes out instead of forcing them in.', 'The scatter chart shows how separate the groups really are.'],
      minus: ['If crash profiles blend into each other, it finds only one or two crowds.', 'Axes need interpretation.'],
      check: 'The scatter chart, the share left as noise, and the list of settings tried.',
      ref: 'Greenacre (2017), Correspondence Analysis in Practice; Campello, Moulavi and Sander (2013) for HDBSCAN.'
    },
    gower: {
      plain: 'Hierarchical clustering starts with every crash on its own and keeps joining the two most similar groups, building a family tree. Gower distance measures how different two crashes are: the share of the 14 columns where they differ. Cutting the tree at k branches gives k groups.',
      input: 'The 14 category columns. The tree is built on a random sample of 3,000 crashes (the full set would need 70 million comparisons); every other crash then joins the group whose typical profile it matches best.',
      steps: ['Work out the Gower distance between every pair of sampled crashes.', 'Join the two closest crashes or groups; use the average distance between groups (average linkage).', 'Repeat until one tree holds all crashes.', 'Cut the tree into the same number of groups as LCA.', 'Assign the remaining crashes to the nearest group profile.'],
      example: 'Two crashes that differ only in weather have a Gower distance of 1 in 14 (0.07). They join early. A night pedestrian crash and a daytime head-on crash differ in most columns, so they join only near the top of the tree.',
      plus: ['The tree shows how groups nest inside bigger groups.', 'No random start: the same sample gives the same tree.'],
      minus: ['Works on a sample, so very small groups can be missed.', 'Average linkage can leave one very big group and some tiny ones.'],
      check: 'The tree below, the group sizes, and the match with LCA.',
      ref: 'Gower (1971), Biometrics; Kaufman and Rousseeuw (1990), Finding Groups in Data.'
    },
    geo: {
      plain: 'The earlier location clusters, kept for comparison. These group crash points that sit close together on the map (DBSCAN, HDBSCAN, OPTICS, K-means, Getis-Ord hot cells). They answer “where do crashes bunch?”, not “what kind of crash” or “why”.',
      input: 'Latitude and longitude of each crash only.',
      steps: ['Choose an algorithm in the box below.', 'Each algorithm groups points by distance on the ground.'],
      example: 'Crashes within about 100 m of each other along NH-66 form one cluster.',
      plus: ['Shows where crashes bunch, without road lines.'],
      minus: ['Crashes inside clusters are no more serious than outside (fatal plus grievous 89% inside, 91% outside), so this does not explain causes.', 'A cluster is not a black spot: black spots come from the rules on the Hotspot map.'],
      check: 'Radius and size sensitivity tables inside each algorithm.',
      ref: 'Ester et al. (1996) DBSCAN; Ord and Getis (1995) Gi*.'
    },
    logit: {
      plain: 'Logistic regression looks at all factors together and estimates how much each one changes the odds of the outcome, holding the others fixed. The result is a “times more likely” figure for each factor.',
      input: 'About 45 yes or no factors per crash (time, road, place, conditions, vehicle at fault, people, collision, cause as recorded). Outcome: fatal or not, or inside a black spot or not. Road types are compared with local roads; vehicle types with other vehicles.',
      steps: ['Fit the model on all crashes in the period.', 'Read the odds ratio for each factor: 2.0 means the odds are about twice as high when the factor is present; 0.5 means half.', 'The 95% range shows how sure we are. If it crosses 1.0, the factor has no clear effect.', 'Check it with 5-fold cross-validation: fit on 4/5 of the crashes, test on the other 1/5, five times.'],
      example: 'If “someone without a helmet” has an odds ratio of 3.4 for fatal, then among otherwise similar crashes, those with an unhelmeted person have about 3.4 times the odds of being fatal.',
      plus: ['Easy-to-read numbers with a range of certainty.', 'Each factor is adjusted for the others.'],
      minus: ['Assumes effects add up simply; misses combinations unless they are added by hand.', 'Shows a link, not proof of cause.'],
      check: 'AUC from cross-validation, and whether the tree models and the rules flag the same factors.',
      ref: 'Hosmer, Lemeshow and Sturdivant (2013), Applied Logistic Regression.'
    },
    gboost: {
      plain: 'Gradient boosting builds hundreds of small decision trees, each one correcting the mistakes of the trees before it. It can catch combinations of factors (for example night and no helmet together) without being told to look for them.',
      input: 'The same yes or no factors as logistic regression. Fatal crashes are given more weight because they are rare.',
      steps: ['Grow a small tree (up to 4 levels) that splits crashes by factors.', 'Look at which crashes it got wrong and grow the next tree to fix them.', 'Repeat 300 times with small steps.', 'Importance: shuffle one factor at random in held-back crashes and measure how much the model gets worse. A big drop means the factor matters.', 'The direction (more or fewer fatal) comes from the plain with or without shares.'],
      example: 'The first tree may split on “no helmet”, the next on “night”, the next on “lost control on a local road”. Together they rank crashes by risk.',
      plus: ['Finds combinations and uneven effects by itself.', 'Usually the most accurate of the four.'],
      minus: ['Harder to explain; importance says how much, not exactly how.', 'Can overfit small groups if not checked.'],
      check: 'AUC from 5-fold cross-validation and the importance on held-back crashes (30%).',
      ref: 'Friedman (2001), Annals of Statistics; Breiman (2001) for permutation importance.'
    },
    forest: {
      plain: 'A random forest grows 300 decision trees, each on a random sample of crashes and factors, and lets them vote. The variety makes the result stable.',
      input: 'The same yes or no factors. Each leaf of a tree must hold at least 20 crashes, so tiny groups do not drive the result.',
      steps: ['Draw a random sample of crashes and grow a tree on it, trying a random subset of factors at each split.', 'Repeat 300 times.', 'The forest’s answer is the share of trees that vote “fatal” (or “black spot”).', 'Importance is measured by shuffling, as for gradient boosting.'],
      example: 'One tree may never see the helmet factor, another may start with it. Factors that keep helping across many trees rank high.',
      plus: ['Stable and hard to fool with noise.', 'Little tuning needed.'],
      minus: ['Like boosting, it explains how much a factor matters, not exactly how.'],
      check: 'AUC from cross-validation and agreement with the other methods.',
      ref: 'Breiman (2001), Machine Learning.'
    },
    rules: {
      plain: 'Association rules search all combinations of up to three factors and report the ones where the outcome is much more common than usual. They read like plain sentences: “If night and goods vehicle and pedestrian, then 40% are fatal”.',
      input: 'The same yes or no factors. A combination must cover enough crashes (about 0.4% of the period, at least 40) and at least 10 outcome crashes.',
      steps: ['Count every single factor, pair and triple that is common enough (the Apriori idea: a triple can only be common if its pairs are).', 'For each combination, work out the outcome share and the lift: the share divided by the usual share.', 'Drop a longer rule if a shorter rule inside it already explains it.', 'Sort by lift.'],
      example: 'If 9% of all crashes are fatal and 38% of crashes with “poor visibility and no helmet” are fatal, the lift is about 4.2.',
      plus: ['Very easy to read and act on.', 'Shows combinations directly.'],
      minus: ['Many rules cover few crashes; check the crash count.', 'Rules overlap; they are not a full model.'],
      check: 'Crash count and outcome count for each rule; AUC of a simple score built from the rules.',
      ref: 'Agrawal and Srikant (1994); used for crash data by Pande and Abdel-Aty (2009).'
    }
  };
  function studyHTML(m){
    var s = STUDY[m]; if (!s) return '';
    var name = CM[m] || KM[m];
    function li(a){ return '<ul>'+a.map(function(x){ return '<li>'+esc(x)+'</li>'; }).join('')+'</ul>'; }
    return '<details class="cp-card cp-study"'+(S.studyOpen ? ' open' : '')+'><summary><span class="cp-tag">Method study</span><b>'+esc(name)+'</b><span class="cp-chev" aria-hidden="true">▾</span></summary>'+
      '<div class="cp-sgrid">'+
      '<section class="cp-swide"><h4>In plain words</h4><p>'+esc(s.plain)+'</p></section>'+
      '<section><h4>What goes in</h4><p>'+esc(s.input)+'</p></section>'+
      '<section><h4>Steps</h4><ol>'+s.steps.map(function(x){ return '<li>'+esc(x)+'</li>'; }).join('')+'</ol></section>'+
      '<section><h4>Small example</h4><p>'+esc(s.example)+'</p></section>'+
      '<section><h4>Strengths</h4>'+li(s.plus)+'</section>'+
      '<section><h4>Limits</h4>'+li(s.minus)+'</section>'+
      '<section><h4>How we check it</h4><p>'+esc(s.check)+'</p></section>'+
      '<section class="cp-swide cp-ref"><h4>Reference</h4><p>'+esc(s.ref)+'</p></section>'+
      '</div></details>';
  }

  // ---------------------------------------------------------------- prevention actions by factor
  var ACT = {
    p_ped:'Zebra crossings with a refuge island, footpaths and railings, lighting at crossings, speed tables near bus stops and markets.',
    c_ped:'Zebra crossings with a refuge island, footpaths and railings, lighting at crossings, speed tables near bus stops and markets.',
    night:'Street lighting, reflective road studs and signs, night speed checks.',
    badweather:'Reflective markings and studs, anti-skid surface, warning signs.',
    poorvis:'Clear sight lines (trim vegetation, move hoardings), lighting, reflective signs.',
    f_tw:'Two-wheeler speed checks, rider awareness drives.', p_tw:'Helmet checks for rider and pillion, two-wheeler speed checks.',
    nohelmet:'Helmet checks for rider and pillion.', p_pillion:'Helmet checks for the pillion rider too.',
    c_head:'Median divider or raised centre line, no-overtaking zones, warning signs.', nodiv:'Median divider or raised centre line where the road is wide enough.',
    c_rear:'Bus bays off the carriageway, speed checks, rumble strips before junctions and stops.',
    c_side:'Junction redesign: channelising islands, stop lines, signals or police control at busy hours.',
    junction:'Junction redesign: clear sight lines, stop lines, signals or police control at busy hours.',
    c_lost:'Curve warning chevrons, crash barriers, surface repair, speed calming before the bend.',
    curve:'Curve warning chevrons, crash barriers, speed calming before the bend.',
    f_goods:'Heavy vehicle speed and load checks, no parking on the road edge, reflective tape.',
    f_bus:'Bus bays, speed checks for buses, driver training.', f_auto:'Auto stands off the carriageway, checks on stopping in traffic.',
    f_car:'Speed checks and seat belt checks.',
    works:'Barricades, warning signs and lighting at road works, traffic marshals.',
    market:'Speed tables, parking control, footpaths.', busstop:'Bus bays and a marked crossing at the stop.',
    institution:'School-zone signs, speed tables, crossing guards at school times.',
    o_speed:'Speed cameras or patrols, speed limit signs, traffic calming.', speed60:'Speed cameras or patrols where the limit is high.',
    nobelt:'Seat belt checks.', alcohol:'Drink-drive checks, especially at night and weekends.', hitrun:'CCTV and lighting on the stretch.',
    weekend:'Weekend patrols and drink-drive checks.', rush:'Police control or signals at peak hours.',
    uncontrolled:'Traffic control at peak times: signals, police or stop signs.',
    residential:'Traffic calming on local roads: speed humps, signs.', minor_road:'Traffic calming on local roads: speed humps, signs.',
    single:'Shoulder widening and edge lines on narrow roads.', nolicence:'Licence checks.', mech:'Vehicle fitness checks.',
    o_wrong:'Median, one-way signs and checks for wrong-side driving.', c_parked:'No-parking enforcement on the road edge.',
    o_animal:'Stray animal control.', o_road:'Road surface repair and lighting.', rural:'Signs, edge lines and lighting on rural stretches.',
    nh:'Highway patrols, service roads and safe crossings.', sh:'Speed checks and safe crossings on the state highway.'
  };
  function actionsFor(keys){
    var seen = {}, out = [];
    keys.forEach(function(k){ var a = ACT[k]; if (a && !seen[a]){ seen[a] = 1; out.push(a); } });
    return out.slice(0, 4);
  }

  // ---------------------------------------------------------------- charts (inline SVG)
  function hbars(rows, opt){
    // rows: [{label, a, b?, color?, key?, note?}] ; a and b are percentages
    opt = opt || {};
    var max = opt.max || Math.max.apply(null, rows.map(function(r){ return Math.max(r.a || 0, r.b || 0); }).concat([1]));
    return '<div class="cp-bars">'+rows.map(function(r){
      var wa = Math.max(0.5, (r.a || 0) / max * 100), wb = r.b == null ? 0 : Math.max(0.5, r.b / max * 100);
      var tag = r.key ? ' data-f="'+esc(r.key)+'" role="button" tabindex="0"' : '';
      return '<div class="cp-bar'+(r.key ? ' cp-click' : '')+(r.on ? ' cp-on' : '')+'"'+tag+'><span class="cp-bl">'+esc(r.label)+'</span>'+
        '<span class="cp-bt"><i style="width:'+wa+'%;background:'+(r.color || 'var(--cp-a)')+'"></i>'+(r.b == null ? '' : '<i class="cp-b2" style="width:'+wb+'%"></i>')+'</span>'+
        '<span class="cp-bv">'+(r.text || pct(r.a))+(r.b == null ? '' : ' <small>vs '+pct(r.b)+'</small>')+'</span></div>';
    }).join('')+'</div>';
  }
  function lineChart(xs, ys, mark, ylab){
    var w = 320, h = 120, pl = 44, pr = 10, pt = 10, pb = 26;
    var mn = Math.min.apply(null, ys), mx = Math.max.apply(null, ys); if (mx === mn) mx = mn + 1;
    var X = function(i){ return pl + i * (w - pl - pr) / Math.max(1, xs.length - 1); }, Y = function(v){ return pt + (mx - v) / (mx - mn) * (h - pt - pb); };
    var d = ys.map(function(v, i){ return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); }).join(' ');
    return '<svg class="cp-svg" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+esc(ylab)+' by number of groups">'+
      '<path d="'+d+'" fill="none" stroke="var(--cp-a)" stroke-width="2"/>'+
      ys.map(function(v, i){ return '<circle cx="'+X(i)+'" cy="'+Y(v)+'" r="'+(xs[i] === mark ? 5 : 3)+'" fill="'+(xs[i] === mark ? 'var(--cp-hi)' : 'var(--cp-a)')+'"/>'+
        '<text x="'+X(i)+'" y="'+(h - 8)+'" text-anchor="middle">'+xs[i]+'</text>'; }).join('')+
      '<text x="4" y="14">'+esc(ylab)+'</text><text x="'+(w - pr)+'" y="'+(h - 8)+'" text-anchor="end" class="cp-ax"></text></svg>'+
      '<p class="cp-cap">Number of groups along the bottom. The larger orange dot is the number used.</p>';
  }
  function scatter(pts, axes){
    var w = 340, h = 240, p = 16;
    var xs = pts.map(function(q){ return q[0]; }), ys = pts.map(function(q){ return q[1]; });
    var x0 = Math.min.apply(null, xs), x1 = Math.max.apply(null, xs), y0 = Math.min.apply(null, ys), y1 = Math.max.apply(null, ys);
    var X = function(v){ return p + (v - x0) / (x1 - x0 || 1) * (w - 2 * p); }, Y = function(v){ return h - p - (v - y0) / (y1 - y0 || 1) * (h - 2 * p); };
    return '<svg class="cp-svg" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="MCA map of crash profiles">'+
      pts.map(function(q){ return '<circle cx="'+X(q[0]).toFixed(1)+'" cy="'+Y(q[1]).toFixed(1)+'" r="1.8" fill="'+(q[2] < 0 ? '#9aa0a6' : COLORS[q[2] % COLORS.length])+'" fill-opacity="'+(q[2] < 0 ? 0.35 : 0.6)+'"/>'; }).join('')+
      '</svg><p class="cp-cap">2,500 sampled crashes on the first two MCA axes (axis 1 carries '+esc(axes[0])+'%, axis 2 '+esc(axes[1])+'% of the differences). Grey dots are not grouped.</p>';
  }
  function dendro(tree){
    var ic = tree.icoord, dc = tree.dcoord, w = 340, h = 180, p = 14;
    var xmax = Math.max.apply(null, ic.map(function(a){ return Math.max.apply(null, a); })), ymax = Math.max.apply(null, dc.map(function(a){ return Math.max.apply(null, a); }));
    var X = function(v){ return p + v / xmax * (w - 2 * p); }, Y = function(v){ return h - 20 - v / ymax * (h - 34); };
    return '<svg class="cp-svg" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="Top of the clustering tree">'+
      ic.map(function(a, i){ var d = dc[i]; return '<path d="M'+X(a[0])+' '+Y(d[0])+' L'+X(a[1])+' '+Y(d[1])+' L'+X(a[2])+' '+Y(d[2])+' L'+X(a[3])+' '+Y(d[3])+'" fill="none" stroke="var(--cp-a)" stroke-width="1.4"/>'; }).join('')+
      '<text x="4" y="12">Gower distance</text></svg><p class="cp-cap">The top of the tree (last 16 branches). Higher joins mean the groups below are more different. Cut height gives the groups used here.</p>';
  }

  // ---------------------------------------------------------------- results: clustering
  function curGroups(){ return W().clustering[S.cm].groups; }
  function clusterSummary(){
    var w = W(), c = w.clustering[S.cm], ag = w.cluster_agree.filter(function(a){ return a.a === S.cm || a.b === S.cm; });
    var best = ag.reduce(function(m, a){ return a.ari > m ? a.ari : m; }, -1);
    return cardsRow([
      ['Crashes studied', fmt(w.n), 'one row per crash, '+S.win.replace('-', '–')],
      ['Fatal crashes', fmt(w.fatal), pct(w.fatal_rate, 1)+' of crashes'],
      ['Groups found', String(c.k), S.cm === 'mca' ? pct(c.noise, 1)+' left as not grouped' : S.cm === 'lca' ? 'average certainty '+pct(c.certainty) : 'same number as LCA'],
      ['Agreement with other methods', best < 0 ? '–' : plainARI(best), 'best match ARI '+(best < 0 ? '–' : best.toFixed(2))]
    ]);
  }
  function groupTiles(){
    var gs = curGroups(), w = W();
    return '<div class="cp-card"><h3>Crash groups found by '+esc(CM[S.cm])+'</h3>'+
      '<p class="cp-note">Each tile is one kind of crash. The name comes from the traits most over-represented in it. Fatal share is compared with '+pct(w.fatal_rate, 1)+' for all crashes. Click a tile to see the group on the map and its details.</p>'+
      '<div class="cp-tiles">'+gs.map(function(g){
        var hot = g.fatal >= w.fatal_rate * 1.2, on = S.group === g.g;
        return '<button type="button" class="cp-tile'+(on ? ' cp-on' : '')+'" data-g="'+g.g+'" style="--gc:'+COLORS[g.g % COLORS.length]+'">'+
          '<span class="cp-tn"><i></i>Group '+(g.g + 1)+'</span><b>'+esc(g.name)+'</b>'+
          '<span class="cp-tm"><span>'+fmt(g.n)+' crashes ('+pct(g.share)+')</span>'+
          '<span class="'+(hot ? 'cp-red' : '')+'">'+pct(g.fatal, 1)+' fatal</span><span>'+pct(g.bs)+' in black spots</span></span>'+
          (g.lca_match ? '<span class="cp-tx">Matches LCA group '+(g.lca_match[0] + 1)+' for '+g.lca_match[1]+'% of its crashes</span>' : '')+
          '</button>';
      }).join('')+'</div></div>';
  }
  var CATN = null;
  function groupDetail(){
    var g = null; curGroups().forEach(function(x){ if (x.g === S.group) g = x; });
    if (!g) return '';
    CATN = P.cats;
    var rows = g.traits.slice(0, 8).map(function(t){ return {label: feat(t.f).label, a: t.share, b: t.all, color: COLORS[g.g % COLORS.length], key: t.f, on: S.factor === t.f}; });
    var acts = actionsFor(g.key.concat(g.traits.map(function(t){ return t.f; })));
    var modes = Object.keys(g.mode).map(function(c){ return '<li><span>'+esc(CATN[c] || c)+'</span><b>'+esc(g.mode[c][0])+'</b> <small>'+g.mode[c][1]+'%</small></li>'; }).join('');
    return '<div class="cp-card cp-detail" style="--gc:'+COLORS[g.g % COLORS.length]+'"><h3><i class="cp-dot"></i>Group '+(g.g + 1)+': '+esc(g.name)+'</h3>'+
      '<div class="cp-split"><div><h4>What stands out (this group vs all crashes)</h4>'+hbars(rows, {max: 100})+
      '<p class="cp-cap">Coloured bar: share in this group. Grey bar: share in all crashes. Click a trait to light it up on the map.</p></div>'+
      '<div><h4>Typical crash in this group</h4><ul class="cp-modes">'+modes+'</ul>'+
      '<h4>Police stations with most of these crashes</h4><ol class="cp-ps">'+g.ps.map(function(p){ return '<li>'+esc(p[0])+' <small>'+fmt(p[1])+'</small></li>'; }).join('')+'</ol></div></div>'+
      '<div class="cp-why"><h4>Why it matters</h4><p>'+fmt(g.n)+' crashes, '+fmt(g.fatal_n)+' of them fatal ('+pct(g.fatal, 1)+' against '+pct(W().fatal_rate, 1)+' for all crashes). '+pct(g.bs)+' of them are inside black spots.</p>'+
      '<h4>Actions to consider</h4><ul>'+acts.map(function(a){ return '<li>'+esc(a)+'</li>'; }).join('')+'</ul>'+
      '<p class="cp-cap">General road safety measures matched to the group’s traits. Confirm the cause on site before acting.</p></div></div>';
  }
  function methodExtra(){
    var c = W().clustering[S.cm];
    if (S.cm === 'lca') return '<div class="cp-card"><h3>How many groups? (BIC)</h3>'+lineChart(c.sweep.map(function(s){ return s.k; }), c.sweep.map(function(s){ return s.bic; }), c.k, 'BIC (lower is better)')+
      '<p class="cp-note">Rule used: '+esc(c.pick)+'. Average certainty of a crash’s group: '+pct(c.certainty)+'.</p></div>';
    if (S.cm === 'kproto') return '<div class="cp-card"><h3>Total distance by number of groups</h3>'+lineChart(c.sweep.map(function(s){ return s.k; }), c.sweep.map(function(s){ return s.cost; }), c.k, 'Total distance')+
      '<p class="cp-note">k is fixed to the LCA number so the two methods can be compared. Weight on the numbers: '+c.gamma+'.</p></div>';
    if (S.cm === 'mca'){
      var am = c.axis_meaning || [];
      return '<div class="cp-card"><h3>Map of crash profiles (MCA)</h3>'+scatter(c.scatter, c.axes)+
        (am.length ? '<p class="cp-note"><b>Axis 1</b> runs from '+esc(am[0].neg.join(', '))+' to '+esc(am[0].pos.join(', '))+'. <b>Axis 2</b> runs from '+esc(am[1].neg.join(', '))+' to '+esc(am[1].pos.join(', '))+'.</p>' : '')+
        '<p class="cp-note">Settings tried: '+c.tried.map(function(t){ return t.dims+' axes, min '+t.min_size+': '+t.k+' groups'; }).filter(function(v, i, a){ return a.indexOf(v) === i; }).slice(0, 6).join('; ')+'. '+
        (c.k <= 2 ? 'Only '+c.k+' dense crowds were found under every setting: pedestrian crashes stand apart, while the other crash types blend into each other. That is itself a finding: most crash profiles are not sharply separate types.' : '')+'</p></div>';
    }
    if (S.cm === 'gower') return '<div class="cp-card"><h3>Clustering tree</h3>'+dendro(c.tree)+'<p class="cp-note">Built on '+fmt(c.sample)+' sampled crashes, '+esc(c.linkage)+' linkage.</p></div>';
    return '';
  }
  function agreeStrip(){
    var w = W(), ag = w.cluster_agree;
    var lca = w.clustering.lca.groups, seen = {};
    ['kproto', 'mca', 'gower'].forEach(function(m){ w.clustering[m].groups.forEach(function(g){ if (g.lca_match && g.lca_match[1] >= 50) (seen[g.lca_match[0]] = seen[g.lca_match[0]] || []).push(CM[m]); }); });
    var common = lca.filter(function(g){ return seen[g.g]; });
    return '<div class="cp-card"><h3>Do the methods agree?</h3>'+
      '<table class="cp-tab"><thead><tr><th>Method pair</th><th>Agreement (ARI)</th><th>In words</th></tr></thead><tbody>'+
      ag.map(function(a){ var mine = a.a === S.cm || a.b === S.cm; return '<tr'+(mine ? ' class="cp-mine"' : '')+'><td>'+esc(CM[a.a])+' and '+esc(CM[a.b])+'</td><td>'+a.ari.toFixed(2)+'</td><td>'+plainARI(a.ari)+'</td></tr>'; }).join('')+
      '</tbody></table>'+
      '<p class="cp-note"><b>ARI</b> is 1 when two methods split the crashes the same way and about 0 when they agree no more than chance. '+
      (common.length ? 'Groups that at least one other method also finds (half or more of its crashes in the same LCA group): '+common.map(function(g){ return '<b>'+esc(g.name)+'</b> ('+seen[g.g].join(', ')+')'; }).join('; ')+'.' : 'No LCA group is clearly repeated by another method.')+
      ' Low agreement overall means crash profiles in Kollam blend into each other; trust the groups that repeat across methods most.</p></div>';
  }
  function geoHTML(){
    var src = document.getElementById('pane-cluster-geo');
    if (!src) return '<div class="cp-card"><p class="cp-note">The location clusters are not in this copy of the dashboard.</p></div>';
    var c = src.cloneNode(true); c.removeAttribute('hidden'); c.removeAttribute('id');
    c.querySelectorAll('script').forEach(function(s){ s.remove(); });
    c.querySelectorAll('[id]').forEach(function(n){ n.removeAttribute('id'); });
    var h = c.querySelector('header'); if (h){ var h1 = h.querySelector('h1'); if (h1) h1.remove(); }
    return '<div class="cp-card cp-geo">'+c.innerHTML+'</div>';
  }

  // ---------------------------------------------------------------- results: classification
  function CL(){ return W().classification[S.target]; }
  function classSummary(){
    var c = CL(), m = c.methods[S.km], t = S.target === 'fatal';
    return cardsRow([
      ['Crashes studied', fmt(c.n), 'one row per crash, '+S.win.replace('-', '–')],
      [t ? 'Fatal crashes' : 'Crashes inside black spots', fmt(c.pos), pct(c.rate, 1)+' of crashes'],
      ['Model check (AUC)', m.auc.toFixed(2), aucWords(m.auc)],
      ['Top 10% catch', pct(m.top10), 'of '+(t ? 'fatal crashes' : 'black spot crashes')+' sit in the 10% of crashes the model rates highest']
    ]);
  }
  function factorRows(){
    var c = CL(), m = c.methods[S.km], ww = c.with_without, out = {up: [], down: [], none: []};
    if (S.km === 'logit'){
      m.factors.forEach(function(r){ (r.clear ? (r.OR >= 1 ? out.up : out.down) : out.none).push(r); });
      out.up.sort(function(a, b){ return b.OR - a.OR; }); out.down.sort(function(a, b){ return a.OR - b.OR; });
    } else if (S.km === 'gboost' || S.km === 'forest'){
      m.factors.forEach(function(r){ if (r.imp <= 0 || r.imp < r.sd) out.none.push(r); else (r.dir === 'up' ? out.up : out.down).push(r); });
    }
    return out;
  }
  function orBar(r){
    var lo = Math.log(Math.max(r.lo, 0.05)), hi = Math.log(Math.min(r.hi, 20)), v = Math.log(r.OR), L = Math.log(0.1), H = Math.log(10);
    var X = function(x){ return ((x - L) / (H - L) * 100).toFixed(1); };
    return '<span class="cp-or"><i class="cp-or1"></i><i class="cp-orci" style="left:'+X(lo)+'%;width:'+(X(hi) - X(lo)).toFixed(1)+'%"></i><i class="cp-orpt" style="left:'+X(v)+'%"></i></span>';
  }
  function factorList(list, kind){
    var c = CL(), ww = c.with_without, t = S.target === 'fatal' ? 'fatal' : 'in black spots';
    if (!list.length) return '<p class="cp-note">None.</p>';
    return '<div class="cp-flist">'+list.slice(0, 12).map(function(r){
      var f = feat(r.f), w = ww[r.f] || {}, on = S.factor === r.f;
      var val = S.km === 'logit' ? (r.OR >= 1 ? r.OR.toFixed(1)+'× odds' : (1 / r.OR).toFixed(1)+'× lower odds') : 'importance '+r.imp.toFixed(1);
      return '<button type="button" class="cp-f'+(on ? ' cp-on' : '')+'" data-f="'+esc(r.f)+'"><span class="cp-fl">'+esc(f.label)+'<small>'+esc(f.topic)+'</small></span>'+
        (S.km === 'logit' ? orBar(r) : '<span class="cp-imp"><i style="width:'+Math.min(100, r.imp * 12).toFixed(1)+'%;background:'+(kind === 'up' ? 'var(--cp-red)' : 'var(--cp-a)')+'"></i></span>')+
        '<span class="cp-fv">'+val+'<small>'+pct(w.on, 1)+' '+t+' with, '+pct(w.off, 1)+' without</small></span></button>';
    }).join('')+'</div>';
  }
  function classResults(){
    var c = CL(), m = c.methods[S.km], t = S.target === 'fatal';
    var outWord = t ? 'fatal' : 'inside a black spot';
    var caveat = t ? '<p class="cp-note">Some fields look like default values on the police form (over-speeding 61%, driver’s fault 61%, sunny 84%). They are kept but marked “as recorded”. Helmet and seat belt are recorded more carefully after a death, which may inflate their link with fatal crashes.</p>'
      : '<p class="cp-note">Black spots are measured only on the 26 named roads (500 m stretches), so road type leads this list by design. Look past road type for factors that separate black spot crashes from others: for example road works, bus stops or offence types. '+(c.onroad ? 'On the 26 roads, '+pct(c.onroad.in_bs)+' of crashes are inside a black spot.' : '')+'</p>';
    var head = '<div class="cp-card"><h3>'+(t ? 'What goes with a fatal crash' : 'What goes with a black spot crash')+' · '+esc(KM[S.km])+'</h3>';
    if (S.km === 'rules'){
      return head+'<p class="cp-note">Combinations of up to three factors where '+outWord+' crashes are much more common than the usual '+pct(c.rate, 1)+'. Click a rule to light up its crashes on the map.</p>'+
        '<table class="cp-tab cp-rules"><thead><tr><th>If the crash has</th><th>'+(t ? 'Fatal' : 'In black spot')+'</th><th>Lift</th><th>Crashes</th></tr></thead><tbody>'+
        m.rules.slice(0, 20).map(function(r, i){ return '<tr class="cp-click'+(S.rule === i ? ' cp-on' : '')+'" data-r="'+i+'" tabindex="0"><td>'+r.items.map(function(k){ return esc(feat(k).label); }).join(' <b>and</b> ')+'</td><td>'+pct(r.conf, 1)+'</td><td>'+r.lift.toFixed(1)+'×</td><td>'+fmt(r.n)+'</td></tr>'; }).join('')+
        '</tbody></table><p class="cp-cap">Lift = '+(t ? 'fatal' : 'black spot')+' share for the rule ÷ the usual share. Rules need at least '+m.min_n+' crashes.</p>'+caveat+'</div>';
    }
    var rows = factorRows();
    var axis = S.km === 'logit' ? '<p class="cp-cap">Dot: odds ratio. Bar: 95% range. The thin line marks 1.0 (no effect). Scale runs from 0.1 to 10.</p>'
      : '<p class="cp-cap">Importance = how much worse the model gets (AUC × 100) when the factor is shuffled in held-back crashes. Red: more '+outWord+' crashes with the factor; blue: fewer.</p>';
    return head+'<p class="cp-note">Click a factor to light up those crashes on the map. Each line also shows the plain share '+outWord+' with and without the factor.</p>'+
      '<div class="cp-split"><div><h4 class="cp-up">Goes with more '+(t ? 'fatal' : 'black spot')+' crashes</h4>'+factorList(rows.up, 'up')+'</div>'+
      '<div><h4 class="cp-down">Goes with fewer</h4>'+factorList(rows.down, 'down')+'</div></div>'+axis+
      (rows.none.length ? '<p class="cp-note"><b>No clear difference:</b> '+rows.none.map(function(r){ return esc(feat(r.f).label); }).join(', ')+'.</p>' : '')+
      (S.km === 'logit' ? '<p class="cp-note">Road types are compared with local roads; vehicle types with other vehicles (tractors, vans and similar). Pseudo R² '+m.pseudo_r2+'.</p>' : '')+caveat+'</div>';
  }
  function classAgree(){
    var c = CL(), a = c.agree, ms = ['logit', 'gboost', 'forest', 'rules'];
    return '<div class="cp-card"><h3>Do the methods agree?</h3>'+
      '<table class="cp-tab"><thead><tr><th>Method</th><th>AUC</th><th>In words</th></tr></thead><tbody>'+
      ms.map(function(k){ var m = c.methods[k]; return '<tr'+(k === S.km ? ' class="cp-mine"' : '')+'><td>'+esc(KM[k])+'</td><td>'+m.auc.toFixed(2)+'</td><td>'+aucWords(m.auc)+'</td></tr>'; }).join('')+
      '</tbody></table>'+
      '<h4>Factors flagged by several methods (top 10 of each, raising the outcome)</h4><div class="cp-votes">'+
      a.votes.filter(function(v){ return v[1] >= 2; }).map(function(v){ return '<button type="button" class="cp-vote'+(S.factor === v[0] ? ' cp-on' : '')+'" data-f="'+esc(v[0])+'"><b>'+v[1]+'/4</b> '+esc(feat(v[0]).label)+'</button>'; }).join('')+
      '</div><p class="cp-note"><b>AUC</b> is the chance that the model rates a random '+(S.target === 'fatal' ? 'fatal' : 'black spot')+' crash above a random other crash: 0.5 is chance, 1.0 is perfect. A factor flagged by 3 or 4 methods is the most trustworthy.</p></div>';
  }

  // ---------------------------------------------------------------- spot lens
  function spotLens(){
    var list = spotsNow();
    if (!list.length) return '<div class="cp-card"><h3>Spot lens: why and where</h3><p class="cp-note">Black spots load from the Hotspot map engine. Open the Hotspot view once, then come back.</p></div>';
    var opts = '<option value="">Pick a black spot…</option>'+list.map(function(s){ return '<option value="'+esc(s.key)+'"'+(s.key === S.spot ? ' selected' : '')+'>'+esc(s.place)+' · '+esc(s.kroad || s.road || '')+' · '+s.n+' crashes'+(s.fc ? ', '+s.fc+' fatal' : '')+'</option>'; }).join('');
    var body = '<p class="cp-note">Pick a black spot to see which kinds of crash happen there (why) and how typical its crash profile is of black spots (where).</p>';
    var s = spotByKey(S.spot);
    if (s) body = lensBody(s);
    return '<div class="cp-card cp-lens"><h3>Spot lens: why and where</h3><label class="cp-sel">Black spot ('+list.length+' in '+S.win.replace('-', '–')+') <select id="cp-spot">'+opts+'</select></label>'+body+'</div>';
  }
  function lensBody(s){
    var w = P.crash.windows[S.win], cmU = S.side === 'cluster' && S.cm !== 'geo' ? S.cm : 'lca';
    var lab = w.lab[cmU], gs = W().clustering[cmU].groups, idx = winIdx(), tot = {}, here = {}, n = 0;
    idx.forEach(function(i){ tot[lab[i]] = (tot[lab[i]] || 0) + 1; });
    var mem = s.members.filter(function(i){ return lab[i] >= 0 || lab[i] === -1; });
    mem.forEach(function(i){ if (w.lab.lca[i] < 0) return; here[lab[i]] = (here[lab[i]] || 0) + 1; n++; });
    var rows = gs.map(function(g){ var a = (here[g.g] || 0) / Math.max(1, n) * 100, b = (tot[g.g] || 0) / idx.length * 100; return {g: g, a: a, b: b, r: b > 0 ? a / b : 0}; })
      .sort(function(x, y){ return y.a - x.a; });
    var top = rows.filter(function(r){ return r.a > 0; })[0];
    // fatal risk factors present here, compared with Kollam
    var lr = W().classification.fatal.methods.logit.factors.filter(function(r){ return r.clear && r.OR > 1; });
    var fr = lr.map(function(r){ var b = fbit(r.f), c1 = 0, c2 = 0;
      mem.forEach(function(i){ if (hasF(i, b)) c1++; }); idx.forEach(function(i){ if (hasF(i, b)) c2++; });
      return {f: r.f, OR: r.OR, a: c1 / Math.max(1, mem.length) * 100, b: c2 / idx.length * 100, n: c1}; })
      .filter(function(x){ return x.n >= 2 && x.a > x.b; }).sort(function(x, y){ return (y.a / y.b) - (x.a / x.b); }).slice(0, 5);
    // where: model probability of a black spot crash, here vs Kollam
    var pb = w.pb, sh = 0, sk = 0, nh = 0, nk = 0;
    mem.forEach(function(i){ if (pb[i] >= 0){ sh += pb[i]; nh++; } }); idx.forEach(function(i){ if (pb[i] >= 0){ sk += pb[i]; nk++; } });
    var ph = nh ? sh / nh : 0, pk = nk ? sk / nk : 0;
    // similar spots by group mix (cosine)
    function mix(sp){ var v = gs.map(function(){ return 0; }); sp.members.forEach(function(i){ var l = lab[i]; if (l >= 0 && l < v.length) v[l]++; }); return v; }
    function cos(a, b){ var d = 0, x = 0, y = 0; for (var i = 0; i < a.length; i++){ d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return x && y ? d / Math.sqrt(x * y) : 0; }
    var me = mix(s), sim = spotsNow().filter(function(o){ return o.key !== s.key && o.n >= 5; }).map(function(o){ return {s: o, c: cos(me, mix(o))}; })
      .sort(function(a, b){ return b.c - a.c; }).slice(0, 5);
    var acts = top ? actionsFor(top.g.key) : [];
    return '<div class="cp-lhead"><b>'+esc(s.place)+'</b> · '+esc(s.kroad || '')+' · '+esc(s.ps || '')+' · '+s.n+' crashes, '+s.fc+' fatal, '+s.killed+' killed</div>'+
      '<div class="cp-split"><div><h4 class="cp-up">Why: kinds of crash here ('+esc(CM[cmU])+')</h4>'+
      hbars(rows.filter(function(r){ return r.a > 0; }).slice(0, 6).map(function(r){ return {label: 'Group '+(r.g.g + 1)+': '+r.g.name, a: r.a, b: r.b, color: COLORS[r.g.g % COLORS.length]}; }), {max: 100})+
      '<p class="cp-cap">Coloured: share of this spot’s crashes. Grey: share in all of Kollam.</p>'+
      (top ? '<p class="cp-note"><b>Main pattern:</b> '+esc(top.g.name)+' makes up '+pct(top.a)+' of crashes here, '+(top.r >= 1.2 ? (top.r).toFixed(1)+'× its share across Kollam.' : 'close to its usual share.')+'</p>' : '')+
      (fr.length ? '<h4>Fatal risk factors seen more often here</h4>'+hbars(fr.map(function(x){ return {label: feat(x.f).label+' ('+x.OR.toFixed(1)+'× odds)', a: x.a, b: x.b, color: 'var(--cp-red)'}; }), {max: 100}) : '')+
      (acts.length ? '<h4>Actions to consider</h4><ul>'+acts.map(function(a){ return '<li>'+esc(a)+'</li>'; }).join('')+'</ul>' : '')+'</div>'+
      '<div><h4 class="cp-down">Where: how typical this profile is of black spots</h4>'+
      '<div class="cp-gauge"><span>This spot</span><b>'+(ph * 100).toFixed(0)+'</b><span>Kollam average</span><b>'+(pk * 100).toFixed(0)+'</b></div>'+
      '<p class="cp-note">Score from the gradient boosting “black spot or not” model, 0 to 100, using crash details only (no location). '+
      (ph > pk * 1.15 ? 'Crashes here look like black spot crashes in general: the problem is the kind of road and traffic, so similar stretches elsewhere may be at risk too.' : ph < pk * 0.9 ? 'Crashes here do not look like typical black spot crashes: the cause is probably local (layout, a junction or one site feature). Check on site.' : 'Close to average.')+'</p>'+
      '<h4>Other black spots with the same crash mix</h4><ol class="cp-sim">'+sim.map(function(o){ return '<li><button type="button" data-spot="'+esc(o.s.key)+'">'+esc(o.s.place)+'</button> <small>'+esc(o.s.kroad || '')+' · '+o.s.n+' crashes · '+Math.round(o.c * 100)+'% alike</small></li>'; }).join('')+'</ol></div></div>';
  }

  // ---------------------------------------------------------------- map
  function mapCard(){
    return '<div class="cp-card cp-mapcard"><div class="cp-maphead"><b id="cp-maptitle"></b><span id="cp-maplegend"></span><label class="cp-sat"><input type="checkbox" id="cp-sat"> Satellite (free, Esri)</label></div><div class="cp-mapbox"><div id="cp-map"></div></div></div>';
  }
  var SAT = false, SATL = null;
  function destroyMap(){ if (MAP){ MAP.remove(); MAP = null; LAYER = null; SPOTLAYER = null; SATL = null; } }
  function drawMap(){
    var el = document.getElementById('cp-map'); if (!el || !window.L || !K() || !K().C) return;
    destroyMap();
    var C = K().C, idx = winIdx();
    MAP = L.map(el, {preferCanvas: true, zoomControl: true, attributionControl: false});
    SATL = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {maxZoom: 19, attribution: 'Tiles © Esri, Maxar, Earthstar Geographics'});
    if (SAT) SATL.addTo(MAP);
    var satCb = document.getElementById('cp-sat');
    if (satCb){ satCb.checked = SAT; satCb.onchange = function(){ SAT = satCb.checked; if (!MAP || !SATL) return; if (SAT) SATL.addTo(MAP).bringToBack(); else MAP.removeLayer(SATL); }; }
    var ren = L.canvas({padding: 0.3});
    try {
      if (window.ROADS && window.ROADS.boundary) L.polyline(window.ROADS.boundary, {renderer: ren, color: '#6b7280', weight: 1, dashArray: '4 4', opacity: 0.7, interactive: false}).addTo(MAP);
      (window.KPWD_ROADS || []).forEach(function(r){ (r.lines || []).forEach(function(ln){ L.polyline(ln, {renderer: ren, color: '#8a8f98', weight: 1.4, opacity: 0.55, interactive: false}).addTo(MAP); }); });
    } catch (e) {}
    LAYER = L.layerGroup().addTo(MAP); SPOTLAYER = L.layerGroup().addTo(MAP);
    var sel = selection(), title = sel.title, col = sel.color, bounds = [];
    var base = [], hi = [];
    idx.forEach(function(i){ (sel.test && sel.test(i) ? hi : base).push(i); });
    base.forEach(function(i){ L.circleMarker([C.lat[i], C.lon[i]], {renderer: ren, radius: 1.6, stroke: false, fillColor: '#9aa0a6', fillOpacity: sel.test ? 0.25 : 0.45, interactive: false}).addTo(LAYER); });
    var sevF = K().DICT.sev.indexOf('Fatal');
    hi.forEach(function(i){ var f = C.sev[i] === sevF;
      L.circleMarker([C.lat[i], C.lon[i]], {renderer: ren, radius: f ? 3.6 : 2.6, color: f ? '#111' : col, weight: f ? 1.2 : 0, fillColor: col, fillOpacity: 0.85, interactive: false}).addTo(LAYER);
      bounds.push([C.lat[i], C.lon[i]]); });
    var s = spotByKey(S.spot);
    if (s && s.pts){ L.polyline(s.pts, {color: '#a3e635', weight: 8, opacity: 0.9}).addTo(SPOTLAYER); L.polyline(s.pts, {color: '#1d2126', weight: 2}).addTo(SPOTLAYER); }
    if (s) MAP.setView([s.lat, s.lon], 15, {animate: false});
    else MAP.fitBounds(idx.length ? idx.map(function(i){ return [C.lat[i], C.lon[i]]; }) : [[8.75, 76.5], [9.15, 77.1]], {padding: [16, 16]});
    var t = document.getElementById('cp-maptitle'), lg = document.getElementById('cp-maplegend');
    if (t) t.textContent = title + (sel.test ? ' · ' + fmt(hi.length) + ' of ' + fmt(idx.length) + ' crashes' : ' · ' + fmt(idx.length) + ' crashes');
    if (lg) lg.innerHTML = '<i style="background:#9aa0a6"></i>Other crashes'+(sel.test ? '<i style="background:'+col+'"></i>'+esc(sel.short)+'<i class="cp-ring"></i>Fatal (dark ring)' : '')+(s ? '<i style="background:#a3e635"></i>Black spot stretch' : '');
    setTimeout(function(){ if (MAP) MAP.invalidateSize(); }, 60);
  }
  function selection(){
    var w = P.crash.windows[S.win];
    var s = spotByKey(S.spot);
    if (S.side === 'cluster' && S.group != null && S.cm !== 'geo'){
      var lab = w.lab[S.cm], g = null; curGroups().forEach(function(x){ if (x.g === S.group) g = x; });
      if (S.factor){ var b = fbit(S.factor); return {title: 'Group ' + (S.group + 1) + ' with ' + feat(S.factor).label.toLowerCase(), short: 'Group ' + (S.group + 1) + ', ' + feat(S.factor).phrase, color: COLORS[S.group % COLORS.length], test: function(i){ return lab[i] === S.group && hasF(i, b); }}; }
      return {title: 'Group ' + (S.group + 1) + ': ' + (g ? g.name : ''), short: 'Group ' + (S.group + 1), color: COLORS[S.group % COLORS.length], test: function(i){ return lab[i] === S.group; }};
    }
    if (S.side === 'classify' && S.km === 'rules' && S.rule != null){
      var r = CL().methods.rules.rules[S.rule]; if (r){ var bs = r.items.map(fbit);
        return {title: r.items.map(function(k){ return feat(k).label; }).join(' and '), short: 'Rule ' + (S.rule + 1), color: '#c2185b', test: function(i){ for (var q = 0; q < bs.length; q++) if (!hasF(i, bs[q])) return false; return true; }}; }
    }
    if (S.factor){ var b2 = fbit(S.factor); return {title: feat(S.factor).label, short: feat(S.factor).phrase, color: '#c2185b', test: function(i){ return hasF(i, b2); }}; }
    if (s){ var set = {}; s.members.forEach(function(i){ set[i] = 1; }); return {title: 'Crashes at ' + s.place, short: 'This spot', color: '#e8590c', test: function(i){ return !!set[i]; }}; }
    return {title: 'All crashes in ' + S.win.replace('-', '–'), short: '', color: '#2a6fdb', test: null};
  }

  // ---------------------------------------------------------------- layout and events
  function cardsRow(items){
    if (OPTS.cards) return OPTS.cards(items.map(function(c){ return ['chart', c[0], c[1], c[2]]; }));
    return '<div class="cp-kpis">'+items.map(function(c){ return '<div class="cp-kpi"><span class="cp-kt">'+esc(c[0])+'</span><span class="cp-kv">'+esc(c[1])+'</span><span class="cp-ks">'+esc(c[2])+'</span></div>'; }).join('')+'</div>';
  }
  function seg(name, items, cur, cls){
    return '<div class="cp-seg '+(cls || '')+'" role="group" aria-label="'+esc(name)+'">'+items.map(function(it){
      return '<button type="button" data-'+name+'="'+esc(it[0])+'" aria-pressed="'+(it[0] === cur)+'">'+it[1]+'</button>'; }).join('')+'</div>';
  }
  function html(){
    var top = '<h1 class="hs-h1 cp-h1">Clusters</h1>'+
      '<p class="hs-sub cp-sub">Clustering finds what kinds of crash happen. Classification finds what goes with fatal crashes (why) and with black spots (where). All of it uses crash details only, one row per crash: location is never an input, and groups are not black spots.</p>'+
      '<div class="cp-bar1">'+seg('win', WINS, S.win)+
      seg('side', [['cluster', '<b>Clustering</b><small>what kinds of crash</small>'], ['classify', '<b>Classification</b><small>why and where</small>']], S.side, 'cp-big')+'</div>'+
      '<div class="cp-bar2"><span class="cp-lab">Method</span>'+(S.side === 'cluster'
        ? seg('cm', Object.keys(CM).map(function(k){ return [k, CM[k]]; }), S.cm, 'cp-chips')
        : seg('km', Object.keys(KM).map(function(k){ return [k, KM[k]]; }), S.km, 'cp-chips'))+'</div>'+
      (S.side === 'classify' ? '<div class="cp-bar2"><span class="cp-lab">Question</span>'+seg('target', [['fatal', '<b>Why serious?</b> Fatal or not'], ['bspot', '<b>Where?</b> Black spot or not']], S.target, 'cp-chips')+'</div>' : '');
    var body;
    if (S.side === 'cluster' && S.cm === 'geo') body = studyHTML('geo') + geoHTML();
    else if (S.side === 'cluster') body = clusterSummary() + studyHTML(S.cm) + groupTiles() + mapCard() + groupDetail() + '<div class="cp-two">' + methodExtra() + agreeStrip() + '</div>' + spotLens();
    else body = classSummary() + studyHTML(S.km) + classResults() + mapCard() + factorBox() + classAgree() + spotLens();
    return '<div class="cp-wrap">' + top + body + '</div>';
  }
  function factorBox(){
    var k = S.factor; if (!k && !(S.km === 'rules' && S.rule != null)) return '';
    var c = CL(), t = S.target === 'fatal' ? 'fatal' : 'inside a black spot';
    if (S.km === 'rules' && S.rule != null){ var r = c.methods.rules.rules[S.rule];
      return '<div class="cp-card cp-wbox"><h3>Rule: '+r.items.map(function(x){ return esc(feat(x).label); }).join(' and ')+'</h3><p><b>'+pct(r.conf, 1)+'</b> of these '+fmt(r.n)+' crashes are '+t+', against <b>'+pct(c.rate, 1)+'</b> for all crashes ('+r.lift.toFixed(1)+'× as often).</p>'+
        '<h4>Actions to consider</h4><ul>'+actionsFor(r.items).map(function(a){ return '<li>'+esc(a)+'</li>'; }).join('')+'</ul></div>'; }
    var w = c.with_without[k] || {};
    return '<div class="cp-card cp-wbox"><h3>'+esc(feat(k).label)+'</h3><p>With this factor: <b>'+pct(w.on, 1)+'</b> '+t+' ('+fmt(w.n_on || 0)+' crashes). Without it: <b>'+pct(w.off, 1)+'</b>.</p>'+
      (actionsFor([k]).length ? '<h4>Actions to consider</h4><ul>'+actionsFor([k]).map(function(a){ return '<li>'+esc(a)+'</li>'; }).join('')+'</ul>' : '')+'</div>';
  }
  function bind(){
    ROOT.querySelectorAll('[data-win]').forEach(function(b){ b.onclick = function(){ S.win = b.dataset.win; S.group = null; S.factor = null; S.rule = null; S.spot = ''; draw(); }; });
    ROOT.querySelectorAll('[data-side]').forEach(function(b){ b.onclick = function(){ S.side = b.dataset.side; S.group = null; S.factor = null; S.rule = null; draw(); }; });
    ROOT.querySelectorAll('[data-cm]').forEach(function(b){ b.onclick = function(){ S.cm = b.dataset.cm; S.group = null; S.factor = null; S.studyOpen = true; draw(); }; });
    ROOT.querySelectorAll('[data-km]').forEach(function(b){ b.onclick = function(){ S.km = b.dataset.km; S.factor = null; S.rule = null; S.studyOpen = true; draw(); }; });
    ROOT.querySelectorAll('[data-target]').forEach(function(b){ b.onclick = function(){ S.target = b.dataset.target; S.factor = null; S.rule = null; draw(); }; });
    ROOT.querySelectorAll('.cp-tile').forEach(function(b){ b.onclick = function(){ var g = +b.dataset.g; S.group = S.group === g ? null : g; S.factor = null; S.spot = ''; draw(true); }; });
    ROOT.querySelectorAll('.cp-f, .cp-vote, .cp-bar.cp-click').forEach(function(b){ var go = function(){ var f = b.dataset.f; S.factor = S.factor === f ? null : f; S.rule = null; S.spot = ''; draw(true); };
      b.onclick = go; b.onkeydown = function(e){ if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); go(); } }; });
    ROOT.querySelectorAll('tr[data-r]').forEach(function(b){ var go = function(){ var r = +b.dataset.r; S.rule = S.rule === r ? null : r; S.factor = null; S.spot = ''; draw(true); };
      b.onclick = go; b.onkeydown = function(e){ if (e.key === 'Enter' || e.key === ' '){ e.preventDefault(); go(); } }; });
    var sp = ROOT.querySelector('#cp-spot'); if (sp) sp.onchange = function(){ S.spot = sp.value; S.group = null; S.factor = null; S.rule = null; draw(true, '.cp-lens'); };
    ROOT.querySelectorAll('[data-spot]').forEach(function(b){ b.onclick = function(){ S.spot = b.dataset.spot; S.group = null; S.factor = null; S.rule = null; draw(true, '.cp-lens'); }; });
    var st = ROOT.querySelector('.cp-study'); if (st) st.addEventListener('toggle', function(){ S.studyOpen = st.open; });
    // the embedded location clusters keep their algorithm picker
    var gs = ROOT.querySelector('.cp-geo select');
    if (gs){ var go = function(){ ROOT.querySelectorAll('.cp-geo .cl-alg').forEach(function(e){ e.hidden = e.dataset.alg !== gs.value; }); }; gs.onchange = go; go(); }
  }
  function draw(keepScroll, anchor){
    if (!ROOT) return;
    var sc = OPTS.scroller ? OPTS.scroller() : null, y = sc ? sc.scrollTop : 0;
    ROOT.innerHTML = html(); bind(); drawMap();
    if (sc && keepScroll) sc.scrollTop = y;
    if (anchor && sc){ var a = ROOT.querySelector(anchor); if (a){ var top = a.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 12; if (top < sc.scrollTop) sc.scrollTop = top; } }
    if (OPTS.info) OPTS.info(infoHTML());
  }

  // ---------------------------------------------------------------- right panel text
  function infoHTML(){
    var m = S.side === 'cluster' ? S.cm : S.km;
    return '<h2>Crash patterns</h2><p>Two ways to learn from Vinayan’s crash records, one crash per row. <b>Clustering</b> sorts crashes into groups of similar crashes, without being told what to look for. <b>Classification</b> learns what separates fatal from other crashes (why), or black spot crashes from others (where).</p>'+
      '<h3>How to read it</h3><p>Pick Clustering or Classification, then a method. The method study card explains the method first. Results follow: click a group, factor or rule to light up its crashes on the map. Use the Spot lens to ask why one black spot has crashes and whether its pattern is typical.</p>'+
      '<p>All results show links in police records, not proven causes. Confirm the cause on site before acting.</p>'+
      '<h3>Legend</h3><div class="hs-leg"><i style="background:#9aa0a6"></i><span><b>Grey dot</b> other crashes in the period</span></div>'+
      '<div class="hs-leg"><i style="background:#2a6fdb"></i><span><b>Coloured dot</b> crashes in the picked group, factor or rule</span></div>'+
      '<div class="hs-leg"><i style="background:#fff;border:2px solid #111;box-sizing:border-box"></i><span><b>Dark ring</b> fatal crash</span></div>'+
      '<div class="hs-leg"><i style="background:#a3e635"></i><span><b>Lime line</b> the black spot picked in the Spot lens</span></div>'+
      '<h3>Short forms</h3><dl>'+
      '<dt>LCA</dt><dd>Latent class analysis: finds hidden crash types from category data.</dd>'+
      '<dt>MCA</dt><dd>Multiple correspondence analysis: turns categories into a few number axes.</dd>'+
      '<dt>HDBSCAN</dt><dd>Finds dense crowds of points and leaves the rest as not grouped.</dd>'+
      '<dt>Gower</dt><dd>Share of columns where two crashes differ.</dd>'+
      '<dt>BIC</dt><dd>Fit score that punishes extra groups; lower is better.</dd>'+
      '<dt>ARI</dt><dd>Adjusted Rand index: agreement between two groupings, 0 = chance, 1 = same.</dd>'+
      '<dt>Odds ratio</dt><dd>How many times the odds change when a factor is present, others held fixed.</dd>'+
      '<dt>AUC</dt><dd>Model check: 0.5 is chance, 1.0 perfect.</dd>'+
      '<dt>Lift</dt><dd>Outcome share for a rule divided by the usual share.</dd>'+
      '<dt>Fatal share</dt><dd>Fatal crashes ÷ all crashes in the group.</dd>'+
      '<dt>As recorded</dt><dd>Taken from the police form as written; may be a default value.</dd></dl>';
  }

  // ---------------------------------------------------------------- public
  window.CrashPatterns = {
    render: function(root, opts){
      ROOT = root; OPTS = opts || {};
      if (!P){ root.innerHTML = '<div class="hs-note">crash_patterns.js is missing. Run pipeline/run.sh.</div>'; return; }
      SPOTS = {};
      if (!FIRST){ FIRST = true; try { var k = K(), p = k && k.P ? k.P() : null; if (p && p.from === 2021 && p.to === 2023) S.win = '2021-2023'; else if (p && p.from === 2023) S.win = '2023-2025'; } catch (e) {} }
      draw();
    },
    refresh: function(){ SPOTS = {}; draw(true); },
    resize: function(){ if (MAP) MAP.invalidateSize(); },
    destroy: function(el){ if (el && el !== ROOT) return; destroyMap(); ROOT = null; },
    infoHTML: infoHTML
  };
})();
