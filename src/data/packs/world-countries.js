import { EUROPE_COUNTRIES_PACK } from './europe-countries.js';

function fallbackBox(lon, lat, r = 0.5) {
  return [
    [lon - r, lat - r],
    [lon + r, lat - r],
    [lon + r, lat + r],
    [lon - r, lat + r],
  ];
}

const ALL = ['altalanos', 'kozep', 'emelt'];
const KOZ = ['kozep', 'emelt'];
const EME = ['emelt'];

export const WORLD_POLITICAL_REGION_VIEWS = [
  { id: 'world', label: 'Világ', lon: 15, lat: 18, scale: 1.05 },
  { id: 'europe', label: 'Európa', lon: 14, lat: 53, scale: 3.6 },
  { id: 'asia', label: 'Ázsia', lon: 92, lat: 28, scale: 2.0 },
  { id: 'middle-east', label: 'Közel-Kelet', lon: 45, lat: 28, scale: 4.5 },
  { id: 'africa', label: 'Afrika', lon: 20, lat: 2, scale: 2.5 },
  { id: 'north-america', label: 'Észak-Amerika', lon: -96, lat: 40, scale: 2.35 },
  { id: 'caribbean', label: 'Karib-térség', lon: -74, lat: 18, scale: 5.5 },
  { id: 'south-america', label: 'Dél-Amerika', lon: -62, lat: -21, scale: 2.55 },
  { id: 'oceania', label: 'Óceánia', lon: 148, lat: -18, scale: 2.4 },
];

function country(slug, name, cat, continent, atlasId, lon, lat, levels, note, opts = {}) {
  const r = opts.boxR || (opts.microstate ? 0.25 : 0.8);
  const feat = {
    id: `w-c-${slug}`,
    name,
    cat,
    type: 'polygon',
    continent,
    center: [lon, lat],
    coords: fallbackBox(lon, lat, r),
    levels,
    note,
  };
  if (atlasId) feat.atlasId = atlasId;
  if (opts.atlasIds) feat.atlasIds = opts.atlasIds;
  if (opts.atlasName) feat.atlasName = opts.atlasName;
  if (opts.atlasNames) feat.atlasNames = opts.atlasNames;
  if (opts.atlasClipBox) feat.atlasClipBox = opts.atlasClipBox;
  if (opts.aliases) feat.aliases = opts.aliases;
  if (opts.microstate) {
    feat.microstate = true;
    feat.zoomTarget = opts.zoomTarget || { lon, lat, scale: 10 };
  } else if (opts.zoomTarget) {
    feat.zoomTarget = opts.zoomTarget;
  }
  return feat;
}

const EUROPE_WORLD_OVERRIDES = {
  'w-c-oroszorszag': { zoomTarget: { lon: 90, lat: 62, scale: 2.2 } },
  'w-c-franciaorszag': { unclip: true, zoomTarget: { lon: 2.4, lat: 46.6, scale: 6 } },
  'w-c-spanyolorszag': { unclip: true, zoomTarget: { lon: -3.7, lat: 40.2, scale: 6 } },
  'w-c-portugalia': { unclip: true, zoomTarget: { lon: -8.0, lat: 39.5, scale: 7 } },
  'w-c-norvegia': { unclip: true, zoomTarget: { lon: 10.5, lat: 64.5, scale: 4.5 } },
  'w-c-hollandia': { unclip: true, zoomTarget: { lon: 5.3, lat: 52.2, scale: 9 } },
  'w-c-dania': {
    atlasIds: ['208', '304', '234'],
    zoomTarget: { lon: 9.5, lat: 56.2, scale: 7 },
    note: 'Fővárosa: Koppenhága. A Jütland-félsziget és a dán szigetek állama, hozzá tartozik Grönland és a Feröer-szigetek.',
  },
  'w-c-finnorszag': { atlasIds: ['246', '248'] },
  'w-c-egyesult-kiralysag': { atlasIds: ['826', '831', '832', '833'] },
};

const EUROPE_FEATURES = EUROPE_COUNTRIES_PACK.features.map((f) => {
  const id = f.id.replace(/^eu-c-/, 'w-c-');
  const mapped = {
    ...f,
    id,
    cat: 'europa',
    continent: 'Európa',
  };
  const ov = EUROPE_WORLD_OVERRIDES[id];
  if (ov) {
    if (ov.unclip) delete mapped.atlasClipBox;
    if (ov.atlasIds) {
      delete mapped.atlasId;
      mapped.atlasIds = ov.atlasIds;
    }
    if (ov.zoomTarget) mapped.zoomTarget = ov.zoomTarget;
    if (ov.note) mapped.note = ov.note;
  }
  return mapped;
});

