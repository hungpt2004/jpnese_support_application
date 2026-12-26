const JP_STATIONS = [
  {
    id: "tokyo", name: "Tokyo", nameJa: "東京", kanjichar: "東", x: 565, y: 118, lx: 10, ly: -12, anchor: "start",
    lat: 35.6812, lng: 139.7671, km: 0,
    proverb: "千里の道も一歩から", reading: "せんりのみちもいっぽから",
    proverbVi: "Hành trình ngàn dặm bắt đầu từ một bước chân.",
    vocab: [
      { ja: "出発", reading: "しゅっぱつ", vi: "Xuất phát, khởi hành" },
      { ja: "新幹線", reading: "しんかんせん", vi: "Tàu cao tốc Shinkansen" },
      { ja: "集中", reading: "しゅうちゅう", vi: "Tập trung" }
    ]
  },
  {
    id: "yokohama", name: "Yokohama", nameJa: "横浜", kanjichar: "浜", x: 532, y: 148, lx: 12, ly: 14, anchor: "start",
    lat: 35.5074, lng: 139.6176, km: 28.8,
    proverb: "継続は力なり", reading: "けいぞくはちからなり",
    proverbVi: "Kiên trì bền bỉ chính là sức mạnh.",
    vocab: [
      { ja: "港", reading: "みなと", vi: "Bến cảng" },
      { ja: "継続", reading: "けいぞく", vi: "Duy trì, tiếp tục" },
      { ja: "目標", reading: "もくひょう", vi: "Mục tiêu" }
    ]
  },
  {
    id: "shizuoka", name: "Shizuoka", nameJa: "静岡", kanjichar: "静", x: 472, y: 172, lx: 0, ly: 22, anchor: "middle",
    lat: 34.9717, lng: 138.3889, km: 180.2,
    proverb: "急がば回れ", reading: "いそがばまわれ",
    proverbVi: "Dục tốc bất đạt — càng vội càng cần đi đường chắc chắn.",
    vocab: [
      { ja: "富士山", reading: "ふじさん", vi: "Núi Phú Sĩ" },
      { ja: "緑茶", reading: "りょくちゃ", vi: "Trà xanh" },
      { ja: "丁寧", reading: "ていねい", vi: "Cẩn thận, lịch sự" }
    ]
  },
  {
    id: "nagoya", name: "Nagoya", nameJa: "名古屋", kanjichar: "名", x: 412, y: 184, lx: 0, ly: -14, anchor: "middle",
    lat: 35.1709, lng: 136.8815, km: 366.0,
    proverb: "七転び八起き", reading: "ななころびやおき",
    proverbVi: "Bảy lần ngã, tám lần đứng dậy — không bỏ cuộc trước thử thách.",
    vocab: [
      { ja: "挑戦", reading: "ちょうせん", vi: "Thử thách" },
      { ja: "努力", reading: "どりょく", vi: "Nỗ lực" },
      { ja: "技術", reading: "ぎじゅつ", vi: "Kỹ thuật" }
    ]
  },
  {
    id: "kyoto", name: "Kyoto", nameJa: "京都", kanjichar: "京", x: 348, y: 178, lx: -6, ly: -14, anchor: "middle",
    lat: 34.9858, lng: 135.7588, km: 513.6,
    proverb: "一期一会", reading: "いちごいちえ",
    proverbVi: "Nhất kỳ nhất hội — trân trọng từng khoảnh khắc gặp gỡ.",
    vocab: [
      { ja: "伝統", reading: "でんとう", vi: "Truyền thống" },
      { ja: "神社", reading: "じんじゃ", vi: "Đền Thần đạo" },
      { ja: "落ち着く", reading: "おちつく", vi: "Bình tĩnh, thư thái" }
    ]
  },
  {
    id: "osaka", name: "Osaka", nameJa: "大阪", kanjichar: "阪", x: 310, y: 198, lx: 4, ly: 22, anchor: "middle",
    lat: 34.7335, lng: 135.5003, km: 552.6,
    proverb: "笑う門には福来る", reading: "わらうかどにはふくきたる",
    proverbVi: "Nơi có tiếng cười, may mắn sẽ tìm đến.",
    vocab: [
      { ja: "活気", reading: "かっき", vi: "Sôi nổi, tràn đầy năng lượng" },
      { ja: "会話", reading: "かいわ", vi: "Hội thoại" },
      { ja: "到着", reading: "とうちゃく", vi: "Đến nơi" }
    ]
  },
  {
    id: "hiroshima", name: "Hiroshima", nameJa: "広島", kanjichar: "広", x: 224, y: 212, lx: 0, ly: -14, anchor: "middle",
    lat: 34.3977, lng: 132.4754, km: 894.2,
    proverb: "石の上にも三年", reading: "いしのうえにもさんねん",
    proverbVi: "Kiên nhẫn rèn luyện rồi sẽ gặt hái thành quả lớn.",
    vocab: [
      { ja: "平和", reading: "へいわ", vi: "Hòa bình" },
      { ja: "忍耐", reading: "にんたい", vi: "Nhẫn nại" },
      { ja: "成長", reading: "せいちょう", vi: "Trưởng thành, tiến bộ" }
    ]
  },
  {
    id: "fukuoka", name: "Fukuoka", nameJa: "福岡", kanjichar: "福", x: 142, y: 242, lx: -12, ly: 18, anchor: "end",
    lat: 33.5897, lng: 130.4207, km: 1174.9,
    proverb: "塵も積もれば山となる", reading: "ちりもつもればやまとなる",
    proverbVi: "Tích tiểu thành đại — kiến thức mỗi ngày tích lũy sẽ thành núi cao.",
    vocab: [
      { ja: "達成", reading: "たっせい", vi: "Hoàn thành mục tiêu" },
      { ja: "知識", reading: "ちしき", vi: "Kiến thức" },
      { ja: "旅", reading: "たび", vi: "Chuyến đi" }
    ]
  }
];

const VN_STATIONS = [
  {
    id: "hanoi", name: "Hà Nội", nameJa: "ハノイ", kanjichar: "河", x: 268, y: 48, lx: -14, ly: 4, anchor: "end",
    lat: 21.0245, lng: 105.8412, km: 0,
    proverb: "初心忘るべからず", reading: "しょしんわするべからず",
    proverbVi: "Đừng bao giờ quên nhiệt huyết thuở ban đầu.",
    vocab: [
      { ja: "始発", reading: "しはつ", vi: "Chuyến tàu khởi hành đầu tiên" },
      { ja: "決意", reading: "けつい", vi: "Quyết tâm" },
      { ja: "首都", reading: "しゅと", vi: "Thủ đô" }
    ]
  },
  {
    id: "ninhbinh", name: "Ninh Bình", nameJa: "ニンビン", kanjichar: "寧", x: 282, y: 86, lx: 14, ly: 4, anchor: "start",
    lat: 20.2506, lng: 105.9745, km: 115,
    proverb: "雨降って地固まる", reading: "あめふってじかたまる",
    proverbVi: "Sau cơn mưa đất lại rắn chắc — vượt qua khó khăn sẽ vững vàng hơn.",
    vocab: [
      { ja: "景色", reading: "けしき", vi: "Phong cảnh" },
      { ja: "基礎", reading: "きそ", vi: "Nền tảng cơ bản" },
      { ja: "自然", reading: "しぜん", vi: "Thiên nhiên" }
    ]
  },
  {
    id: "vinh", name: "Vinh", nameJa: "ヴィン", kanjichar: "栄", x: 268, y: 124, lx: -14, ly: 4, anchor: "end",
    lat: 18.6796, lng: 105.6813, km: 319,
    proverb: "百聞は一見に如かず", reading: "ひゃくぶんはいっけんにしかず",
    proverbVi: "Trăm nghe không bằng một thấy — hãy thực hành trực tiếp.",
    vocab: [
      { ja: "実践", reading: "じっせん", vi: "Thực hành" },
      { ja: "通過", reading: "つうか", vi: "Đi qua, vượt qua" },
      { ja: "列車", reading: "れっしゃ", vi: "Đoàn tàu" }
    ]
  },
  {
    id: "hue", name: "Huế", nameJa: "フエ", kanjichar: "古", x: 348, y: 162, lx: -12, ly: 16, anchor: "end",
    lat: 16.4581, lng: 107.5754, km: 688,
    proverb: "温故知新", reading: "おんこちしん",
    proverbVi: "Ôn cố tri tân — ôn lại kiến thức cũ để hiểu sâu điều mới.",
    vocab: [
      { ja: "歴史", reading: "れきし", vi: "Lịch sử" },
      { ja: "復習", reading: "ふくしゅう", vi: "Ôn tập" },
      { ja: "静か", reading: "しずか", vi: "Yên tĩnh" }
    ]
  },
  {
    id: "danang", name: "Đà Nẵng", nameJa: "ダナン", kanjichar: "港", x: 394, y: 184, lx: 14, ly: -6, anchor: "start",
    lat: 16.0715, lng: 108.2131, km: 791,
    proverb: "思い立ったが吉日", reading: "おもいたったがきちじつ",
    proverbVi: "Ngày bạn quyết định bắt đầu chính là ngày tốt nhất.",
    vocab: [
      { ja: "海岸", reading: "かいがん", vi: "Bờ biển" },
      { ja: "行動", reading: "こうどう", vi: "Hành động" },
      { ja: "快適", reading: "かいてき", vi: "Thoải mái, dễ chịu" }
    ]
  },
  {
    id: "nhatrang", name: "Nha Trang", nameJa: "ニャチャン", kanjichar: "海", x: 422, y: 230, lx: 14, ly: 4, anchor: "start",
    lat: 12.2481, lng: 109.1811, km: 1315,
    proverb: "習うより慣れろ", reading: "ならうよりなれろ",
    proverbVi: "Trăm hay không bằng tay quen — luyện tập nhiều sẽ thành thạo.",
    vocab: [
      { ja: "海風", reading: "うみかぜ", vi: "Gió biển" },
      { ja: "習慣", reading: "しゅうかん", vi: "Thói quen" },
      { ja: "上達", reading: "じょうたつ", vi: "Tiến bộ, thành thạo" }
    ]
  },
  {
    id: "dalat", name: "Đà Lạt", nameJa: "ダラット", kanjichar: "花", x: 368, y: 254, lx: -14, ly: 4, anchor: "end",
    lat: 11.9404, lng: 108.4583, km: 1450,
    proverb: "案ずるより産むが易し", reading: "あんずるよりうむがやすし",
    proverbVi: "Bắt tay vào làm sẽ dễ hơn là ngồi lo lắng.",
    vocab: [
      { ja: "高原", reading: "こうげん", vi: "Cao nguyên" },
      { ja: "冷静", reading: "れいせい", vi: "Điềm tĩnh" },
      { ja: "工夫", reading: "くふう", vi: "Tìm tòi sáng tạo" }
    ]
  },
  {
    id: "saigon", name: "TP.HCM", nameJa: "ホーチミン", kanjichar: "南", x: 306, y: 292, lx: 14, ly: 8, anchor: "start",
    lat: 10.7824, lng: 106.6780, km: 1726,
    proverb: "有言実行", reading: "ゆうげんじっこう",
    proverbVi: "Đã nói là làm — giữ lời hứa với mục tiêu của bản thân.",
    vocab: [
      { ja: "終着駅", reading: "しゅうちゃくえき", vi: "Ga cuối hành trình" },
      { ja: "達成感", reading: "たっせいかん", vi: "Cảm giác chinh phục" },
      { ja: "自信", reading: "じしん", vi: "Sự tự tin" }
    ]
  }
];

