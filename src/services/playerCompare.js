import { getGamePpValue, getItemValuePerPp } from '../data/marketMath';
import { api } from './wareraApi';

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

/**
 * One citizen summary for the compare view: skills come from the profile,
 * wealth from the live stats, and output and profit from the company roster.
 * The money per PP uses the same game rate as the rest of the app.
 */
export function summarizePlayer(dossier, ppMoney = {}) {
  const user = dossier?.user || {};
  const companies = Array.isArray(dossier?.companies) ? dossier.companies : [];

  let dailyPp = 0;
  let dailyWage = 0;
  let dailyValue = 0;
  let workers = 0;

  const companyRows = companies.map((company, index) => {
    const employees = Array.isArray(company?.employees) ? company.employees : [];
    const itemCode = company?.itemCode || employees[0]?.companyItemCode || employees[0]?.estimate?.itemCode || null;
    const rate = itemCode
      ? (ppMoney?.[itemCode] !== undefined ? getGamePpValue(itemCode, ppMoney) : getItemValuePerPp(itemCode))
      : 0;

    let companyPp = 0;
    let companyWage = 0;
    employees.forEach((worker) => {
      companyPp += num(worker?.dailyOutputPp) || num(worker?.estimate?.production) * 24;
      companyWage += num(worker?.dailyWage) || num(worker?.wage ?? worker?.estimate?.wage) * 24;
    });

    const managerPay = num(company?.managerPay);
    const companyValue = companyPp * rate;
    dailyPp += companyPp;
    dailyWage += companyWage;
    dailyValue += companyValue;
    workers += employees.length;

    return {
      id: company?._id || company?.id || `company-${index}`,
      name: company?.name || 'Company',
      itemCode,
      workers: employees.length,
      dailyPp: companyPp,
      dailyValue: companyValue,
      dailyWage: companyWage + managerPay,
      dailyProfit: companyValue - companyWage - managerPay
    };
  });

  companyRows.sort((a, b) => b.dailyProfit - a.dailyProfit);
  const wealth = user?.stats?.wealth || {};
  const skills = user?.skills || {};

  return {
    user,
    wealth,
    skills,
    companies: companyRows,
    companyCount: companyRows.length,
    workerCount: workers,
    dailyPp,
    dailyValue,
    dailyWage,
    dailyProfit: dailyValue - dailyWage,
    bestCompany: companyRows[0] || null
  };
}

export function playerName(user) {
  return user?.username || 'Unknown citizen';
}

export function skillLevel(skills, key) {
  return num(skills?.[key]?.level);
}

const dossierCache = new Map();
const CACHE_MS = 60 * 1000;

/** Load a full dossier for any citizen. Short cache so a re-pick stays fast. */
export async function loadPlayerDossier(userId) {
  if (!userId) return null;
  const hit = dossierCache.get(userId);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.dossier;
  const dossier = await api.resolveUserFull(userId);
  dossierCache.set(userId, { at: Date.now(), dossier });
  return dossier;
}

/** Find citizens by name in any country. Returns a short lite list. */
export async function searchCitizens(text) {
  const query = (text || '').trim();
  if (query.length < 2) return [];
  const ids = await api.searchUsers(query);
  const lite = await Promise.all(
    (Array.isArray(ids) ? ids : []).slice(0, 10).map((id) => api.getUserLite(id))
  );
  return lite
    .filter(Boolean)
    .sort((a, b) => num(b?.leveling?.level) - num(a?.leveling?.level));
}