const ASIA_FEATURES = [
  country('torokorszag', 'Törökország', 'azsia', 'Ázsia', '792', 35.2, 39.0, ALL, 'Fővárosa: Ankara. Kis-Ázsia és Kelet-Trákia területén fekvő transzkontinentális állam.'),
  country('gruzia', 'Grúzia', 'azsia', 'Ázsia', '268', 43.4, 42.3, KOZ, 'Fővárosa: Tbiliszi. A Kaukázus déli lejtőin és a Fekete-tenger keleti partján fekszik.', { aliases: ['Georgia'] }),
  country('ormenyorszag', 'Örményország', 'azsia', 'Ázsia', '051', 45.0, 40.1, KOZ, 'Fővárosa: Jereván. Tengerparttal nem rendelkező kaukázusi ország az Ararát közelében.'),
  country('azerbajdzsan', 'Azerbajdzsán', 'azsia', 'Ázsia', '031', 47.6, 40.1, KOZ, 'Fővárosa: Baku. A Kaszpi-tenger nyugati partján elterülő kaukázusi olajtermelő állam.'),
  country('sziria', 'Szíria', 'azsia', 'Ázsia', '760', 38.9, 34.8, KOZ, 'Fővárosa: Damaszkusz. A Földközi-tenger keleti partján és az Eufrátesz mentén fekszik.'),
  country('libanon', 'Libanon', 'azsia', 'Ázsia', '422', 35.86, 33.85, KOZ, 'Fővárosa: Bejrút. Kis területű, hegyvidéki földközi-tengeri állam a Közel-Keleten.'),
  country('izrael', 'Izrael', 'azsia', 'Ázsia', '376', 34.85, 31.05, ALL, 'Fővárosa: Jeruzsálem. A Földközi-tenger délkeleti partvidékén, a Holt-tenger mentén fekszik.'),
  country('palesztina', 'Palesztina', 'azsia', 'Ázsia', '275', 35.25, 31.95, EME, 'Közigazgatási központja: Rámalláh. Ciszjordánia és a Gázai övezet területei.', { zoomTarget: { lon: 35.25, lat: 31.95, scale: 11 } }),
  country('jordania', 'Jordánia', 'azsia', 'Ázsia', '400', 36.2, 30.6, KOZ, 'Fővárosa: Ammán. A Jordán folyótól keletre elterülő sivatagos királyság.'),
  country('irak', 'Irak', 'azsia', 'Ázsia', '368', 43.7, 33.2, ALL, 'Fővárosa: Bagdad. Mezopotámia területén, a Tigris és az Eufrátesz völgyében fekszik.'),
  country('iran', 'Irán', 'azsia', 'Ázsia', '364', 53.7, 32.4, ALL, 'Fővárosa: Teherán. Az Iráni-fennsíkon elterülő, kőolajban és földgázban gazdag állam.'),
  country('kuvait', 'Kuvait', 'azsia', 'Ázsia', '414', 47.5, 29.3, KOZ, 'Fővárosa: Kuvaitváros. A Perzsa-öböl északnyugati csücskében fekvő olajállam.'),
  country('bahrein', 'Bahrein', 'azsia', 'Ázsia', '048', 50.55, 26.07, EME, 'Fővárosa: Manáma. A Perzsa-öbölben fekvő kis szigetország.', { microstate: true, zoomTarget: { lon: 50.55, lat: 26.07, scale: 11 } }),
  country('katar', 'Katar', 'azsia', 'Ázsia', '634', 51.18, 25.35, KOZ, 'Fővárosa: Doha. A Perzsa-öbölbe nyúló félszigeten fekvő földgázgazdag emírség.'),
  country('egyesult-arab-emirsegek', 'Egyesült Arab Emírségek', 'azsia', 'Ázsia', '784', 53.85, 23.42, ALL, 'Fővárosa: Abu-Dzabi. Hét emírség szövetsége az Arab-félsziget délkeleti partján.', { aliases: ['EAE'] }),
  country('oman', 'Omán', 'azsia', 'Ázsia', '512', 55.98, 21.47, EME, 'Fővárosa: Maszkat. Az Arab-félsziget délkeleti részén, az Arab-tenger mentén fekvő szultánság.'),
  country('jemen', 'Jemen', 'azsia', 'Ázsia', '887', 48.52, 15.55, EME, 'Fővárosa: Szanaa. Az Arab-félsziget déli csücskében, a Vörös-tenger és az Ádeni-öböl mentén.'),
  country('szaud-arabia', 'Szaúd-Arábia', 'azsia', 'Ázsia', '682', 45.08, 23.89, ALL, 'Fővárosa: Rijád. Az Arab-félsziget legnagyobb részét elfoglaló sivatagi királyság.'),
  country('kazahsztan', 'Kazahsztán', 'azsia', 'Ázsia', '398', 66.92, 48.02, ALL, 'Fővárosa: Asztana. A világ legnagyobb tengerparttal nem rendelkező állama Közép-Ázsiában.'),
  country('uzbegisztan', 'Üzbegisztán', 'azsia', 'Ázsia', '860', 64.59, 41.38, KOZ, 'Fővárosa: Taskent. A Selyemút központi, kétszeresen tengerpart nélküli közép-ázsiai országa.'),
  country('turkmenisztan', 'Türkmenisztán', 'azsia', 'Ázsia', '795', 59.56, 38.97, EME, 'Fővárosa: Asgabat. A Kara-kum sivatag és a Kaszpi-tenger között elterülő földgázgazdag állam.'),
  country('kirgizisztan', 'Kirgizisztán', 'azsia', 'Ázsia', '417', 74.77, 41.2, EME, 'Fővárosa: Biskek. A Tien-san magashegységében fekvő közép-ázsiai köztársaság.'),
  country('tadzsikisztan', 'Tádzsikisztán', 'azsia', 'Ázsia', '762', 71.28, 38.86, EME, 'Fővárosa: Dusanbe. A Pamír hegyvidékének nagy részét magában foglaló közép-ázsiai állam.'),
  country('afganisztan', 'Afganisztán', 'azsia', 'Ázsia', '004', 67.71, 33.94, KOZ, 'Fővárosa: Kabul. A Hindukus hegyvidékén fekvő, tengerparttal nem rendelkező ország.'),
  country('pakisztan', 'Pakisztán', 'azsia', 'Ázsia', '586', 69.35, 30.38, ALL, 'Fővárosa: Iszlámábád. Az Indus völgyében és a Karakorum lábánál elterülő dél-ázsiai állam.'),
  country('india', 'India', 'azsia', 'Ázsia', '356', 78.96, 20.59, ALL, 'Fővárosa: Új-Delhi. A világ legnépesebb állama a Hindusztáni-félszigeten.', { atlasNames: ['Siachen Glacier'] }),
  country('nepal', 'Nepál', 'azsia', 'Ázsia', '524', 84.12, 28.39, KOZ, 'Fővárosa: Katmandu. A Himalája déli lejtőin fekvő magashegyi állam, itt emelkedik a Mount Everest.'),
  country('bhutan', 'Bhután', 'azsia', 'Ázsia', '064', 90.43, 27.51, EME, 'Fővárosa: Thimphu. Kis himalájai királyság India és Kína között.'),
  country('banglades', 'Banglades', 'azsia', 'Ázsia', '050', 90.36, 23.68, KOZ, 'Fővárosa: Dakka. A Gangesz és a Brahmaputra hatalmas deltavidékén elterülő, sűrűn lakott állam.'),
  country('sri-lanka', 'Srí Lanka', 'azsia', 'Ázsia', '144', 80.77, 7.87, KOZ, 'Fővárosa: Colombo. Az Indiai-óceán gyöngyszeme India déli csúcsánál.', { aliases: ['Ceylon'] }),
  country('maldiv-szigetek', 'Maldív-szigetek', 'azsia', 'Ázsia', '462', 73.46, 3.73, EME, 'Fővárosa: Malé. Korallzátonyokból és atollokból álló szigetország az Indiai-óceánban.', { microstate: true, zoomTarget: { lon: 73.46, lat: 3.73, scale: 9 } }),
  country('kina', 'Kína', 'azsia', 'Ázsia', null, 104.2, 35.86, ALL, 'Fővárosa: Peking. Kelet-Ázsia legnagyobb területű állama és a világ egyik legnagyobb gazdasága.', { atlasIds: ['156', '344', '446'] }),
  country('mongolia', 'Mongólia', 'azsia', 'Ázsia', '496', 103.85, 46.86, ALL, 'Fővárosa: Ulánbátor. Oroszország és Kína között fekvő, ritkán lakott sztyeppei ország.'),
  country('eszak-korea', 'Észak-Korea', 'azsia', 'Ázsia', '408', 127.51, 40.34, ALL, 'Fővárosa: Phenjan. A Koreai-félsziget északi felén elhelyezkedő állam.'),
  country('del-korea', 'Dél-Korea', 'azsia', 'Ázsia', '410', 127.77, 35.91, ALL, 'Fővárosa: Szöul. A Koreai-félsziget déli részén fekvő fejlett ipari állam.'),
  country('japan', 'Japán', 'azsia', 'Ázsia', '392', 138.25, 36.2, ALL, 'Fővárosa: Tokió. Négy főszigetből és több ezer kisebb szigetből álló kelet-ázsiai szigetország.'),
  country('tajvan', 'Tajvan', 'azsia', 'Ázsia', '158', 120.96, 23.7, KOZ, 'Fővárosa: Tajpej. A Kelet-kínai- és Dél-kínai-tenger találkozásánál fekvő szigetország.'),
  country('mianmar', 'Mianmar', 'azsia', 'Ázsia', '104', 95.96, 21.92, EME, 'Fővárosa: Naypyidaw. Az Indokínai-félsziget nyugati részén elterülő állam.', { aliases: ['Burma'] }),
  country('thaifold', 'Thaiföld', 'azsia', 'Ázsia', '764', 100.99, 15.87, ALL, 'Fővárosa: Bangkok. Délkelet-Ázsia központi királysága a Sziámi-öböl mentén.'),
  country('laosz', 'Laosz', 'azsia', 'Ázsia', '418', 102.5, 19.86, EME, 'Fővárosa: Vientián. Délkelet-Ázsia egyetlen tengerparttal nem rendelkező állama a Mekong mentén.'),
  country('kambodzsa', 'Kambodzsa', 'azsia', 'Ázsia', '116', 104.99, 12.57, EME, 'Fővárosa: Phnompen. A Mekong alsó folyásánál és a Tonlé Szap tó körül fekvő állam.'),
  country('vietnam', 'Vietnám', 'azsia', 'Ázsia', '704', 108.28, 14.06, ALL, 'Fővárosa: Hanoi. Az Indokínai-félsziget keleti partvidékén elnyúló délkelet-ázsiai ország.'),
  country('malajzia', 'Malajzia', 'azsia', 'Ázsia', '458', 101.98, 4.21, KOZ, 'Fővárosa: Kuala Lumpur. A Maláj-félsziget déli részén és Borneó északi partján fekvő állam.'),
  country('szingapur', 'Szingapúr', 'azsia', 'Ázsia', '702', 103.82, 1.35, KOZ, 'Fővárosa: Szingapúr. A Maláj-félsziget déli csúcsánál fekvő globális pénzügyi és kikötőváros-állam.', { microstate: true, zoomTarget: { lon: 103.82, lat: 1.35, scale: 11 } }),
  country('brunei', 'Brunei', 'azsia', 'Ázsia', '096', 114.73, 4.54, EME, 'Fővárosa: Bandar Seri Begawan. Borneó északi partján fekvő, kőolajban gazdag kis szultánság.', { zoomTarget: { lon: 114.73, lat: 4.54, scale: 10 } }),
  country('indonezia', 'Indonézia', 'azsia', 'Ázsia', '360', 113.92, -0.79, ALL, 'Fővárosa: Jakarta. A világ legnagyobb szigetvilág-állama Szumátrától Új-Guineáig.'),
  country('fulop-szigetek', 'Fülöp-szigetek', 'azsia', 'Ázsia', '608', 121.77, 12.88, KOZ, 'Fővárosa: Manila. Több mint hétezer szigetből álló délkelet-ázsiai szigetország.'),
  country('kelet-timor', 'Kelet-Timor', 'azsia', 'Ázsia', '626', 125.73, -8.87, EME, 'Fővárosa: Dili. Timor szigetének keleti felén fekvő fiatal délkelet-ázsiai állam.', { aliases: ['Timor-Leste'] }),
];