const RAIL_SEGMENT_ANCHORS = {
  "tokyo->yokohama": [[35.630, 139.740]],
  "yokohama->shizuoka": [[35.252, 139.155], [35.118, 138.910], [35.140, 138.660]],
  "shizuoka->nagoya": [[34.703, 137.734], [34.763, 137.382]],
  "nagoya->kyoto": [[35.314, 136.290], [35.090, 135.980]],
  "kyoto->osaka": [[34.860, 135.630]],
  "osaka->hiroshima": [[34.689, 135.195], [34.827, 134.691], [34.666, 133.918], [34.489, 133.361]],
  "hiroshima->fukuoka": [[34.053, 131.564], [33.887, 130.882]],
  "hanoi->ninhbinh": [[20.538, 105.913]],
  "ninhbinh->vinh": [[19.806, 105.776]],
  "vinh->hue": [[17.468, 106.622], [16.816, 107.100]],
  "hue->danang": [[16.210, 108.130]],
  "danang->nhatrang": [[15.120, 108.792], [13.782, 109.219], [13.095, 109.296]],
  "nhatrang->dalat": [[12.010, 108.840]],
  "dalat->saigon": [[11.350, 107.820], [10.945, 106.824]]
};

const STAMP_INTERVAL_SECONDS = 300; // 5 minutes per station stamp unlock

const studyExtras = {
  createCountry: "JP",
  roomCountry: "JP",
  originStation: "tokyo",
  destinationStation: "osaka",
  selectedWisdomStationId: null,
  timerTargetSeconds: 25 * 60,
  ambientCtx: null,
  ambientGain: null,
  ambientSource: null,
  ambientInterval: null,
  cartoApiKey: "",
  leafletMap: null,
  leafletLayerGroup: null,
  leafletTrainMarker: null,
  leafletBgLine: null,
  leafletDoneLine: null,
  leafletFlowLine: null,
  leafletStationMarkers: [],
  routeSignature: "",
  denseGeoPath: [],
  followTrain: true,
  visualRatio: 0,
  targetRatio: 0,
  lastVisualLatLng: null,
  lastPanAt: 0,
  animFrameId: null,
  timerDurationSeconds: 25 * 60,
  routeProgress: 0,
  timerStartProgress: 0,
  timerTargetProgress: 0,
  expiredNotified: false,
  realtimeBound: false
};

function stationsForCountry(country) {
  return String(country || "JP").toUpperCase() === "VN" ? VN_STATIONS : JP_STATIONS;
}

function stationById(country, id) {
  const list = stationsForCountry(country);
  return list.find((s) => s.id === id) || list[0];
}

function buildRouteStations(country, originId, destId) {
  const list = stationsForCountry(country);
  const i1 = list.findIndex((s) => s.id === originId);
  const i2 = list.findIndex((s) => s.id === destId);
  const start = i1 >= 0 ? i1 : 0;
  const end = i2 >= 0 ? i2 : list.length - 1;
  if (start === end) return [list[0], list[list.length - 1]];
  if (start < end) return list.slice(start, end + 1);
  return list.slice(end, start + 1).reverse();
}

function buildRealisticGeoPath(route) {
  if (!route.length) return [];
  const raw = [];
  for (let i = 0; i < route.length; i++) {
    const curr = route[i];
    raw.push([curr.lat, curr.lng]);
    if (i < route.length - 1) {
      const next = route[i + 1];
      const forwardKey = `${curr.id}->${next.id}`;
      const reverseKey = `${next.id}->${curr.id}`;
      if (RAIL_SEGMENT_ANCHORS[forwardKey]) {
        raw.push(...RAIL_SEGMENT_ANCHORS[forwardKey]);
      } else if (RAIL_SEGMENT_ANCHORS[reverseKey]) {
        raw.push(...[...RAIL_SEGMENT_ANCHORS[reverseKey]].reverse());
      }
    }
  }
  if (raw.length < 2) return raw;

  // Catmull-Rom smooth subdivision for realistic curving railway tracks
  const smooth = [];
  const stepsPerSeg = 14;
  for (let i = 0; i < raw.length - 1; i++) {
    const p0 = raw[Math.max(0, i - 1)];
    const p1 = raw[i];
    const p2 = raw[i + 1];
    const p3 = raw[Math.min(raw.length - 1, i + 2)];
    for (let step = 0; step < stepsPerSeg; step++) {
      const t = step / stepsPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      const lat = 0.5 * (
        (2 * p1[0])
        + (-p0[0] + p2[0]) * t
        + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2
        + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3
      );
      const lng = 0.5 * (
        (2 * p1[1])
        + (-p0[1] + p2[1]) * t
        + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2
        + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3
      );
      smooth.push([lat, lng]);
    }
  }
  smooth.push(raw[raw.length - 1]);
  return smooth;
}

function sampleGeoPath(path, ratio) {
  if (!path.length) return { latlng: [35.68, 139.76], nextLatLng: [35.68, 139.76], donePath: [] };
  if (path.length === 1 || ratio <= 0) {
    return { latlng: path[0], nextLatLng: path[Math.min(1, path.length - 1)], donePath: [path[0]] };
  }
  if (ratio >= 1) {
    return { latlng: path[path.length - 1], nextLatLng: path[path.length - 1], prevLatLng: path[path.length - 2], donePath: path };
  }

  const segLengths = [];
  let total = 0;
  for (let i = 0; i < path.length - 1; i++) {
    const len = Math.hypot(path[i + 1][0] - path[i][0], path[i + 1][1] - path[i][1]);
    segLengths.push(len);
    total += len;
  }

  let target = ratio * total;
  const donePath = [path[0]];
  for (let i = 0; i < segLengths.length; i++) {
    if (target <= segLengths[i] || i === segLengths.length - 1) {
      const local = segLengths[i] > 0 ? target / segLengths[i] : 0;
      const lat = path[i][0] + (path[i + 1][0] - path[i][0]) * local;
      const lng = path[i][1] + (path[i + 1][1] - path[i][1]) * local;
      const latlng = [lat, lng];
      donePath.push(latlng);
      return {
        latlng,
        prevLatLng: path[i],
        nextLatLng: path[i + 1],
        donePath
      };
    }
    donePath.push(path[i + 1]);
    target -= segLengths[i];
  }
  return { latlng: path[path.length - 1], prevLatLng: path[path.length - 2], nextLatLng: path[path.length - 1], donePath: path };
}

function getTrainMarkerSvg(country, flipY = false) {
  const transform = flipY ? "scale(1,-1)" : "";
  if (country === "VN") {
    return `
      <div class="leaflet-train-badge is-vn">
        <span class="leaflet-train-halo"></span>
        <svg viewBox="0 0 64 28" width="54" height="24" class="leaflet-train-svg">
          <g transform="translate(32,14) ${transform} translate(-32,-14)">
            <rect x="4" y="6" width="50" height="16" rx="4" fill="#b9323a" stroke="#18223d" stroke-width="1.8"/>
            <rect x="8" y="13" width="44" height="3.2" fill="#f2c44d"/>
            <polygon points="50,6 60,11 60,22 50,22" fill="#1f3b73" stroke="#18223d" stroke-width="1.6"/>
            <rect x="51" y="9" width="6" height="5" rx="1" fill="#dbeafe"/>
            <circle cx="59" cy="18" r="2.2" fill="#ffe680"/>
            <circle cx="14" cy="10" r="1.8" fill="#ffe680"/>
            <rect x="19" y="8" width="6" height="4" rx="1" fill="#f8fafc"/>
            <rect x="28" y="8" width="6" height="4" rx="1" fill="#f8fafc"/>
            <rect x="37" y="8" width="6" height="4" rx="1" fill="#f8fafc"/>
          </g>
        </svg>
      </div>`;
  }
  return `
    <div class="leaflet-train-badge is-jp">
      <span class="leaflet-train-halo"></span>
      <svg viewBox="0 0 72 26" width="62" height="23" class="leaflet-train-svg">
        <g transform="translate(36,13) ${transform} translate(-36,-13)">
          <path d="M4,6 L48,6 C58,6 66,11 69,16 C69,19 66,21 61,21 L4,21 Z" fill="#ffffff" stroke="#1f3b8c" stroke-width="1.8"/>
          <path d="M4,14.5 L67,14.5" stroke="#1f53b5" stroke-width="2.4"/>
          <path d="M4,17.5 L65,17.5" stroke="#3c7be0" stroke-width="1.2"/>
          <path d="M48,8 L59,11.5 L53,13 L48,13 Z" fill="#1e293b"/>
          <rect x="10" y="9.5" width="7" height="3.2" rx="1" fill="#334155"/>
          <rect x="20" y="9.5" width="7" height="3.2" rx="1" fill="#334155"/>
          <rect x="30" y="9.5" width="7" height="3.2" rx="1" fill="#334155"/>
          <rect x="40" y="9.5" width="6" height="3.2" rx="1" fill="#334155"/>
          <circle cx="65" cy="17.5" r="2" fill="#fde68a"/>
        </g>
      </svg>
    </div>`;
}

