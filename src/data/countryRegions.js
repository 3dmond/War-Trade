// World regions used by the global rank selector. Continents group official
// sub-regions, so a large continent can be scanned by smaller parts instead
// of all at once. Every WarEra country code belongs to exactly one sub-region.
const AFRICA_SUBS = [
  { id: 'africa-north', name: 'North Africa', countries: ['DZ', 'EG', 'LY', 'MA', 'SD', 'TN'] },
  { id: 'africa-west', name: 'West Africa', countries: ['BJ', 'BF', 'CV', 'CI', 'GM', 'GH', 'GN', 'GW', 'LR', 'ML', 'MR', 'NE', 'NG', 'SN', 'SL', 'TG'] },
  { id: 'africa-middle', name: 'Middle Africa', countries: ['AO', 'CM', 'CF', 'TD', 'CG', 'CD', 'GQ', 'GA', 'ST'] },
  { id: 'africa-east', name: 'East Africa', countries: ['BI', 'DJ', 'ER', 'ET', 'KE', 'KM', 'MG', 'MW', 'MU', 'MZ', 'RW', 'SO', 'SS', 'TZ', 'UG', 'ZM', 'ZW'] },
  { id: 'africa-south', name: 'Southern Africa', countries: ['BW', 'SZ', 'LS', 'NA', 'ZA'] }
];
const ASIA_SUBS = [
  { id: 'asia-central', name: 'Central Asia', countries: ['KZ', 'KG', 'TJ', 'TM', 'UZ'] },
  { id: 'asia-east', name: 'East Asia', countries: ['CN', 'JP', 'KP', 'KR', 'MN', 'TW'] },
  { id: 'asia-southeast', name: 'South-East Asia', countries: ['BN', 'KH', 'ID', 'LA', 'MY', 'MM', 'PH', 'SG', 'TH', 'TL', 'VN'] },
  { id: 'asia-south', name: 'South Asia', countries: ['AF', 'BD', 'BT', 'IN', 'IR', 'MV', 'NP', 'PK', 'LK'] },
  { id: 'asia-west', name: 'West Asia', countries: ['AM', 'AZ', 'BH', 'CY', 'GE', 'IQ', 'IL', 'JO', 'KW', 'LB', 'OM', 'PS', 'QA', 'SA', 'SY', 'TR', 'AE', 'YE'] }
];
const EUROPE_SUBS = [
  { id: 'europe-north', name: 'Northern Europe', countries: ['DK', 'EE', 'FI', 'IS', 'IE', 'LV', 'LT', 'NO', 'SE', 'UK'] },
  { id: 'europe-west', name: 'Western Europe', countries: ['AT', 'BE', 'FR', 'DE', 'LI', 'LU', 'NL', 'CH'] },
  { id: 'europe-east', name: 'Eastern Europe', countries: ['BY', 'BG', 'CZ', 'HU', 'MD', 'PL', 'RO', 'RU', 'SK', 'UA'] },
  { id: 'europe-south', name: 'Southern Europe', countries: ['AD', 'AL', 'BA', 'HR', 'GR', 'IT', 'XK', 'MT', 'ME', 'MK', 'PT', 'RS', 'SI', 'ES', 'VA'] }
];
const NORTH_AMERICA_SUBS = [
  { id: 'na-north', name: 'Northern America', countries: ['CA', 'GL', 'US'] },
  { id: 'na-central', name: 'Central America', countries: ['BZ', 'CR', 'SV', 'GT', 'HN', 'MX', 'NI', 'PA'] },
  { id: 'na-caribbean', name: 'Caribbean', countries: ['BS', 'CU', 'DO', 'HT', 'JM', 'PR', 'TT'] }
];
const SOUTH_AMERICA_SUBS = [
  { id: 'sa-main', name: 'South America', countries: ['AR', 'BO', 'BR', 'CL', 'CO', 'EC', 'GY', 'PY', 'PE', 'SR', 'UY', 'VE'] }
];
const OCEANIA_SUBS = [
  { id: 'oc-anz', name: 'Australia & New Zealand', countries: ['AU', 'NZ'] },
  { id: 'oc-melanesia', name: 'Melanesia', countries: ['FJ', 'PG', 'SB', 'VU'] }
];

export const REGIONS = [
  { id: 'africa', name: 'Africa', subregions: AFRICA_SUBS },
  { id: 'asia', name: 'Asia', subregions: ASIA_SUBS },
  { id: 'europe', name: 'Europe', subregions: EUROPE_SUBS },
  { id: 'north-america', name: 'North America', subregions: NORTH_AMERICA_SUBS },
  { id: 'south-america', name: 'South America', subregions: SOUTH_AMERICA_SUBS },
  { id: 'oceania', name: 'Oceania', subregions: OCEANIA_SUBS }
];

// Backward-compatible flat country list per continent (all sub-regions).
REGIONS.forEach((region) => {
  region.countries = region.subregions.flatMap((sub) => sub.countries);
});

export const REGION_BY_ID = {};
REGIONS.forEach((region) => {
  REGION_BY_ID[region.id] = region;
  region.subregions.forEach((sub) => {
    REGION_BY_ID[sub.id] = sub;
  });
});

export function isContinent(id) {
  return REGIONS.some((region) => region.id === id);
}

export function subregionIdsOf(id) {
  const region = REGIONS.find((r) => r.id === id);
  if (region) return region.subregions.map((sub) => sub.id);
  return [id];
}

export function allSubregionIds(id) {
  return subregionIdsOf(id);
}

export function continentOf(id) {
  for (const region of REGIONS) {
    if (region.id === id) return region;
    if (region.subregions.some((sub) => sub.id === id)) return region;
  }
  return null;
}