const AFRICA_FEATURES = [
  country('egyiptom', 'Egyiptom', 'afrika', 'Afrika', '818', 30.8, 26.82, ALL, 'Fővárosa: Kairó. A Nílus völgyében és a Szuezi-csatorna mentén elterülő észak-afrikai állam.'),
  country('libia', 'Líbia', 'afrika', 'Afrika', '434', 17.23, 26.34, ALL, 'Fővárosa: Tripoli. A Földközi-tenger déli partvidékétől a Szahara belsejéig húzódó olajállam.'),
  country('tunezia', 'Tunézia', 'afrika', 'Afrika', '788', 9.54, 33.89, ALL, 'Fővárosa: Tunisz. Afrika legészakibb pontját magában foglaló földközi-tengeri állam.'),
  country('algeria', 'Algéria', 'afrika', 'Afrika', '012', 1.66, 28.03, ALL, 'Fővárosa: Algír. Afrika legnagyobb területű országa az Atlasz-hegység és a Szahara területén.'),
  country('marokko', 'Marokkó', 'afrika', 'Afrika', null, -7.09, 31.79, ALL, 'Fővárosa: Rabat. Afrika északnyugati csücskében, a Gibraltári-szorosnál fekvő királyság (Nyugat-Szahara területével).', { atlasIds: ['504', '732'] }),
  country('szudan', 'Szudán', 'afrika', 'Afrika', '729', 30.22, 12.86, KOZ, 'Fővárosa: Kartúm. A Fehér- és a Kék-Nílus összefolyásánál elterülő északkelet-afrikai ország.'),
  country('mauritania', 'Mauritánia', 'afrika', 'Afrika', '478', -10.94, 21.01, EME, 'Fővárosa: Nouakchott. A Szahara nyugati részén, az Atlanti-óceán partján fekvő állam.'),
  country('mali', 'Mali', 'afrika', 'Afrika', '466', -3.99, 17.57, KOZ, 'Fővárosa: Bamako. A Száhel-övezet és a Niger folyó mentén fekvő tengerpart nélküli állam.'),
  country('niger', 'Niger', 'afrika', 'Afrika', '562', 8.08, 17.61, KOZ, 'Fővárosa: Niamey. A Szahara és a Száhel-övezet határán elterülő nagy nyugat-afrikai állam.'),
  country('szenegal', 'Szenegál', 'afrika', 'Afrika', '686', -14.45, 14.5, KOZ, 'Fővárosa: Dakar. Afrika legnyugatibb szárazföldi fokát magában foglaló állam.'),
  country('gambia', 'Gambia', 'afrika', 'Afrika', '270', -15.31, 13.44, EME, 'Fővárosa: Banjul. A kontinentális Afrika legkisebb országa a Gambia folyó két partján.'),
  country('bissau-guinea', 'Bissau-Guinea', 'afrika', 'Afrika', '624', -15.18, 11.8, EME, 'Fővárosa: Bissau. Nyugat-afrikai partvidéki ország Szenegál és Guinea között.'),
  country('guinea', 'Guinea', 'afrika', 'Afrika', '324', -9.7, 9.95, EME, 'Fővárosa: Conakry. A Fouta Djallon hegyvidékén és az Atlanti-óceán partján fekvő ország.'),
  country('sierra-leone', 'Sierra Leone', 'afrika', 'Afrika', '694', -11.78, 8.46, EME, 'Fővárosa: Freetown. Nyugat-afrikai állam az Atlanti-óceán partvidékén.'),
  country('liberia', 'Libéria', 'afrika', 'Afrika', '430', -9.43, 6.43, EME, 'Fővárosa: Monrovia. Felszabadított rabszolgák által alapított nyugat-afrikai köztársaság.'),
  country('elefantcsontpart', 'Elefántcsontpart', 'afrika', 'Afrika', '384', -5.55, 7.54, KOZ, 'Fővárosa: Yamoussoukro. A világ egyik legnagyobb kakaótermelő országa a Guineai-öböl mentén.'),
  country('burkina-faso', 'Burkina Faso', 'afrika', 'Afrika', '854', -1.56, 12.24, EME, 'Fővárosa: Ouagadougou. A Száhel-övezetben fekvő, tengerparttal nem rendelkező nyugat-afrikai állam.'),
  country('ghana', 'Ghána', 'afrika', 'Afrika', '288', -1.02, 7.95, KOZ, 'Fővárosa: Accra. A Volta folyó és a Guineai-öböl mentén fekvő nyugat-afrikai köztársaság.'),
  country('togo', 'Togo', 'afrika', 'Afrika', '768', 0.82, 8.62, EME, 'Fővárosa: Lomé. Keskeny, észak-déli irányban elnyúló ország Ghána és Benin között.'),
  country('benin', 'Benin', 'afrika', 'Afrika', '204', 2.32, 9.31, EME, 'Fővárosa: Porto-Novo. A Guineai-öböltől a Niger folyóig húzódó nyugat-afrikai állam.'),
  country('nigeria', 'Nigéria', 'afrika', 'Afrika', '566', 8.68, 9.08, ALL, 'Fővárosa: Abuja. Afrika legnépesebb országa és legnagyobb kőolajtermelőinek egyike.'),
  country('zold-foki-koztarsasag', 'Zöld-foki Köztársaság', 'afrika', 'Afrika', '132', -23.96, 15.96, EME, 'Fővárosa: Praia. Vulkanikus szigetcsoport az Atlanti-óceánban Szenegáltól nyugatra.', { aliases: ['Zöld-foki-szigetek', 'Cabo Verde'], microstate: true, zoomTarget: { lon: -23.96, lat: 15.96, scale: 9 } }),
  country('csad', 'Csád', 'afrika', 'Afrika', '148', 18.73, 15.45, KOZ, 'Fővárosa: N\'Djamena. Közép-Afrika északi részén, a Csád-tó és a Tibeszti között fekvő állam.'),
  country('kozep-afrikai-koztarsasag', 'Közép-afrikai Köztársaság', 'afrika', 'Afrika', '140', 20.94, 6.61, EME, 'Fővárosa: Bangui. A kontinens szívében, tengerpart nélkül elhelyezkedő állam.'),
  country('kamerun', 'Kamerun', 'afrika', 'Afrika', '120', 12.35, 7.37, KOZ, 'Fővárosa: Yaoundé. A Guineai-öböltől a Csád-tóig terjedő, változatos tájú közép-afrikai állam.'),
  country('egyenlitoi-guinea', 'Egyenlítői-Guinea', 'afrika', 'Afrika', '226', 10.27, 1.65, EME, 'Fővárosa: Malabo. Szárazföldi területrészből és Bioko szigetéből álló közép-afrikai állam.'),
  country('gabon', 'Gabon', 'afrika', 'Afrika', '266', 11.61, -0.8, EME, 'Fővárosa: Libreville. Az Egyenlítő mentén elterülő, esőerdőkben gazdag közép-afrikai állam.'),
  country('kongoi-koztarsasag', 'Kongói Köztársaság', 'afrika', 'Afrika', '178', 15.83, -0.23, EME, 'Fővárosa: Brazzaville. A Kongó folyó jobb partján fekvő közép-afrikai állam.', { aliases: ['Kongó'] }),
  country('kongoi-dk', 'Kongói Demokratikus Köztársaság', 'afrika', 'Afrika', '180', 21.76, -4.04, ALL, 'Fővárosa: Kinshasa. Afrika második legnagyobb országa a Kongó-medence nagy részén.', { aliases: ['Kongói DK'] }),
  country('sao-tome-es-principe', 'São Tomé és Príncipe', 'afrika', 'Afrika', '678', 6.72, 0.44, EME, 'Fővárosa: São Tomé. Két vulkanikus szigetből álló apró állam a Guineai-öbölben.', { microstate: true, zoomTarget: { lon: 6.72, lat: 0.44, scale: 10 } }),
  country('angola', 'Angola', 'afrika', 'Afrika', '024', 17.87, -11.2, KOZ, 'Fővárosa: Luanda. Délnyugat-afrikai, ásványkincsekben és kőolajban gazdag állam.'),
  country('eritrea', 'Eritrea', 'afrika', 'Afrika', '232', 39.78, 15.18, EME, 'Fővárosa: Aszmara. A Vörös-tenger nyugati partvidékén fekvő kelet-afrikai állam.'),
  country('dzsibuti', 'Dzsibuti', 'afrika', 'Afrika', '262', 42.59, 11.83, EME, 'Fővárosa: Dzsibuti. A Báb el-Mandeb szorosnál fekvő stratégiai kis állam.'),
  country('etiopia', 'Etiópia', 'afrika', 'Afrika', '231', 40.49, 9.15, ALL, 'Fővárosa: Addisz-Abeba. Az Etióp-magasföldön fekvő, népes kelet-afrikai állam.'),
  country('szomalia', 'Szomália', 'afrika', 'Afrika', '706', 46.2, 5.15, KOZ, 'Fővárosa: Mogadishu. Afrika szarván, az Indiai-óceán és az Ádeni-öböl mentén fekvő állam.', { atlasNames: ['Somaliland'] }),
  country('del-szudan', 'Dél-Szudán', 'afrika', 'Afrika', '728', 31.31, 6.88, EME, 'Fővárosa: Juba. A világ legfiatalabb, 2011-ben függetlenné vált állama a Fehér-Nílus mentén.'),
  country('kenya', 'Kenya', 'afrika', 'Afrika', '404', 37.91, -0.02, ALL, 'Fővárosa: Nairobi. Az Egyenlítő és a Kelet-afrikai-árok mentén fekvő, nemzeti parkjairól híres állam.'),
  country('uganda', 'Uganda', 'afrika', 'Afrika', '800', 32.29, 1.37, KOZ, 'Fővárosa: Kampala. A Viktória-tó északi partján elterülő, tengerpart nélküli kelet-afrikai állam.'),
  country('ruanda', 'Ruanda', 'afrika', 'Afrika', '646', 29.87, -1.94, EME, 'Fővárosa: Kigali. Az "ezer domb országa" a Kelet-afrikai-árokvidéken.'),
  country('burundi', 'Burundi', 'afrika', 'Afrika', '108', 29.92, -3.37, EME, 'Fővárosa: Gitega. A Tanganyika-tó északkeleti partján fekvő kis kelet-afrikai állam.'),
  country('tanzania', 'Tanzánia', 'afrika', 'Afrika', '834', 34.89, -6.37, ALL, 'Fővárosa: Dodoma. A Kilimandzsáró, a Szerengeti és Zanzibár hazája Kelet-Afrikában.'),
  country('malawi', 'Malawi', 'afrika', 'Afrika', '454', 34.3, -13.25, EME, 'Fővárosa: Lilongwe. A Malawi-tó nyugati és déli partján elnyúló délkelet-afrikai állam.'),
  country('zambia', 'Zambia', 'afrika', 'Afrika', '894', 27.85, -13.13, KOZ, 'Fővárosa: Lusaka. A Zambézi felső folyásánál fekvő, rézércben gazdag állam.'),
  country('zimbabwe', 'Zimbabwe', 'afrika', 'Afrika', '716', 29.15, -19.02, KOZ, 'Fővárosa: Harare. A Zambézi és a Limpopo között fekvő dél-afrikai állam a Viktória-vízesésnél.'),
  country('mozambik', 'Mozambik', 'afrika', 'Afrika', '508', 35.53, -18.67, KOZ, 'Fővárosa: Maputo. Az Indiai-óceán partján, Madagaszkárral szemben hosszan elnyúló ország.'),
  country('madagaszkar', 'Madagaszkár', 'afrika', 'Afrika', '450', 46.87, -18.77, ALL, 'Fővárosa: Antananarivo. A világ negyedik legnagyobb szigete az Indiai-óceánban.'),
  country('comore-szigetek', 'Comore-szigetek', 'afrika', 'Afrika', '174', 43.68, -11.88, EME, 'Fővárosa: Moroni. Vulkanikus szigetország a Mozambiki-csatorna északi bejáratánál.', { microstate: true, zoomTarget: { lon: 43.68, lat: -11.88, scale: 10 } }),
  country('seychelle-szigetek', 'Seychelle-szigetek', 'afrika', 'Afrika', '690', 55.49, -4.68, EME, 'Fővárosa: Victoria. Gránit- és korallszigetekből álló szigetország az Indiai-óceánban.', { microstate: true, zoomTarget: { lon: 55.49, lat: -4.68, scale: 10 } }),
  country('mauritius', 'Mauritius', 'afrika', 'Afrika', '480', 57.55, -20.35, EME, 'Fővárosa: Port Louis. Madagaszkártól keletre fekvő vulkanikus szigetállam az Indiai-óceánban.', { microstate: true, zoomTarget: { lon: 57.55, lat: -20.35, scale: 10 } }),
  country('namibia', 'Namíbia', 'afrika', 'Afrika', '516', 18.49, -22.96, KOZ, 'Fővárosa: Windhoek. A Namib- és a Kalahári-sivatag találkozásánál fekvő ritkán lakott állam.'),
  country('botswana', 'Botswana', 'afrika', 'Afrika', '072', 24.68, -22.33, KOZ, 'Fővárosa: Gaborone. A Kalahári-medencében és az Okavango-deltánál fekvő gyémánttermelő állam.'),
  country('del-afrikai-koztarsasag', 'Dél-afrikai Köztársaság', 'afrika', 'Afrika', '710', 22.94, -30.56, ALL, 'Közigazgatási fővárosa: Pretoria. Afrika legdélibb és gazdaságilag legfejlettebb állama.', { aliases: ['Dél-Afrika'] }),
  country('lesotho', 'Lesotho', 'afrika', 'Afrika', '426', 28.23, -29.61, EME, 'Fővárosa: Maseru. Teljes egészében a Dél-afrikai Köztársaság által körülölelt hegyvidéki királyság.'),
  country('szvazifold', 'Szváziföld', 'afrika', 'Afrika', '748', 31.47, -26.52, EME, 'Fővárosa: Mbabane. Dél-Afrika és Mozambik között fekvő apró királyság (hivatalosan Eswatini).', { aliases: ['Eswatini'] }),
];