function getPanoramicTrainSvg(country) {
  if (country === "VN") {
    return `
      <svg viewBox="0 0 260 54" width="260" height="54" class="panoramic-train-svg">
        <g class="train-smoke">
          <circle cx="32" cy="12" r="4" fill="rgba(255,255,255,0.6)"/>
          <circle cx="20" cy="8" r="5.5" fill="rgba(255,255,255,0.4)"/>
          <circle cx="8" cy="5" r="6.5" fill="rgba(255,255,255,0.22)"/>
        </g>
        <!-- Coach Car -->
        <rect x="2" y="16" width="114" height="28" rx="4" fill="#1c3b72" stroke="#0f172a" stroke-width="1.5"/>
        <rect x="2" y="29" width="114" height="4" fill="#f3c64f"/>
        <rect x="12" y="20" width="14" height="7" rx="1.5" fill="#e0f2fe"/>
        <rect x="32" y="20" width="14" height="7" rx="1.5" fill="#e0f2fe"/>
        <rect x="52" y="20" width="14" height="7" rx="1.5" fill="#e0f2fe"/>
        <rect x="72" y="20" width="14" height="7" rx="1.5" fill="#e0f2fe"/>
        <rect x="92" y="20" width="14" height="7" rx="1.5" fill="#e0f2fe"/>
        <!-- Coupler -->
        <rect x="116" y="33" width="8" height="4" fill="#334155"/>
        <!-- D19E Locomotive -->
        <path d="M124,14 L232,14 L250,24 L250,44 L124,44 Z" fill="#bd2f38" stroke="#0f172a" stroke-width="1.6"/>
        <rect x="124" y="29" width="126" height="4.5" fill="#f3c64f"/>
        <path d="M222,16 L246,24 L236,27 L222,27 Z" fill="#1e293b"/>
        <circle cx="144" cy="23" r="4" fill="#f3c64f"/>
        <text x="144" y="25.5" text-anchor="middle" font-size="6.5" fill="#bd2f38" font-weight="800">★</text>
        <rect x="160" y="19" width="16" height="7" rx="1.5" fill="#1e293b"/>
        <rect x="184" y="19" width="16" height="7" rx="1.5" fill="#1e293b"/>
        <!-- Headlight beam -->
        <polygon points="250,35 280,29 280,43" fill="rgba(255,236,153,0.45)"/>
        <circle cx="249" cy="37" r="2.6" fill="#fef08a"/>
        <!-- Bogies & Spinning Wheels -->
        <g class="train-wheel" style="transform-origin:24px 47px"><circle cx="24" cy="47" r="4.5" fill="#334155" stroke="#0f172a" stroke-width="1.4"/><line x1="20" y1="47" x2="28" y2="47" stroke="#cbd5e1" stroke-width="1.2"/></g>
        <g class="train-wheel" style="transform-origin:42px 47px"><circle cx="42" cy="47" r="4.5" fill="#334155" stroke="#0f172a" stroke-width="1.4"/><line x1="38" y1="47" x2="46" y2="47" stroke="#cbd5e1" stroke-width="1.2"/></g>
        <g class="train-wheel" style="transform-origin:94px 47px"><circle cx="94" cy="47" r="4.5" fill="#334155" stroke="#0f172a" stroke-width="1.4"/><line x1="90" y1="47" x2="98" y2="47" stroke="#cbd5e1" stroke-width="1.2"/></g>
        <g class="train-wheel" style="transform-origin:146px 47px"><circle cx="146" cy="47" r="5" fill="#334155" stroke="#0f172a" stroke-width="1.4"/><line x1="142" y1="47" x2="150" y2="47" stroke="#cbd5e1" stroke-width="1.2"/></g>
        <g class="train-wheel" style="transform-origin:166px 47px"><circle cx="166" cy="47" r="5" fill="#334155" stroke="#0f172a" stroke-width="1.4"/><line x1="162" y1="47" x2="170" y2="47" stroke="#cbd5e1" stroke-width="1.2"/></g>
        <g class="train-wheel" style="transform-origin:222px 47px"><circle cx="222" cy="47" r="5" fill="#334155" stroke="#0f172a" stroke-width="1.4"/><line x1="218" y1="47" x2="226" y2="47" stroke="#cbd5e1" stroke-width="1.2"/></g>
      </svg>`;
  }
  return `
    <svg viewBox="0 0 280 54" width="280" height="54" class="panoramic-train-svg">
      <!-- Pantograph -->
      <polyline points="82,16 90,7 98,16" fill="none" stroke="#475569" stroke-width="1.6"/>
      <line x1="84" y1="7" x2="96" y2="7" stroke="#1e293b" stroke-width="2"/>
      <!-- Rear Passenger Car -->
      <rect x="4" y="16" width="108" height="27" rx="4" fill="#ffffff" stroke="#1e3a8a" stroke-width="1.5"/>
      <rect x="4" y="31" width="108" height="4" fill="#1d4ed8"/>
      <rect x="4" y="36" width="108" height="1.8" fill="#60a5fa"/>
      <rect x="14" y="21" width="14" height="7" rx="1.5" fill="#1e293b"/>
      <rect x="34" y="21" width="14" height="7" rx="1.5" fill="#1e293b"/>
      <rect x="54" y="21" width="14" height="7" rx="1.5" fill="#1e293b"/>
      <rect x="74" y="21" width="14" height="7" rx="1.5" fill="#1e293b"/>
      <rect x="94" y="21" width="12" height="7" rx="1.5" fill="#1e293b"/>
      <!-- Articulated Vestibule -->
      <rect x="112" y="19" width="7" height="22" fill="#334155"/>
      <!-- N700S Aerodynamic Lead Car -->
      <path d="M119,16 L212,16 C238,16 261,27 272,37 C273,41 267,43 257,43 L119,43 Z" fill="#ffffff" stroke="#1e3a8a" stroke-width="1.6"/>
      <path d="M119,31 L262,31" stroke="#1d4ed8" stroke-width="4"/>
      <path d="M119,36.5 L268,36.5" stroke="#60a5fa" stroke-width="1.8"/>
      <path d="M214,19 L240,26 L224,28 L214,28 Z" fill="#0f172a"/>
      <rect x="130" y="21" width="14" height="6.5" rx="1.5" fill="#1e293b"/>
      <rect x="150" y="21" width="14" height="6.5" rx="1.5" fill="#1e293b"/>
      <rect x="170" y="21" width="14" height="6.5" rx="1.5" fill="#1e293b"/>
      <rect x="190" y="21" width="14" height="6.5" rx="1.5" fill="#1e293b"/>
      <!-- Headlight -->
      <polygon points="270,37 296,32 296,43" fill="rgba(254,240,138,0.48)"/>
      <circle cx="268" cy="38" r="2.2" fill="#fef08a"/>
      <!-- Bogies -->
      <g class="train-wheel" style="transform-origin:24px 46px"><circle cx="24" cy="46" r="4.2" fill="#334155" stroke="#0f172a" stroke-width="1.3"/><line x1="20" y1="46" x2="28" y2="46" stroke="#e2e8f0" stroke-width="1.2"/></g>
      <g class="train-wheel" style="transform-origin:92px 46px"><circle cx="92" cy="46" r="4.2" fill="#334155" stroke="#0f172a" stroke-width="1.3"/><line x1="88" y1="46" x2="96" y2="46" stroke="#e2e8f0" stroke-width="1.2"/></g>
      <g class="train-wheel" style="transform-origin:140px 46px"><circle cx="140" cy="46" r="4.2" fill="#334155" stroke="#0f172a" stroke-width="1.3"/><line x1="136" y1="46" x2="144" y2="46" stroke="#e2e8f0" stroke-width="1.2"/></g>
      <g class="train-wheel" style="transform-origin:216px 46px"><circle cx="216" cy="46" r="4.2" fill="#334155" stroke="#0f172a" stroke-width="1.3"/><line x1="212" y1="46" x2="220" y2="46" stroke="#e2e8f0" stroke-width="1.2"/></g>
    </svg>`;
}

