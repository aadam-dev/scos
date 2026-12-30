/** SCOS is used in many countries, so every amount is kept in one currency. The database checks it too. */
export const CURRENCY = "USD";

export const amount = (n: number) => Number(n).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const usd = (n: number) => `${CURRENCY} ${amount(n)}`;

/** A rate the committee typed in: how much of its own currency one dollar buys, and the day it was checked. */
export interface Rate {
  currency: string;
  per_usd: number;
  checked_on: string;
}

/**
 * A number as people write it: "1,250.50", "45,75" and "1 250" all work. Empty text gives nothing.
 * Text that could mean two things is refused, never guessed at.
 */
export function typedNumber(value: unknown): number {
  const s = String(value ?? "").trim().replace(/[\u0660-\u0669\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) & 15)).replaceAll("\u066b", ".").replaceAll("\u066c", ",").replace(/(\d)[\s\u00a0\u202f'](?=\d{3})/g, "$1");
  if (/^\d*\.?\d+$|^\d+\.$/.test(s)) return Number(s);
  if (/^[1-9]\d{0,2}(,\d{3})+(\.\d*)?$/.test(s)) return Number(s.replaceAll(",", ""));
  if (/^\d+,\d{1,2}$|^0,\d+$/.test(s)) return Number(s.replace(",", "."));
  return Number.NaN;
}
/** More than this in one entry is a slip of the finger or a wrong rate. The database checks it too. */
export const MOST_USD = 1_000_000;
/** Rates are kept to six decimals, so they are used that way too. */
export const roundRate = (r: number) => Math.round(r * 1e6) / 1e6;

/** Local money to dollars, to the cent. Null until both numbers make sense. The database rounds the same way. */
export function toUsd(local: number, rate: number): number | null {
  const perUsd = roundRate(rate);
  if (!(local > 0) || !(perUsd > 0) || !Number.isFinite(local) || !Number.isFinite(perUsd)) return null;
  // The small nudge keeps halves of a cent rounding up in spite of binary fractions.
  return Math.round((local / perUsd) * 100 + 1e-7) / 100;
}

/** A rate is worth checking again after a week. */
export const rateIsOld = (r: Pick<Rate, "checked_on">, today = new Date().toISOString().slice(0, 10)) => Date.parse(today) - Date.parse(r.checked_on) >= 7 * 86_400_000;

/**
 * Written out, not read from the browser: a server and a browser can name or order currencies differently,
 * and React then rebuilds the page and loses what was typed. Currencies no longer in use are left out.
 */
const CURRENCIES: Record<string, string> = {
  AFN: "Afghan Afghani",
  ALL: "Albanian Lek",
  DZD: "Algerian Dinar",
  AOA: "Angolan Kwanza",
  ARS: "Argentine Peso",
  AMD: "Armenian Dram",
  AWG: "Aruban Florin",
  AUD: "Australian Dollar",
  AZN: "Azerbaijani Manat",
  BSD: "Bahamian Dollar",
  BHD: "Bahraini Dinar",
  BDT: "Bangladeshi Taka",
  BBD: "Barbadian Dollar",
  BYN: "Belarusian Ruble",
  BZD: "Belize Dollar",
  BMD: "Bermudan Dollar",
  BTN: "Bhutanese Ngultrum",
  BOB: "Bolivian Boliviano",
  BAM: "Bosnia-Herzegovina Convertible Mark",
  BWP: "Botswanan Pula",
  BRL: "Brazilian Real",
  GBP: "British Pound",
  BND: "Brunei Dollar",
  BIF: "Burundian Franc",
  KHR: "Cambodian Riel",
  CAD: "Canadian Dollar",
  CVE: "Cape Verdean Escudo",
  XCG: "Caribbean Guilder",
  KYD: "Cayman Islands Dollar",
  XAF: "Central African CFA Franc",
  XPF: "CFP Franc",
  CLP: "Chilean Peso",
  CNY: "Chinese Yuan",
  COP: "Colombian Peso",
  KMF: "Comorian Franc",
  CDF: "Congolese Franc",
  CRC: "Costa Rican Colón",
  CUP: "Cuban Peso",
  CZK: "Czech Koruna",
  DKK: "Danish Krone",
  DJF: "Djiboutian Franc",
  DOP: "Dominican Peso",
  XCD: "East Caribbean Dollar",
  EGP: "Egyptian Pound",
  ERN: "Eritrean Nakfa",
  ETB: "Ethiopian Birr",
  EUR: "Euro",
  FKP: "Falkland Islands Pound",
  FJD: "Fijian Dollar",
  GMD: "Gambian Dalasi",
  GEL: "Georgian Lari",
  GHS: "Ghanaian Cedi",
  GIP: "Gibraltar Pound",
  GTQ: "Guatemalan Quetzal",
  GNF: "Guinean Franc",
  GYD: "Guyanaese Dollar",
  HTG: "Haitian Gourde",
  HNL: "Honduran Lempira",
  HKD: "Hong Kong Dollar",
  HUF: "Hungarian Forint",
  ISK: "Icelandic Króna",
  INR: "Indian Rupee",
  IDR: "Indonesian Rupiah",
  IRR: "Iranian Rial",
  IQD: "Iraqi Dinar",
  ILS: "Israeli New Shekel",
  JMD: "Jamaican Dollar",
  JPY: "Japanese Yen",
  JOD: "Jordanian Dinar",
  KZT: "Kazakhstani Tenge",
  KES: "Kenyan Shilling",
  KWD: "Kuwaiti Dinar",
  KGS: "Kyrgystani Som",
  LAK: "Laotian Kip",
  LBP: "Lebanese Pound",
  LSL: "Lesotho Loti",
  LRD: "Liberian Dollar",
  LYD: "Libyan Dinar",
  MOP: "Macanese Pataca",
  MKD: "Macedonian Denar",
  MGA: "Malagasy Ariary",
  MWK: "Malawian Kwacha",
  MYR: "Malaysian Ringgit",
  MVR: "Maldivian Rufiyaa",
  MRU: "Mauritanian Ouguiya",
  MUR: "Mauritian Rupee",
  MXN: "Mexican Peso",
  MDL: "Moldovan Leu",
  MNT: "Mongolian Tugrik",
  MAD: "Moroccan Dirham",
  MZN: "Mozambican Metical",
  MMK: "Myanmar Kyat",
  NAD: "Namibian Dollar",
  NPR: "Nepalese Rupee",
  TWD: "New Taiwan Dollar",
  NZD: "New Zealand Dollar",
  NIO: "Nicaraguan Córdoba",
  NGN: "Nigerian Naira",
  KPW: "North Korean Won",
  NOK: "Norwegian Krone",
  OMR: "Omani Rial",
  PKR: "Pakistani Rupee",
  PAB: "Panamanian Balboa",
  PGK: "Papua New Guinean Kina",
  PYG: "Paraguayan Guarani",
  PEN: "Peruvian Sol",
  PHP: "Philippine Peso",
  PLN: "Polish Zloty",
  QAR: "Qatari Riyal",
  RON: "Romanian Leu",
  RUB: "Russian Ruble",
  RWF: "Rwandan Franc",
  SVC: "Salvadoran Colón",
  WST: "Samoan Tala",
  STN: "São Tomé & Príncipe Dobra",
  SAR: "Saudi Riyal",
  RSD: "Serbian Dinar",
  SCR: "Seychellois Rupee",
  SLE: "Sierra Leonean Leone",
  SGD: "Singapore Dollar",
  SBD: "Solomon Islands Dollar",
  SOS: "Somali Shilling",
  ZAR: "South African Rand",
  KRW: "South Korean Won",
  SSP: "South Sudanese Pound",
  LKR: "Sri Lankan Rupee",
  SHP: "St. Helena Pound",
  SDG: "Sudanese Pound",
  SRD: "Surinamese Dollar",
  SZL: "Swazi Lilangeni",
  SEK: "Swedish Krona",
  CHF: "Swiss Franc",
  SYP: "Syrian Pound",
  TJS: "Tajikistani Somoni",
  TZS: "Tanzanian Shilling",
  THB: "Thai Baht",
  TOP: "Tongan Paʻanga",
  TTD: "Trinidad & Tobago Dollar",
  TND: "Tunisian Dinar",
  TRY: "Turkish Lira",
  TMT: "Turkmenistani Manat",
  UGX: "Ugandan Shilling",
  UAH: "Ukrainian Hryvnia",
  AED: "United Arab Emirates Dirham",
  UYU: "Uruguayan Peso",
  UZS: "Uzbekistani Som",
  VUV: "Vanuatu Vatu",
  VES: "Venezuelan Bolívar",
  VND: "Vietnamese Dong",
  XOF: "West African CFA Franc",
  YER: "Yemeni Rial",
  ZMW: "Zambian Kwacha",
  ZWG: "Zimbabwean Gold",
};

/** The committee's own currencies first, then every other one, by name. */
export function currencyChoices(rates: Pick<Rate, "currency">[]) {
  const own = rates.map((r) => r.currency).filter((c) => c !== CURRENCY);
  return {
    own: own.map((code) => ({ code, name: CURRENCIES[code] ?? code })),
    others: Object.entries(CURRENCIES).filter(([code]) => !own.includes(code)).map(([code, name]) => ({ code, name })),
  };
}