const NORTH_AMERICA_FEATURES = [
  country('kanada', 'Kanada', 'eszak-amerika', 'Észak-Amerika', '124', -106.35, 56.13, ALL, 'Fővárosa: Ottawa. A világ második legnagyobb területű állama Észak-Amerikában.'),
  country('usa', 'Amerikai Egyesült Államok', 'eszak-amerika', 'Észak-Amerika', null, -98.58, 39.83, ALL, 'Fővárosa: Washington. Ötven szövetségi államból álló észak-amerikai nagyhatalom (külbirtokai közé tartozik Puerto Rico).', { atlasIds: ['840', '630', '850'], aliases: ['USA', 'Egyesült Államok'], zoomTarget: { lon: -98, lat: 39, scale: 3.1 } }),
  country('mexiko', 'Mexikó', 'eszak-amerika', 'Észak-Amerika', '484', -102.55, 23.63, ALL, 'Fővárosa: Mexikóváros. A világ legnépesebb spanyol nyelvű állama Észak-Amerika déli részén.'),
  country('belize', 'Belize', 'eszak-amerika', 'Észak-Amerika', '084', -88.5, 17.19, EME, 'Fővárosa: Belmopan. A Yucatán-félsziget délkeleti peremén fekvő angol nyelvű közép-amerikai állam.'),
  country('guatemala', 'Guatemala', 'eszak-amerika', 'Észak-Amerika', '320', -90.23, 15.78, KOZ, 'Fővárosa: Guatemalaváros. Közép-Amerika legnépesebb állama, az egykori maja civilizáció központja.'),
  country('honduras', 'Honduras', 'eszak-amerika', 'Észak-Amerika', '340', -86.24, 15.2, KOZ, 'Fővárosa: Tegucigalpa. A Karib-tenger és a Csendes-óceán között elterülő közép-amerikai ország.'),
  country('salvador', 'Salvador', 'eszak-amerika', 'Észak-Amerika', '222', -88.9, 13.79, KOZ, 'Fővárosa: San Salvador. A közép-amerikai földhíd legkisebb és legsűrűbben lakott állama.', { aliases: ['El Salvador'] }),
  country('nicaragua', 'Nicaragua', 'eszak-amerika', 'Észak-Amerika', '558', -85.21, 12.87, KOZ, 'Fővárosa: Managua. Közép-Amerika legnagyobb területű országa nagy vulkanikus tavakkal.'),
  country('costa-rica', 'Costa Rica', 'eszak-amerika', 'Észak-Amerika', '188', -83.75, 9.75, KOZ, 'Fővárosa: San José. Gazdag élővilágáról és ökoturizmusáról híres közép-amerikai állam.'),
  country('panama', 'Panama', 'eszak-amerika', 'Észak-Amerika', '591', -80.78, 8.54, ALL, 'Fővárosa: Panamaváros. Az Atlanti- és a Csendes-óceánt összekötő Panama-csatorna állama.'),
  country('bahama-szigetek', 'Bahama-szigetek', 'eszak-amerika', 'Észak-Amerika', '044', -77.4, 25.03, KOZ, 'Fővárosa: Nassau. Több száz korallszigetből álló állam Florida délkeleti partjaitól keletre.'),
  country('kuba', 'Kuba', 'eszak-amerika', 'Észak-Amerika', '192', -77.78, 21.52, ALL, 'Fővárosa: Havanna. A Nagy-Antillák és a Karib-térség legnagyobb szigetországa.'),
  country('jamaica', 'Jamaica', 'eszak-amerika', 'Észak-Amerika', '388', -77.3, 18.11, KOZ, 'Fővárosa: Kingston. Kubától délre fekvő karibi szigetállam.'),
  country('haiti', 'Haiti', 'eszak-amerika', 'Észak-Amerika', '332', -72.29, 18.97, KOZ, 'Fővárosa: Port-au-Prince. Hispaniola szigetének nyugati felén elhelyezkedő állam.'),
  country('dominikai-koztarsasag', 'Dominikai Köztársaság', 'eszak-amerika', 'Észak-Amerika', '214', -70.16, 18.74, KOZ, 'Fővárosa: Santo Domingo. Hispaniola szigetének keleti kétharmadát elfoglaló karibi állam.'),
  country('saint-kitts-es-nevis', 'Saint Kitts és Nevis', 'eszak-amerika', 'Észak-Amerika', '659', -62.78, 17.36, EME, 'Fővárosa: Basseterre. Két szigetből álló állam a Kis-Antillákon, Amerika legkisebb országa.', { microstate: true, zoomTarget: { lon: -62.78, lat: 17.36, scale: 11 } }),
  country('antigua-es-barbuda', 'Antigua és Barbuda', 'eszak-amerika', 'Észak-Amerika', '028', -61.79, 17.28, EME, 'Fővárosa: Saint John\'s. Két főszigetből álló kis-antilláki állam.', { microstate: true, zoomTarget: { lon: -61.79, lat: 17.28, scale: 11 } }),
  country('dominikai-kozosseg', 'Dominikai Közösség', 'eszak-amerika', 'Észak-Amerika', '212', -61.37, 15.41, EME, 'Fővárosa: Roseau. Vulkanikus hegyekkel borított karibi szigetállam a Kis-Antillákon.', { aliases: ['Dominika'], microstate: true, zoomTarget: { lon: -61.37, lat: 15.41, scale: 11 } }),
  country('saint-lucia', 'Saint Lucia', 'eszak-amerika', 'Észak-Amerika', '662', -60.98, 13.91, EME, 'Fővárosa: Castries. Vulkanikus csúcsairól ismert karibi szigetállam a Kis-Antillákon.', { microstate: true, zoomTarget: { lon: -60.98, lat: 13.91, scale: 11 } }),
  country('saint-vincent', 'Saint Vincent és a Grenadine-szigetek', 'eszak-amerika', 'Észak-Amerika', '670', -61.2, 13.23, EME, 'Fővárosa: Kingstown. Szigetláncból álló állam a Kis-Antillák déli részén.', { aliases: ['Saint Vincent'], microstate: true, zoomTarget: { lon: -61.2, lat: 13.23, scale: 11 } }),
  country('barbados', 'Barbados', 'eszak-amerika', 'Észak-Amerika', '052', -59.54, 13.19, EME, 'Fővárosa: Bridgetown. A Kis-Antillák legkeletibb, atlanti-óceáni korallszigete.', { microstate: true, zoomTarget: { lon: -59.54, lat: 13.19, scale: 11 } }),
  country('grenada', 'Grenada', 'eszak-amerika', 'Észak-Amerika', '308', -61.68, 12.12, EME, 'Fővárosa: Saint George\'s. A "Fűszersziget" a Kis-Antillák déli részén.', { microstate: true, zoomTarget: { lon: -61.68, lat: 12.12, scale: 11 } }),
  country('trinidad-es-tobago', 'Trinidad és Tobago', 'eszak-amerika', 'Észak-Amerika', '780', -61.27, 10.46, EME, 'Fővárosa: Port of Spain. Venezuela partjaitól északkeletre fekvő, kőolajban gazdag szigetállam.', { zoomTarget: { lon: -61.27, lat: 10.46, scale: 10 } }),
];