function bindStudyRoomExtras() {
  document.querySelectorAll("[data-map-country]").forEach((btn) => {
    btn.addEventListener("click", () => setCreateMapCountry(btn.dataset.mapCountry));
  });

  $("#room-origin-select")?.addEventListener("change", updateCreateRoutePreview);
  $("#room-destination-select")?.addEventListener("change", updateCreateRoutePreview);

  $("#map-follow-btn")?.addEventListener("click", () => {
    studyExtras.followTrain = true;
    $("#map-follow-btn")?.classList.add("is-active");
    $("#map-fit-btn")?.classList.remove("is-active");
    if (studyExtras.leafletMap && studyExtras.lastVisualLatLng) {
      studyExtras.leafletMap.panTo(studyExtras.lastVisualLatLng, { animate: true, duration: 0.6 });
    }
  });

  $("#map-fit-btn")?.addEventListener("click", () => {
    studyExtras.followTrain = false;
    $("#map-fit-btn")?.classList.add("is-active");
    $("#map-follow-btn")?.classList.remove("is-active");
    if (studyExtras.leafletMap && studyExtras.denseGeoPath.length > 1) {
      studyExtras.leafletMap.fitBounds(L.latLngBounds(studyExtras.denseGeoPath), { padding: [36, 36], animate: true });
    }
  });

  document.querySelectorAll("[data-timer-preset]").forEach((button) => {
    button.addEventListener("click", () => {
      const minutes = Number(button.dataset.timerPreset);
      const select = $("#room-timer-minutes");
      if (select) select.value = String(minutes);
      document.querySelectorAll("[data-timer-preset]").forEach((chip) => {
        chip.classList.toggle("is-active", chip === button);
      });
      if (!state.roomTimerRunning) {
        state.roomTimerCanContinue = false;
        studyExtras.timerTargetSeconds = minutes * 60;
        if (!state.roomTimerSeconds) state.roomTimerSeconds = minutes * 60;
        updateZenClockRing(state.roomTimerSeconds, studyExtras.timerTargetSeconds);
      }
    });
  });

  $("#study-ambient-sound")?.addEventListener("change", (event) => {
    setAmbientStudySound(event.target.value);
  });

  $("#study-cheer-btn")?.addEventListener("click", launchStudyCheer);
  bindStudyRoomRealtime();

  $("#station-stamps-grid")?.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-stamp-id]");
    if (!btn || btn.disabled) return;
    studyExtras.selectedWisdomStationId = btn.dataset.stampId;
    const elapsed = Math.max(0, Math.floor((Date.now() - (state.roomTotalSnapshotAt || Date.now())) / 1000));
    const projectedTotal = state.roomTotalStudySeconds + (elapsed * (state.roomActiveCount || 0));
    renderStationStamps(projectedTotal, state.roomGoalHours);
  });

  $("#station-wisdom-card")?.addEventListener("click", (event) => {
    const speakBtn = event.target.closest("[data-speak-ja]");
    if (!speakBtn) return;
    if (typeof speakJapaneseText === "function") {
      speakJapaneseText(speakBtn.dataset.speakJa);
    } else if ("speechSynthesis" in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(speakBtn.dataset.speakJa);
      u.lang = "ja-JP";
      window.speechSynthesis.speak(u);
    }
  });

  setCreateMapCountry("JP");
}

function setCreateMapCountry(country) {
  studyExtras.createCountry = country === "VN" ? "VN" : "JP";
  const hidden = $("#room-map-country");
  if (hidden) hidden.value = studyExtras.createCountry;

  document.querySelectorAll("[data-map-country]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.mapCountry === studyExtras.createCountry);
  });

  const stations = stationsForCountry(studyExtras.createCountry);
  const originSelect = $("#room-origin-select");
  const destSelect = $("#room-destination-select");
  if (!originSelect || !destSelect) return;

  const optionsHtml = stations.map((s) => `<option value="${s.id}">${escapeHtml(s.name)} (${escapeHtml(s.nameJa)})</option>`).join("");
  originSelect.innerHTML = optionsHtml;
  destSelect.innerHTML = optionsHtml;
  originSelect.value = stations[0].id;
  destSelect.value = studyExtras.createCountry === "JP" ? "osaka" : "saigon";
  updateCreateRoutePreview();
}

function updateCreateRoutePreview() {
  const originId = $("#room-origin-select")?.value;
  const destId = $("#room-destination-select")?.value;
  const preview = $("#room-route-preview");
  if (!preview) return;
  if (originId === destId) {
    preview.textContent = "⚠ Điểm đi và điểm đến phải khác nhau.";
    return;
  }
  const route = buildRouteStations(studyExtras.createCountry, originId, destId);
  const icon = studyExtras.createCountry === "VN" ? "🚂" : "🚄";
  preview.textContent = `${icon} Tuyến dự kiến (${route.length} ga): ${route.map((s) => s.name).join(" → ")}`;
}

function setAmbientStudySound(mode) {
  stopAmbientStudySound();
  if (mode === "off") return;
  const AudioContextClass = window.AudioContext || window.webkitAudioContext;
  if (!AudioContextClass) {
    toast("Trình duyệt không hỗ trợ tạo âm thanh nền.", "error");
    return;
  }
  try {
    const ctx = studyExtras.ambientCtx || new AudioContextClass();
    studyExtras.ambientCtx = ctx;
    if (ctx.state === "suspended") ctx.resume();

    const bufferSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = mode === "rain" ? (lastOut + 0.06 * white) / 1.06 : (lastOut + 0.025 * white) / 1.025;
      lastOut = data[i];
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = mode === "rain" ? 1100 : mode === "train" ? 280 : 420;

    const gain = ctx.createGain();
    gain.gain.value = mode === "rain" ? 0.13 : mode === "train" ? 0.16 : 0.16;

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();

    studyExtras.ambientSource = noise;
    studyExtras.ambientGain = gain;

    if (mode === "train") {
      studyExtras.ambientInterval = setInterval(() => {
        if (!studyExtras.ambientCtx || !studyExtras.ambientGain) return;
        const now = ctx.currentTime;
        [0, 0.16].forEach((offset) => {
          const osc = ctx.createOscillator();
          const pulseGain = ctx.createGain();
          osc.type = "triangle";
          osc.frequency.setValueAtTime(92, now + offset);
          pulseGain.gain.setValueAtTime(0.001, now + offset);
          pulseGain.gain.exponentialRampToValueAtTime(0.05, now + offset + 0.02);
          pulseGain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);
          osc.connect(pulseGain);
          pulseGain.connect(ctx.destination);
          osc.start(now + offset);
          osc.stop(now + offset + 0.1);
        });
      }, 1250);
    }
  } catch {
    toast("Không thể bật âm thanh nền.", "error");
  }
}

function stopAmbientStudySound() {
  clearInterval(studyExtras.ambientInterval);
  studyExtras.ambientInterval = null;
  try {
    if (studyExtras.ambientSource) {
      studyExtras.ambientSource.stop();
      studyExtras.ambientSource.disconnect();
    }
    if (studyExtras.ambientGain) {
      studyExtras.ambientGain.disconnect();
    }
  } catch {
    // ignore cleanup errors
  }
  studyExtras.ambientSource = null;
  studyExtras.ambientGain = null;
}

function bindStudyRoomRealtime() {
  if (studyExtras.realtimeBound || !window.kotobaRealtime) return;
  studyExtras.realtimeBound = true;
  window.kotobaRealtime.on("study-room-update", (msg) => {
    if (!state.currentStudyRoomId || Number(msg.roomId) !== Number(state.currentStudyRoomId)) return;
    renderStudyRoom(msg);
  });
  window.kotobaRealtime.on("study-room-deleted", (msg) => {
    if (!state.currentStudyRoomId || Number(msg.roomId) !== Number(state.currentStudyRoomId)) return;
    toast("Phòng học đã đóng vì không còn thành viên.", "info");
    state.currentStudyRoomId = null;
    showStudyRoomLobby();
  });
  window.kotobaRealtime.on("study-cheer", (msg) => {
    if (!state.currentStudyRoomId || Number(msg.roomId) !== Number(state.currentStudyRoomId)) return;
    spawnStudyCheerFloat(msg.phrase || "ファイト！ 💪");
  });
}

function spawnStudyCheerFloat(phrase) {
  const layer = $("#journey-cheer-layer");
  if (!layer) return;
  const badge = document.createElement("span");
  badge.className = "cheer-float";
  badge.textContent = phrase;
  badge.style.left = `${14 + Math.random() * 68}%`;
  layer.appendChild(badge);
  setTimeout(() => badge.remove(), 2200);
}

function launchStudyCheer() {
  const phrases = [
    "ファイト！ 💪",
    "次の駅へ！ 🚄",
    "集中すごい！ 🔥",
    "頑張ろう！ ✨",
    "いい調子！ 🌸"
  ];
  const phrase = phrases[Math.floor(Math.random() * phrases.length)];
  if (window.kotobaRealtime?.isConnected() && state.currentStudyRoomId) {
    window.kotobaRealtime.send({ type: "study-cheer", roomId: state.currentStudyRoomId, phrase });
  } else {
    spawnStudyCheerFloat(phrase);
  }
}

function formatStudyDuration(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const remaining = total % 60;
  return hours
    ? `${hours} giờ ${String(minutes).padStart(2, "0")} phút ${String(remaining).padStart(2, "0")} giây`
    : `${minutes} phút ${String(remaining).padStart(2, "0")} giây`;
}

function updateZenClockRing(remaining, targetSeconds) {
  const ring = $("#zen-ring-progress");
  if (!ring) return;
  const circumference = 452.39;
  const denom = Math.max(60, targetSeconds || 25 * 60);
  const ratio = state.roomTimerRunning || remaining > 0 ? Math.max(0, Math.min(1, remaining / denom)) : 1;
  ring.style.strokeDashoffset = String((circumference * (1 - ratio)).toFixed(2));

  const card = $("#zen-clock-card");
  if (card) card.classList.toggle("is-running", state.roomTimerRunning);
  const stateEl = $("#zen-clock-state");
  const subEl = $("#zen-clock-sub");
  if (stateEl) stateEl.textContent = state.roomTimerRunning ? "集中" : "禅";
  if (subEl) subEl.textContent = state.roomTimerRunning ? "Đang tập trung cao độ" : remaining > 0 ? "Đang tạm dừng" : "Sẵn sàng khởi hành";
}

