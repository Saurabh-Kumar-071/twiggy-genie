export const SUPPORTED_CITIES = [
  "Bengaluru",
  "Mumbai",
  "Delhi",
  "Hyderabad",
  "Pune",
  "Chennai",
] as const;

export type SupportedCity = (typeof SUPPORTED_CITIES)[number];

export interface CityCenter {
  lat: number;
  lng: number;
  defaultAddress: string;
}

export const CITY_CENTERS: Record<SupportedCity, CityCenter> = {
  Bengaluru: {
    lat: 12.9716,
    lng: 77.5946,
    defaultAddress: "MG Road, City Centre, Bengaluru",
  },
  Mumbai: {
    lat: 19.076,
    lng: 72.8777,
    defaultAddress: "Bandra-Kurla Complex, City Centre, Mumbai",
  },
  Delhi: {
    lat: 28.6139,
    lng: 77.209,
    defaultAddress: "Connaught Place, City Centre, Delhi",
  },
  Hyderabad: {
    lat: 17.385,
    lng: 78.4867,
    defaultAddress: "Hitech City / Banjara Hills Centre, Hyderabad",
  },
  Pune: {
    lat: 18.5204,
    lng: 73.8567,
    defaultAddress: "Shivajinagar, City Centre, Pune",
  },
  Chennai: {
    lat: 13.0827,
    lng: 80.2707,
    defaultAddress: "T. Nagar, City Centre, Chennai",
  },
};

const CITY_ALIASES: Record<string, SupportedCity> = {
  bengaluru: "Bengaluru",
  bangalore: "Bengaluru",
  blr: "Bengaluru",
  mumbai: "Mumbai",
  bombay: "Mumbai",
  bom: "Mumbai",
  delhi: "Delhi",
  "new delhi": "Delhi",
  ncr: "Delhi",
  hyderabad: "Hyderabad",
  hyd: "Hyderabad",
  pune: "Pune",
  poona: "Pune",
  chennai: "Chennai",
  madras: "Chennai",
};

export function normalizeCity(input: string): SupportedCity | null {
  const key = input.trim().toLowerCase().replace(/\s+/g, " ");
  return CITY_ALIASES[key] ?? null;
}

export function getCityCenter(city: SupportedCity): CityCenter {
  return CITY_CENTERS[city];
}