const SOUTH_AMERICA_FEATURES = [
  country('kolumbia', 'Kolumbia', 'del-amerika', 'Dél-Amerika', '170', -74.3, 4.57, ALL, 'Fővárosa: Bogotá. Dél-Amerika északnyugati kapuja, a Csendes-óceán és a Karib-tenger partján.'),
  country('venezuela', 'Venezuela', 'del-amerika', 'Dél-Amerika', '862', -66.59, 6.42, ALL, 'Fővárosa: Caracas. Az Orinoco medencéjében és a Karib-tenger partján fekvő olajállam.'),
  country('guyana', 'Guyana', 'del-amerika', 'Dél-Amerika', '328', -58.93, 4.86, EME, 'Fővárosa: Georgetown. Dél-Amerika egyetlen angol hivatalos nyelvű állama a Guyanai-hegyvidéken.'),
  country('suriname', 'Suriname', 'del-amerika', 'Dél-Amerika', '740', -56.03, 3.92, EME, 'Fővárosa: Paramaribo. Dél-Amerika legkisebb független állama, esőerdők borítják.'),
  country('ecuador', 'Ecuador', 'del-amerika', 'Dél-Amerika', '218', -78.18, -1.83, KOZ, 'Fővárosa: Quito. Az Egyenlítő mentén, az Andokban elterülő ország, hozzá tartozik a Galápagos-szigetek.'),
  country('peru', 'Peru', 'del-amerika', 'Dél-Amerika', '604', -75.02, -9.19, ALL, 'Fővárosa: Lima. Az Andok és az Amazonas felső vízgyűjtőjének állama, az Inka Birodalom központja.'),
  country('brazilia', 'Brazília', 'del-amerika', 'Dél-Amerika', '076', -51.93, -14.24, ALL, 'Fővárosa: Brazíliaváros. Dél-Amerika legnagyobb és legnépesebb portugál nyelvű állama.'),
  country('bolivia', 'Bolívia', 'del-amerika', 'Dél-Amerika', '068', -63.59, -16.29, KOZ, 'Alkotmányos fővárosa: Sucre (kormányzati székhely: La Paz). Magashegyi, tengerpart nélküli andoki állam.'),
  country('paraguay', 'Paraguay', 'del-amerika', 'Dél-Amerika', '600', -58.44, -23.44, KOZ, 'Fővárosa: Asunción. Dél-Amerika belsejében fekvő, tengerparttal nem rendelkező állam.'),
  country('chile', 'Chile', 'del-amerika', 'Dél-Amerika', '152', -71.54, -35.68, ALL, 'Fővárosa: Santiago. Az Andok és a Csendes-óceán között több mint 4000 km hosszan elnyúló ország.'),
  country('argentina', 'Argentína', 'del-amerika', 'Dél-Amerika', '032', -63.62, -38.42, ALL, 'Fővárosa: Buenos Aires. A Pampa és Patagónia országa, Dél-Amerika második legnagyobb állama.'),
  country('uruguay', 'Uruguay', 'del-amerika', 'Dél-Amerika', '858', -55.77, -32.52, KOZ, 'Fővárosa: Montevideo. Brazília és Argentína között, a Río de la Plata torkolatánál fekvő állam.'),
];