function interpolateRoutePosition(route, ratio) {
  if (!route.length) return { x: 0, y: 0 };
  if (route.length === 1 || ratio <= 0) return { x: route[0].x, y: route[0].y };
  if (ratio >= 1) return { x: route[route.length - 1].x, y: route[route.length - 1].y };

  const segLengths = [];
  let totalLen = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const dx = route[i + 1].x - route[i].x;
    const dy = route[i + 1].y - route[i].y;
    const len = Math.hypot(dx, dy);
    segLengths.push(len);
    totalLen += len;
  }

  let targetDist = ratio * totalLen;
  for (let i = 0; i < segLengths.length; i++) {
    if (targetDist <= segLengths[i] || i === segLengths.length - 1) {
      const localRatio = segLengths[i] > 0 ? targetDist / segLengths[i] : 0;
      return {
        x: route[i].x + (route[i + 1].x - route[i].x) * localRatio,
        y: route[i].y + (route[i + 1].y - route[i].y) * localRatio
      };
    }
    targetDist -= segLengths[i];
  }
  return { x: route[route.length - 1].x, y: route[route.length - 1].y };
}

function ensureLeafletRouteMap(country, route, totalSeconds, goalHours) {
  const mapEl = $("#journey-leaflet-map");
  if (!mapEl || typeof window.L === "undefined") return false;

  mapEl.hidden = false;
  if ($("#map-svg-jp")) $("#map-svg-jp").hidden = true;
  if ($("#map-svg-vn")) $("#map-svg-vn").hidden = true;

  if (!studyExtras.leafletMap) {
    studyExtras.leafletMap = L.map(mapEl, {
      zoomControl: true,
      scrollWheelZoom: false,
      attributionControl: true
    });
    studyExtras.leafletMap.attributionControl?.setPrefix(false);
    const keyQuery = studyExtras.cartoApiKey
      ? `?key=${encodeURIComponent(studyExtras.cartoApiKey)}`
      : "";
    L.tileLayer(`https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png${keyQuery}`, {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions" target="_blank" rel="noopener noreferrer">CARTO</a>',
      subdomains: "abcd",
      maxZoom: 14,
      minZoom: 4
    }).addTo(studyExtras.leafletMap);
    studyExtras.leafletLayerGroup = L.layerGroup().addTo(studyExtras.leafletMap);
    studyExtras.leafletMap.on("dragstart", () => {
      studyExtras.followTrain = false;
      $("#map-follow-btn")?.classList.remove("is-active");
      $("#map-fit-btn")?.classList.add("is-active");
    });
  }

  const sig = `${country}:${route.map((s) => s.id).join("-")}`;
  const isVn = country === "VN";
  const accentColor = isVn ? "#c6393f" : "#1f53b5";

  if (studyExtras.routeSignature !== sig) {
    studyExtras.routeSignature = sig;
    studyExtras.denseGeoPath = buildRealisticGeoPath(route);
    studyExtras.leafletLayerGroup.clearLayers();
    studyExtras.leafletStationMarkers = [];

    // Outer rail sleeper halo + unvisited dashed track
    L.polyline(studyExtras.denseGeoPath, {
      color: "#cbd5e1",
      weight: 8,
      opacity: 0.55,
      lineCap: "round",
      lineJoin: "round"
    }).addTo(studyExtras.leafletLayerGroup);

    studyExtras.leafletBgLine = L.polyline(studyExtras.denseGeoPath, {
      color: "#64748b",
      weight: 3.5,
      dashArray: "7 7",
      opacity: 0.85,
      lineCap: "round",
      lineJoin: "round"
    }).addTo(studyExtras.leafletLayerGroup);

    studyExtras.leafletDoneLine = L.polyline([], {
      color: accentColor,
      weight: 5.5,
      opacity: 0.96,
      lineCap: "round",
      lineJoin: "round"
    }).addTo(studyExtras.leafletLayerGroup);

    studyExtras.leafletFlowLine = L.polyline([], {
      color: "#fbbf24",
      weight: 2.5,
      dashArray: "8 14",
      opacity: 0.95,
      className: "leaflet-rail-flow"
    }).addTo(studyExtras.leafletLayerGroup);

    // Station nodes
    route.forEach((station, idx) => {
      const icon = L.divIcon({
        className: "leaflet-station-icon",
        html: `<div class="l-station-dot" data-station-idx="${idx}"><span>${escapeHtml(station.kanjichar)}</span></div><div class="l-station-label">${escapeHtml(station.name)}</div>`,
        iconSize: [24, 24],
        iconAnchor: [12, 12]
      });
      const marker = L.marker([station.lat, station.lng], { icon, interactive: true })
        .bindTooltip(`<strong>${escapeHtml(station.name)} (${escapeHtml(station.nameJa)})</strong><br><small>${escapeHtml(station.proverbVi)}</small>`, {
          direction: "top",
          offset: [0, -10]
        })
        .addTo(studyExtras.leafletLayerGroup);
      studyExtras.leafletStationMarkers.push({ marker, station, idx });
    });

    const trainIcon = L.divIcon({
      className: "leaflet-train-marker",
      html: getTrainMarkerSvg(country, false),
      iconSize: [64, 28],
      iconAnchor: [32, 14]
    });
    studyExtras.leafletTrainMarker = L.marker(studyExtras.denseGeoPath[0], {
      icon: trainIcon,
      zIndexOffset: 900
    }).addTo(studyExtras.leafletLayerGroup);

    studyExtras.leafletMap.fitBounds(L.latLngBounds(studyExtras.denseGeoPath), { padding: [36, 36] });
    requestAnimationFrame(() => studyExtras.leafletMap?.invalidateSize());
    setTimeout(() => studyExtras.leafletMap?.invalidateSize(), 180);
  }

  // Update station unlock classes
  const liveRatio = currentLiveTrainRatio();
  const segCount = Math.max(1, route.length - 1);
  let foundNext = false;
  studyExtras.leafletStationMarkers.forEach(({ marker, idx }) => {
    const el = marker.getElement();
    if (!el) return;
    const unlocked = idx === 0 || liveRatio >= (idx / segCount) - 0.005 || totalSeconds >= idx * STAMP_INTERVAL_SECONDS;
    const dot = el.querySelector(".l-station-dot");
    if (dot) {
      dot.classList.toggle("is-unlocked", unlocked);
      const isNext = !unlocked && !foundNext;
      if (isNext) foundNext = true;
      dot.classList.toggle("is-next", isNext);
    }
  });

  return true;
}

function isTrainCurrentlyRunning() {
  return Boolean(
    state.currentStudyRoomId
    && state.roomTimerRunning
    && state.roomTimerEndsAt > Date.now()
    && (Number(state.roomActiveCount) || 0) > 0
  );
}

function currentLiveTrainRatio() {
  if (!isTrainCurrentlyRunning()) {
    return Math.max(0, Math.min(1, Number(studyExtras.routeProgress) || 0));
  }
  const remainingMs = Math.max(0, state.roomTimerEndsAt - Date.now());
  const durationMs = Math.max(1000, (Number(studyExtras.timerDurationSeconds) || 1500) * 1000);
  const fraction = Math.max(0, Math.min(1, 1 - remainingMs / durationMs));
  const startP = Math.max(0, Math.min(1, Number(studyExtras.timerStartProgress) || 0));
  const targetP = Math.max(startP, Math.min(1, Number(studyExtras.timerTargetProgress) || Math.min(1, startP + 0.2)));
  return Math.max(0, Math.min(1, startP + (targetP - startP) * fraction));
}

function updatePanoramicStage(country, isMoving, speedKmh) {
  const stage = $("#train-motion-stage");
  if (!stage) return;
  const normalized = country === "VN" ? "VN" : "JP";
  if (stage.dataset.country !== normalized) {
    stage.dataset.country = normalized;
    const unit = $("#scenery-train-unit");
    if (unit) unit.innerHTML = getPanoramicTrainSvg(normalized);
  } else if (!$("#scenery-train-unit")?.innerHTML.trim()) {
    $("#scenery-train-unit").innerHTML = getPanoramicTrainSvg(normalized);
  }

  stage.classList.toggle("is-traveling", isMoving);
  const caption = $("#scenery-caption");
  if (caption) {
    caption.textContent = normalized === "VN"
      ? (isMoving ? `🚂 Tàu Thống Nhất SE1 · ${speedKmh} km/h` : "🚂 Tàu Thống Nhất SE1 · Đang dừng ga (chọn giờ để chạy)")
      : (isMoving ? `🚄 N700S Shinkansen · ${speedKmh} km/h` : "🚄 N700S Shinkansen · Đang dừng ga (chọn giờ để chạy)");
  }
}

