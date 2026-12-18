// GST state and Union Territory codes (the first two characters of a GSTIN).
export const STATES: [string, string][] = [
  ["01", "Jammu & Kashmir"], ["02", "Himachal Pradesh"], ["03", "Punjab"], ["04", "Chandigarh"],
  ["05", "Uttarakhand"], ["06", "Haryana"], ["07", "Delhi"], ["08", "Rajasthan"],
  ["09", "Uttar Pradesh"], ["10", "Bihar"], ["11", "Sikkim"], ["12", "Arunachal Pradesh"],
  ["13", "Nagaland"], ["14", "Manipur"], ["15", "Mizoram"], ["16", "Tripura"],
  ["17", "Meghalaya"], ["18", "Assam"], ["19", "West Bengal"], ["20", "Jharkhand"],
  ["21", "Odisha"], ["22", "Chhattisgarh"], ["23", "Madhya Pradesh"], ["24", "Gujarat"],
  ["26", "Dadra & Nagar Haveli and Daman & Diu"], ["27", "Maharashtra"], ["29", "Karnataka"],
  ["30", "Goa"], ["31", "Lakshadweep"], ["32", "Kerala"], ["33", "Tamil Nadu"],
  ["34", "Puducherry"], ["35", "Andaman & Nicobar Islands"], ["36", "Telangana"],
  ["37", "Andhra Pradesh"], ["38", "Ladakh"], ["97", "Other Territory"], ["99", "Centre Jurisdiction"],
];

const BY_CODE = new Map(STATES);
const norm = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z]/g, "");
const BY_NAME = new Map(STATES.map(([code, name]) => [norm(name), code]));

export function stateName(code: string): string {
  return BY_CODE.get(code) ?? code;
}

/** State code from text such as "32-Kerala", "32" or "Kerala". Null when it cannot be told. */
export function stateCodeFromText(text: string): string | null {
  const t = text.trim();
  if (!t) return null;
  const lead = t.match(/^(\d{2})(?!\d)/);
  if (lead) return BY_CODE.has(lead[1]) ? lead[1] : null;
  return BY_NAME.get(norm(t)) ?? null;
}