const OCEANIA_FEATURES = [
  country('ausztralia', 'Ausztrália', 'oceania', 'Ausztrália és Óceánia', '036', 133.78, -25.27, ALL, 'Fővárosa: Canberra. A legkisebb kontinenst elfoglaló szövetségi állam.'),
  country('uj-zeland', 'Új-Zéland', 'oceania', 'Ausztrália és Óceánia', '554', 174.89, -40.9, ALL, 'Fővárosa: Wellington. Az Északi- és a Déli-szigetből álló szigetország a Csendes-óceán délnyugati részén.', { zoomTarget: { lon: 172, lat: -41, scale: 5.5 } }),
  country('papua-uj-guinea', 'Pápua Új-Guinea', 'oceania', 'Ausztrália és Óceánia', '598', 143.96, -6.31, KOZ, 'Fővárosa: Port Moresby. Új-Guinea szigetének keleti felét és környező szigeteket magában foglaló állam.'),
  country('salamon-szigetek', 'Salamon-szigetek', 'oceania', 'Ausztrália és Óceánia', '090', 160.16, -9.65, EME, 'Fővárosa: Honiara. Pápua Új-Guineától keletre elterülő melanéziai szigetország.'),
  country('vanuatu', 'Vanuatu', 'oceania', 'Ausztrália és Óceánia', '548', 167.68, -16.22, EME, 'Fővárosa: Port Vila. Y alakú vulkanikus szigetlánc a Korall-tenger keleti peremén.', { zoomTarget: { lon: 167.68, lat: -16.22, scale: 8 } }),
  country('fidzsi', 'Fidzsi-szigetek', 'oceania', 'Ausztrália és Óceánia', '242', 178.51, -17.43, KOZ, 'Fővárosa: Suva. Több mint háromszáz szigetből álló melanéziai-polinéziai állam.', { aliases: ['Fidzsi'], zoomTarget: { lon: 178, lat: -17.8, scale: 8 } }),
  country('szamoa', 'Szamoa', 'oceania', 'Ausztrália és Óceánia', '882', -172.1, -13.76, EME, 'Fővárosa: Apia. Két fő vulkanikus szigetből álló polinéziai állam.', { microstate: true, zoomTarget: { lon: -172.1, lat: -13.76, scale: 8 } }),
  country('tonga', 'Tonga', 'oceania', 'Ausztrália és Óceánia', '776', -175.2, -21.18, EME, 'Fővárosa: Nuku\'alofa. Polinéziai szigetkirályság a Csendes-óceán déli részén.', { microstate: true, zoomTarget: { lon: -175.2, lat: -21.18, scale: 8 } }),
  country('kiribati', 'Kiribati', 'oceania', 'Ausztrália és Óceánia', '296', 173.0, 1.4, EME, 'Fővárosa: South Tarawa. Az Egyenlítő és a dátumválasztó vonal mentén szétszórt atoll-állam.', { microstate: true, zoomTarget: { lon: 173, lat: 1.4, scale: 7 } }),
  country('tuvalu', 'Tuvalu', 'oceania', 'Ausztrália és Óceánia', null, 179.19, -8.52, EME, 'Fővárosa: Funafuti. Kilenc alacsony korallatollból álló polinéziai miniállam.', { microstate: true, boxR: 0.25, zoomTarget: { lon: 179.19, lat: -8.52, scale: 9 } }),
  country('nauru', 'Nauru', 'oceania', 'Ausztrália és Óceánia', '520', 166.93, -0.52, EME, 'Kormányzati központja: Yaren. A világ legkisebb független szigetköztársasága Mikronéziában.', { microstate: true, zoomTarget: { lon: 166.93, lat: -0.52, scale: 9 } }),
  country('marshall-szigetek', 'Marshall-szigetek', 'oceania', 'Ausztrália és Óceánia', '584', 170.33, 7.02, EME, 'Fővárosa: Majuro. Két párhuzamos korallatoll-láncból álló mikronéziai állam.', { microstate: true, zoomTarget: { lon: 170.33, lat: 7.02, scale: 7 } }),
  country('mikronezia', 'Mikronézia', 'oceania', 'Ausztrália és Óceánia', '583', 158.16, 6.92, EME, 'Fővárosa: Palikir. A Karolina-szigetek több száz szigetét felölelő szövetségi állam.', { aliases: ['Mikronéziai Szövetségi Államok'], microstate: true, zoomTarget: { lon: 158.16, lat: 6.92, scale: 7 } }),
  country('palau', 'Palau', 'oceania', 'Ausztrália és Óceánia', '585', 134.41, 7.29, EME, 'Fővárosa: Ngerulmud. A Fülöp-szigetektől délkeletre fekvő nyugati-mikronéziai szigetország.', { microstate: true, zoomTarget: { lon: 134.41, lat: 7.29, scale: 8 } }),
];