function startTrainAnimationLoop() {
  if (studyExtras.animFrameId) return;
  const step = (now) => {
    if (!state.currentStudyRoomId || $("#study-room-detail")?.hidden) {
      studyExtras.animFrameId = null;
      return;
    }

    const wasRunning = state.roomTimerRunning;
    const isMoving = isTrainCurrentlyRunning();
    const targetRatio = currentLiveTrainRatio();

    if (wasRunning && !isMoving && state.roomTimerEndsAt > 0 && state.roomTimerEndsAt <= Date.now()) {
      state.roomTimerRunning = false;
      state.roomTimerSeconds = 0;
      studyExtras.routeProgress = Math.max(studyExtras.routeProgress, Number(studyExtras.timerTargetProgress) || targetRatio);
      if (!studyExtras.expiredNotified) {
        studyExtras.expiredNotified = true;
        toast("🚉 Hết giờ đếm ngược — Tàu đã dừng ga! Hãy chọn thời gian học tiếp để chạy tiếp.", "info", 4500);
        refreshStudyRoom();
      }
    }

    if (Math.abs(targetRatio - studyExtras.visualRatio) > 0.25 || !isMoving) {
      studyExtras.visualRatio = targetRatio;
    } else {
      studyExtras.visualRatio += (targetRatio - studyExtras.visualRatio) * 0.2;
    }

    const route = buildRouteStations(studyExtras.roomCountry, studyExtras.originStation, studyExtras.destinationStation);
    const totalRouteKm = Math.abs((route[route.length - 1]?.km || 0) - (route[0]?.km || 0)) || 500;
    const overallPct = Math.min(100, studyExtras.visualRatio * 100);
    const coveredKm = totalRouteKm * Math.min(1, studyExtras.visualRatio);
    const baseSpeed = studyExtras.roomCountry === "VN" ? 84 : 296;
    const liveSpeed = isMoving ? Math.round(baseSpeed + Math.sin(now / 650) * (studyExtras.roomCountry === "VN" ? 4 : 6)) : 0;

    $("#journey-progress-label").textContent = `${overallPct.toFixed(1)}%`;
    $("#journey-canvas-wrap")?.setAttribute("aria-valuenow", String(Math.round(overallPct)));
    $("#journey-canvas-wrap")?.classList.toggle("is-traveling", isMoving);

    const motionPill = $("#train-motion-pill");
    if (motionPill) {
      motionPill.classList.toggle("is-moving", isMoving);
      motionPill.innerHTML = isMoving
        ? `<i></i> ĐANG CHẠY · 走行中`
        : `<i></i> ĐANG DỪNG · Chọn giờ để chạy`;
    }
    if ($("#train-speed-readout")) $("#train-speed-readout").textContent = `${liveSpeed} km/h`;
    if ($("#train-km-readout")) $("#train-km-readout").textContent = `${coveredKm.toFixed(1)} / ${totalRouteKm.toFixed(0)} km`;
    if ($("#journey-live-rate")) {
      $("#journey-live-rate").textContent = isMoving
        ? `Realtime: đang đếm ngược chạy tàu (${state.roomActiveCount} học viên)`
        : "Realtime: tàu đang dừng — bấm Bắt đầu / Tiếp tục để chạy";
    }

    updatePanoramicStage(studyExtras.roomCountry, isMoving, liveSpeed);

    if (studyExtras.leafletMap && studyExtras.leafletTrainMarker && studyExtras.denseGeoPath.length > 1) {
      const sample = sampleGeoPath(studyExtras.denseGeoPath, studyExtras.visualRatio);
      studyExtras.lastVisualLatLng = sample.latlng;
      studyExtras.leafletTrainMarker.setLatLng(sample.latlng);
      studyExtras.leafletDoneLine?.setLatLngs(sample.donePath);
      studyExtras.leafletFlowLine?.setLatLngs(isMoving ? studyExtras.denseGeoPath : []);

      const p1 = studyExtras.leafletMap.latLngToContainerPoint(sample.prevLatLng || sample.latlng);
      const p2 = studyExtras.leafletMap.latLngToContainerPoint(sample.nextLatLng || sample.latlng);
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      if (Math.hypot(dx, dy) > 0.2) {
        const angleDeg = Math.atan2(dy, dx) * (180 / Math.PI);
        const flip = Math.abs(angleDeg) > 90;
        const markerEl = studyExtras.leafletTrainMarker.getElement();
        if (markerEl) {
          const svgWrap = markerEl.querySelector(".leaflet-train-svg");
          if (svgWrap) {
            svgWrap.style.transform = `rotate(${angleDeg.toFixed(1)}deg)${flip ? " scaleY(-1)" : ""}`;
          }
          const badge = markerEl.querySelector(".leaflet-train-badge");
          if (badge) badge.classList.toggle("is-moving", isMoving);
        }
      }

      if (studyExtras.followTrain && isMoving && now - studyExtras.lastPanAt > 1800) {
        studyExtras.lastPanAt = now;
        studyExtras.leafletMap.panTo(sample.latlng, { animate: true, duration: 0.75 });
      }
    }

    studyExtras.animFrameId = requestAnimationFrame(step);
  };
  studyExtras.animFrameId = requestAnimationFrame(step);
}

function stopTrainAnimationLoop() {
  if (studyExtras.animFrameId) {
    cancelAnimationFrame(studyExtras.animFrameId);
    studyExtras.animFrameId = null;
  }
}

function renderJourneyProgress(totalSeconds, goalHours) {
  const safeGoal = Math.max(1, Number(goalHours) || 25);
  const safeTotal = Math.max(0, Number(totalSeconds) || 0);
  const liveRatio = currentLiveTrainRatio();
  const overallPct = Math.min(100, liveRatio * 100);
  const country = studyExtras.roomCountry;
  const isVn = country === "VN";
  const route = buildRouteStations(country, studyExtras.originStation, studyExtras.destinationStation);

  $("#journey-progress-label").textContent = `${overallPct.toFixed(1)}%`;
  $("#journey-canvas-wrap")?.setAttribute("aria-valuenow", String(Math.round(overallPct)));
  $("#journey-canvas-wrap")?.classList.toggle("is-traveling", isTrainCurrentlyRunning());

  const origin = route[0];
  const dest = route[route.length - 1];
  $("#journey-route-badge").textContent = `${isVn ? "🚂 Tàu hỏa" : "🚄 Shinkansen"} · ${origin.name} → ${dest.name}`;

  const usingLeaflet = ensureLeafletRouteMap(country, route, safeTotal, safeGoal);
  const visualRatio = liveRatio;
  studyExtras.targetRatio = visualRatio;

  if (!usingLeaflet) {
    const mapEl = $("#journey-leaflet-map");
    if (mapEl) mapEl.hidden = true;
    const jpSvg = $("#map-svg-jp");
    const vnSvg = $("#map-svg-vn");
    if (jpSvg) jpSvg.hidden = isVn;
    if (vnSvg) vnSvg.hidden = !isVn;

    const prefix = isVn ? "vn" : "jp";
    const pointsStr = route.map((s) => `${s.x},${s.y}`).join(" ");
    $(`#${prefix}-track-bg`)?.setAttribute("points", pointsStr);

    const pos = interpolateRoutePosition(route, visualRatio);
    const donePoints = [`${route[0].x},${route[0].y}`];
    const segCount = Math.max(1, route.length - 1);
    for (let i = 1; i < route.length; i++) {
      if (visualRatio >= i / segCount) donePoints.push(`${route[i].x},${route[i].y}`);
    }
    donePoints.push(`${pos.x.toFixed(1)},${pos.y.toFixed(1)}`);
    $(`#${prefix}-track-done`)?.setAttribute("points", donePoints.join(" "));
    $(`#train-marker-${prefix}`)?.setAttribute("transform", `translate(${pos.x.toFixed(1)},${pos.y.toFixed(1)})`);

    const layer = $(`#${prefix}-stations-layer`);
    if (layer) {
      layer.innerHTML = route.map((station, idx) => {
        const thresholdPct = (idx / segCount) * 100;
        const unlocked = idx === 0 || overallPct >= thresholdPct || safeTotal >= idx * STAMP_INTERVAL_SECONDS;
        const isEndpoint = idx === 0 || idx === route.length - 1;
        return `
          <g class="station-node ${unlocked ? "is-unlocked" : ""} ${isEndpoint ? "is-endpoint" : ""}">
            <circle cx="${station.x}" cy="${station.y}" r="${isEndpoint ? 6.5 : 5}"/>
            <text x="${station.x + station.lx}" y="${station.y + station.ly}" text-anchor="${station.anchor}">${escapeHtml(station.name)}</text>
          </g>`;
      }).join("");
    }
  }

  startTrainAnimationLoop();

  const segCount = Math.max(1, route.length - 1);
  const unlockedIndices = route.map((_, idx) =>
    idx === 0 || overallPct >= (idx / segCount) * 100 || safeTotal >= idx * STAMP_INTERVAL_SECONDS
  );
  const nextIdx = unlockedIndices.findIndex((u) => !u);
  if (nextIdx === -1) {
    $("#journey-next-station").textContent = `Đã mở khóa toàn bộ ${route.length} ga!`;
    $("#micro-milestone-label").textContent = "🎉 Hoàn thành bộ sưu tập dấu nhà ga tuyến này!";
    $("#micro-milestone-pct").textContent = "100%";
    $("#micro-milestone-fill").style.width = "100%";
  } else {
    const prevSec = (nextIdx - 1) * STAMP_INTERVAL_SECONDS;
    const targetSec = Math.min(Math.round(safeGoal * 3600 * (nextIdx / segCount)), nextIdx * STAMP_INTERVAL_SECONDS);
    const remainSec = Math.max(0, targetSec - safeTotal);
    const spanSec = Math.max(1, targetSec - prevSec);
    const stepPct = Math.min(100, Math.max(0, ((safeTotal - prevSec) / spanSec) * 100));
    $("#journey-next-station").textContent = `Dấu ga kế tiếp: ${route[nextIdx].name} (${formatStudyDuration(remainSec)})`;
    $("#micro-milestone-label").textContent = `Mở dấu ga ${route[nextIdx].name} (${route[nextIdx].nameJa}) — còn ${formatStudyDuration(remainSec)}`;
    $("#micro-milestone-pct").textContent = `${Math.round(stepPct)}%`;
    $("#micro-milestone-fill").style.width = `${Math.round(stepPct)}%`;
  }

  renderStationStamps(safeTotal, safeGoal);
}