export const WORLD_COUNTRIES_PACK = {
  id: 'world-countries',
  subject: 'geography',
  packGroup: 'world-political',
  packGroupLabel: 'A világ politikai térképe',
  topic: 'world-countries',
  renderer: 'geo-map-canvas',
  tier: 'free',
  requireHighResAtlas: true,
  title: 'A világ országai',
  subtitle: 'Politikai vaktérkép • 197 állam',
  hubTitle: 'A világ országai',
  hubSubtitle: '197 állam',
  summary: 'A világ 197 állama kontinensek szerint, pontos országhatárokkal',
  description:
    'Gyakorold a világ 197 államát általános iskolai, középszintű és emelt szintű érettségi bontásban, 50m felbontású országhatárokkal.',

  categoryOrder: ['europa', 'azsia', 'afrika', 'eszak-amerika', 'del-amerika', 'oceania'],
  layerOrder: ['azsia', 'afrika', 'eszak-amerika', 'del-amerika', 'europa', 'oceania'],

  categories: {
    europa: {
      id: 'europa',
      label: 'Európa',
      short: 'Európa',
      color: '#d4ab35',
      stroke: '#8c6910',
      badgeClass: 'badge--europa',
      geometry: 'polygon',
      opacityScale: 0.9,
      strokeOpacity: 0.72,
    },
    azsia: {
      id: 'azsia',
      label: 'Ázsia',
      short: 'Ázsia',
      color: '#b86535',
      stroke: '#7c3e18',
      badgeClass: 'badge--azsia',
      geometry: 'polygon',
      opacityScale: 0.9,
      strokeOpacity: 0.72,
    },
    afrika: {
      id: 'afrika',
      label: 'Afrika',
      short: 'Afrika',
      color: '#7e5ea6',
      stroke: '#573b7d',
      badgeClass: 'badge--afrika',
      geometry: 'polygon',
      opacityScale: 0.9,
      strokeOpacity: 0.72,
    },
    'eszak-amerika': {
      id: 'eszak-amerika',
      label: 'Észak- és Közép-Amerika',
      short: 'Észak-Am.',
      color: '#2563eb',
      stroke: '#1d4ed8',
      badgeClass: 'badge--eszak-amerika',
      geometry: 'polygon',
      opacityScale: 0.9,
      strokeOpacity: 0.72,
    },
    'del-amerika': {
      id: 'del-amerika',
      label: 'Dél-Amerika',
      short: 'Dél-Am.',
      color: '#c23252',
      stroke: '#881337',
      badgeClass: 'badge--del-amerika',
      geometry: 'polygon',
      opacityScale: 0.9,
      strokeOpacity: 0.72,
    },
    oceania: {
      id: 'oceania',
      label: 'Ausztrália és Óceánia',
      short: 'Óceánia',
      color: '#0284c7',
      stroke: '#075985',
      badgeClass: 'badge--oceania',
      geometry: 'polygon',
      opacityScale: 0.9,
      strokeOpacity: 0.72,
    },
  },

  subcategories: {},
  continents: [
    'Európa',
    'Ázsia',
    'Afrika',
    'Észak-Amerika',
    'Dél-Amerika',
    'Ausztrália és Óceánia',
  ],
  regionViews: WORLD_POLITICAL_REGION_VIEWS,

  features: [
    ...EUROPE_FEATURES,
    ...ASIA_FEATURES,
    ...AFRICA_FEATURES,
    ...NORTH_AMERICA_FEATURES,
    ...SOUTH_AMERICA_FEATURES,
    ...OCEANIA_FEATURES,
  ],
};