function renderStationStamps(totalSeconds, goalHours) {
  const safeGoal = Math.max(1, Number(goalHours ?? state.roomGoalHours) || 25);
  totalSeconds = Math.max(0, Number(totalSeconds) || 0);
  const country = studyExtras.roomCountry;
  const route = buildRouteStations(country, studyExtras.originStation, studyExtras.destinationStation);
  const liveRatio = currentLiveTrainRatio();
  const segCount = Math.max(1, route.length - 1);

  const unlockedList = route.filter((station, idx) =>
    idx === 0 || liveRatio >= (idx / segCount) - 0.005 || totalSeconds >= idx * STAMP_INTERVAL_SECONDS
  );
  const unlockedIds = new Set(unlockedList.map((s) => s.id));

  if (!studyExtras.selectedWisdomStationId || !unlockedIds.has(studyExtras.selectedWisdomStationId)) {
    studyExtras.selectedWisdomStationId = unlockedList[unlockedList.length - 1]?.id || route[0].id;
  }

  $("#stamp-count-badge").textContent = `${unlockedList.length} / ${route.length} dấu`;

  const grid = $("#station-stamps-grid");
  if (grid) {
    grid.innerHTML = route.map((station, idx) => {
      const unlocked = unlockedIds.has(station.id);
      const active = station.id === studyExtras.selectedWisdomStationId;
      const unlockMin = Math.round(Math.min((safeGoal * 3600 * (idx / segCount)), idx * STAMP_INTERVAL_SECONDS) / 60);
      return `
        <button type="button" class="stamp-card ${unlocked ? "is-unlocked" : "is-locked"} ${active ? "is-selected" : ""}"
                data-stamp-id="${station.id}" ${unlocked ? "" : "disabled"}>
          <span class="hanko-seal ${unlocked ? "is-unlocked" : ""}">${unlocked ? escapeHtml(station.kanjichar) : "🔒"}</span>
          <strong>${escapeHtml(station.name)}</strong>
          <small>${unlocked ? escapeHtml(station.nameJa) : `Mở ở ${unlockMin}p`}</small>
        </button>
      `;
    }).join("");
  }

  const chosen = route.find((s) => s.id === studyExtras.selectedWisdomStationId) || route[0];
  const wisdomCard = $("#station-wisdom-card");
  if (wisdomCard && chosen) {
    wisdomCard.innerHTML = `
      <div class="wisdom-card-head">
        <div class="wisdom-station-title">
          <span class="hanko-seal is-unlocked">${escapeHtml(chosen.kanjichar)}</span>
          <div>
            <span class="eyebrow" style="margin-bottom:2px">GA ĐÃ MỞ DẤU · ${escapeHtml(chosen.nameJa)}</span>
            <strong>${escapeHtml(chosen.name)}</strong>
          </div>
        </div>
        <button type="button" class="mini-action-btn" data-speak-ja="${escapeHtml(chosen.proverb)}">🔊 Nghe tục ngữ</button>
      </div>
      <div class="wisdom-proverb-box">
        <span class="answer-label">TỤC NGỮ NHẬT BẢN (ことわざ)</span>
        <strong lang="ja">${escapeHtml(chosen.proverb)}</strong>
        <small>${escapeHtml(chosen.reading)}</small>
        <p>${escapeHtml(chosen.proverbVi)}</p>
      </div>
      <div class="phrase-chip-list">
        ${(chosen.vocab || []).map((v) => `
          <div class="phrase-chip">
            <strong lang="ja">${escapeHtml(v.ja)}</strong>
            <small>${escapeHtml(v.reading)}</small>
            <span>${escapeHtml(v.vi)}</span>
          </div>
        `).join("")}
      </div>
    `;
  }
}

function updateStudyRoomLiveClock() {
  if (!state.currentStudyRoomId) {
    $("#study-room-live-time").textContent = "--:--:--";
    return;
  }
  $("#study-room-live-time").textContent = `Giờ hiện tại: ${new Intl.DateTimeFormat("vi-VN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  }).format(new Date())}`;
}

let _studyRoomsLoaded = false;
let _studyRoomsCache = [];

function resetStudyRoomsUi() {
  _studyRoomsLoaded = false;
  _studyRoomsCache = [];
}
window.resetStudyRoomsUi = resetStudyRoomsUi;

async function loadStudyRooms(triggerBtn = null, force = false) {
  if (!force && !triggerBtn && _studyRoomsLoaded) {
    return _studyRoomsCache;
  }
  const listEl = $("#study-room-list");
  const showInline = listEl && !listEl.children.length;
  if (showInline && typeof inlineLoadingMarkup === "function") {
    listEl.innerHTML = inlineLoadingMarkup("Đang tải danh sách phòng học…");
  }
  setBoxLoading(listEl, !showInline);
  await withButtonLoading(triggerBtn, "Đang làm mới…", async () => {
    try {
      const rooms = await api("/api/study/rooms");
      _studyRoomsCache = Array.isArray(rooms) ? rooms : [];
      _studyRoomsLoaded = true;
      $("#study-room-list").innerHTML = _studyRoomsCache.map((room) => {
        const country = room.mapCountry || "JP";
        const origin = stationById(country, room.originStation || (country === "VN" ? "hanoi" : "tokyo"));
        const dest = stationById(country, room.destinationStation || (country === "VN" ? "saigon" : "osaka"));
        const icon = country === "VN" ? "🚂" : "🚄";
        return `
          <article class="study-room-card">
            <div class="study-room-card-top"><span>${icon}</span><small>${room.activeCount} ĐANG HỌC</small></div>
            <h3>${escapeHtml(room.name)}</h3>
            <p class="room-route-tag">${escapeHtml(origin.name)} → ${escapeHtml(dest.name)} · Mục tiêu ${room.goalHours} giờ</p>
            <div class="room-card-progress"><i style="width:${Math.min(100, room.progressPercent)}%"></i></div>
            <div class="room-card-meta"><span>${room.progressPercent.toFixed(1)}% hành trình</span><span>${formatStudyDuration(room.totalStudySeconds)}</span></div>
            <button type="button" class="button button-primary" data-join-study-room="${room.id}">Lên tàu →</button>
          </article>`;
      }).join("");
      $("#study-room-empty").hidden = _studyRoomsCache.length > 0;
    } catch (error) {
      toast(error.message, "error");
    } finally {
      setBoxLoading(listEl, false);
    }
  });
  return _studyRoomsCache;
}

async function createStudyRoom(event) {
  event.preventDefault();
  const formEl = event.currentTarget;
  const values = Object.fromEntries(new FormData(formEl).entries());
  values.goalHours = Number(values.goalHours);
  if (values.originStation === values.destinationStation) {
    toast("Điểm đi và điểm đến phải khác nhau.", "error");
    return;
  }
  const submitBtn = formEl.querySelector("button[type='submit']");
  await withButtonLoading(submitBtn, "Đang tạo phòng…", async () => {
    try {
      const room = await api("/api/study/rooms", { method: "POST", body: JSON.stringify(values) });
      _studyRoomsLoaded = false;
      await joinStudyRoom(room.id);
      formEl.reset();
      setCreateMapCountry(studyExtras.createCountry);
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function joinStudyRoom(roomId, triggerBtn = null) {
  let joinedRoom = null;
  await withButtonLoading(triggerBtn, "Đang lên tàu…", async () => {
    try {
      const room = await api(`/api/study/rooms/${roomId}/join`, { method: "POST" });
      joinedRoom = room;
      state.currentStudyRoomId = roomId;
      studyExtras.selectedWisdomStationId = null;
      studyExtras.routeSignature = "";
      studyExtras.followTrain = true;
      $("#map-follow-btn")?.classList.add("is-active");
      $("#map-fit-btn")?.classList.remove("is-active");
      $("#study-room-lobby").hidden = true;
      $("#study-room-detail").hidden = false;
      window.kotobaRealtime?.send({ type: "study-subscribe", roomId });
      // Adaptive presence heartbeat: 30s when WebSocket is live, 12s fallback when offline, paused when tab hidden
      clearInterval(state.studyRoomPoll);
      state.studyRoomLastHeartbeatAt = Date.now();
      state.studyRoomPoll = setInterval(() => {
        if (!state.currentStudyRoomId || document.hidden) return;
        const intervalMs = window.kotobaRealtime?.connected ? 30000 : 12000;
        if ((Date.now() - (state.studyRoomLastHeartbeatAt || 0)) >= intervalMs) {
          refreshStudyRoom();
        }
      }, 4000);
      clearInterval(state.studyRoomClockInterval);
      state.studyRoomClockInterval = setInterval(updateStudyRoomLiveClock, 1000);
      renderStudyRoom(room);
      updateStudyRoomLiveClock();
      toast("Bạn đã lên tàu học tập. Thời gian học đang được ghi nhận!", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
  if (joinedRoom && triggerBtn?.id === "study-room-leave" && typeof joinedRoom.myActive === "boolean") {
    triggerBtn.textContent = joinedRoom.myActive ? "Rời phòng" : "Vào lại phòng";
  }
}

async function refreshStudyRoom() {
  if (!state.currentStudyRoomId) return;
  state.studyRoomLastHeartbeatAt = Date.now();
  try {
    const room = await api(`/api/study/rooms/${state.currentStudyRoomId}`, { background: true });
    renderStudyRoom(room);
  } catch (error) {
    clearInterval(state.studyRoomPoll);
    if (String(error.message || "").includes("Không tìm thấy")) {
      state.currentStudyRoomId = null;
      await showStudyRoomLobby();
    } else {
      toast(error.message, "error");
    }
  }
}

function renderStudyRoom(room) {
  $("#study-room-title").textContent = room.name;
  $("#study-room-presence").textContent = `${room.activeCount} học viên đang trên tàu`;
  if ($("#study-room-leave") && typeof room.myActive === "boolean") {
    $("#study-room-leave").textContent = room.myActive ? "Rời phòng" : "Vào lại phòng";
  }

  studyExtras.roomCountry = (room.mapCountry || "JP").toUpperCase();
  studyExtras.originStation = room.originStation || (studyExtras.roomCountry === "VN" ? "hanoi" : "tokyo");
  studyExtras.destinationStation = room.destinationStation || (studyExtras.roomCountry === "VN" ? "saigon" : "osaka");
  if (room.mapApiKey) studyExtras.cartoApiKey = room.mapApiKey;

  const seconds = Number(room.timerSeconds) || 0;
  const timerWasRunning = state.roomTimerRunning;
  state.roomTimerRunning = Boolean(room.timerRunning && seconds > 0);
  state.roomTimerSeconds = seconds;
  const serverNow = Number(room.serverNowEpochMs) || Date.now();
  const offset = Date.now() - serverNow;
  const serverEnds = Number(room.timerEndsAtEpochMs) || 0;
  state.roomTimerEndsAt = state.roomTimerRunning
    ? (serverEnds > 0 ? serverEnds + offset : Date.now() + seconds * 1000)
    : 0;
  studyExtras.timerDurationSeconds = Number(room.timerDurationSeconds) || Math.max(seconds, 25 * 60);
  studyExtras.routeProgress = Math.max(0, Math.min(1, Number(room.routeProgress) || 0));
  studyExtras.timerStartProgress = Math.max(0, Math.min(1, Number(room.timerStartProgress) || studyExtras.routeProgress));
  studyExtras.timerTargetProgress = Math.max(studyExtras.timerStartProgress, Math.min(1, Number(room.timerTargetProgress) || studyExtras.routeProgress));

  if (state.roomTimerRunning) {
    state.roomTimerCanContinue = true;
    studyExtras.expiredNotified = false;
    studyExtras.timerTargetSeconds = Math.max(studyExtras.timerDurationSeconds, seconds);
  } else if (seconds === 0) {
    state.roomTimerCanContinue = false;
  } else if (timerWasRunning) {
    state.roomTimerCanContinue = true;
  }
  clearInterval(state.roomTimerInterval);
  state.roomTimerInterval = setInterval(updateRoomTimerDisplay, 1000);
  updateRoomTimerDisplay();

  state.roomGoalHours = Number(room.goalHours) || 25;
  state.roomTotalStudySeconds = Number(room.totalStudySeconds) || 0;
  state.roomTotalSnapshotAt = Date.now();
  state.roomActiveCount = Number(room.activeCount) || 0;
  state.roomMembers = Array.isArray(room.members) ? room.members : [];
  if (room.myUserId != null) state.roomMyUserId = room.myUserId;

  $("#journey-total-time").textContent = `${formatStudyDuration(state.roomTotalStudySeconds)} đã học chung`;
  renderStudyRoomLeaderboard(state.roomMyUserId);
  safeRenderJourney(state.roomTotalStudySeconds, state.roomGoalHours);
}

function safeRenderJourney(totalSeconds, goalHours) {
  try {
    renderJourneyProgress(totalSeconds, goalHours);
  } catch (error) {
    console.error("Study room journey render error:", error);
    startTrainAnimationLoop();
  }
}

function renderStudyRoomLeaderboard(myUserId) {
  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - (state.roomTotalSnapshotAt || Date.now())) / 1000));
  const members = state.roomMembers
    .map((member) => ({
      ...member,
      studySeconds: (Number(member.studySeconds) || 0) + (member.active ? elapsedSeconds : 0)
    }))
    .sort((first, second) => second.studySeconds - first.studySeconds || first.name.localeCompare(second.name));
  $("#study-room-leaderboard").innerHTML = members.length ? members.map((member, index) => `
    <div class="leaderboard-row ${member.userId === myUserId ? "is-me" : ""}"><span class="leaderboard-rank">${index < 3 ? ["🥇", "🥈", "🥉"][index] : String(index + 1).padStart(2, "0")}</span><span class="leaderboard-name"><strong>${escapeHtml(member.name)}${member.userId === myUserId ? " (Bạn)" : ""}</strong><small>${member.active ? "● Đang học" : "Đã rời phòng"}</small></span><b>${formatStudyDuration(member.studySeconds)}</b></div>`).join("") : `<p class="room-board-empty">Chưa có học viên. Hãy rủ bạn bè cùng học!</p>`;
}

function updateRoomTimerDisplay() {
  const remaining = state.roomTimerRunning
    ? Math.max(0, Math.ceil((state.roomTimerEndsAt - Date.now()) / 1000))
    : state.roomTimerSeconds;
  state.roomTimerSeconds = remaining;
  if (state.roomTimerRunning && remaining === 0) {
    state.roomTimerRunning = false;
    state.roomTimerCanContinue = false;
  }
  const minutes = Math.floor(remaining / 60);
  const seconds = remaining % 60;
  $("#room-timer-display").textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  $("#room-timer-toggle").textContent = state.roomTimerRunning ? "Tạm dừng" : remaining ? "Tiếp tục" : "Bắt đầu";
  const selectedTarget = Number($("#room-timer-minutes")?.value || 25) * 60;
  updateZenClockRing(remaining, Math.max(selectedTarget, studyExtras.timerTargetSeconds || selectedTarget));

  updateStudyRoomLiveClock();
  if (!state.currentStudyRoomId) return;
  const elapsedRealtimeSeconds = Math.max(0, Math.floor((Date.now() - (state.roomTotalSnapshotAt || Date.now())) / 1000));
  const projectedTotal = state.roomTotalStudySeconds + (elapsedRealtimeSeconds * (state.roomActiveCount || 0));
  $("#journey-total-time").textContent = `${formatStudyDuration(projectedTotal)} đã học chung`;
  renderStudyRoomLeaderboard(state.roomMyUserId);
  safeRenderJourney(projectedTotal, state.roomGoalHours);
}

async function toggleStudyRoomTimer() {
  if (!state.currentStudyRoomId) return;
  const running = !state.roomTimerRunning;
  const selectedSeconds = Number($("#room-timer-minutes").value) * 60;
  const seconds = running
    ? state.roomTimerCanContinue && state.roomTimerSeconds > 0
      ? state.roomTimerSeconds
      : selectedSeconds
    : Math.max(0, Math.ceil((state.roomTimerEndsAt - Date.now()) / 1000));
  if (running) {
    studyExtras.expiredNotified = false;
    studyExtras.timerTargetSeconds = state.roomTimerCanContinue && state.roomTimerSeconds > 0
      ? Math.max(studyExtras.timerTargetSeconds, state.roomTimerSeconds)
      : selectedSeconds;
  }
  const timerBtn = $("#room-timer-toggle");
  let updatedRoom = null;
  await withButtonLoading(timerBtn, running ? "Đang khởi động…" : "Đang tạm dừng…", async () => {
    try {
      const room = await api(`/api/study/rooms/${state.currentStudyRoomId}/timer`, {
        method: "POST",
        body: JSON.stringify({ running, seconds })
      });
      updatedRoom = room;
      renderStudyRoom(room);
      if (running) {
        toast("🚄 Đã khởi động đồng hồ — Tàu đang lăn bánh!", "success");
      } else {
        toast("⏸ Đã tạm dừng đồng hồ — Tàu đang dừng tại ga.", "info");
      }
    } catch (error) {
      toast(error.message, "error");
    }
  });
  if (updatedRoom && timerBtn) {
    renderStudyRoom(updatedRoom);
  }
}

async function toggleStudyRoomMembership() {
  if (!state.currentStudyRoomId) return;
  const leaveBtn = $("#study-room-leave");
  if (!leaveBtn.textContent.startsWith("Rời")) return joinStudyRoom(state.currentStudyRoomId, leaveBtn);
  const leavingId = state.currentStudyRoomId;
  await withButtonLoading(leaveBtn, "Đang rời phòng…", async () => {
    try {
      window.kotobaRealtime?.send({ type: "study-unsubscribe", roomId: leavingId });
      const res = await api(`/api/study/rooms/${leavingId}/leave`, { method: "POST" });
      clearInterval(state.studyRoomPoll);
      clearInterval(state.roomTimerInterval);
      stopTrainAnimationLoop();
      stopAmbientStudySound();
      state.currentStudyRoomId = null;
      await showStudyRoomLobby();
      toast(res?.roomDeleted
        ? "Bạn đã rời phòng — phòng trống đã tự động được xóa."
        : "Đã ghi nhận thời gian học và rời phòng.", "success");
    } catch (error) {
      toast(error.message, "error");
    }
  });
}

async function showStudyRoomLobby() {
  clearInterval(state.studyRoomPoll);
  clearInterval(state.roomTimerInterval);
  clearInterval(state.studyRoomClockInterval);
  stopTrainAnimationLoop();
  stopAmbientStudySound();
  if (state.currentStudyRoomId) {
    const leavingId = state.currentStudyRoomId;
    state.currentStudyRoomId = null;
    try {
      window.kotobaRealtime?.send({ type: "study-unsubscribe", roomId: leavingId });
      await api(`/api/study/rooms/${leavingId}/leave`, { method: "POST" });
    } catch {
      // Ignore leave error if room already deleted
    }
  }
  state.currentStudyRoomId = null;
  $("#study-room-live-time").textContent = "--:--:--";
  $("#study-room-detail").hidden = true;
  $("#study-room-lobby").hidden = false;
  await loadStudyRooms(null, true);
}
