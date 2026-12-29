/**
 * Curated country labels for the SC world map.
 * We own these names so Palestine is never dropped by a third-party basemap.
 */
export type CountryLabel = {
  code: string;
  name: string;
  /** Approximate label anchor [lon, lat] */
  anchor: [number, number];
};

export const COUNTRY_LABELS: CountryLabel[] = [
  { code: "PS", name: "Palestine", anchor: [35.2, 31.9] },
  { code: "GH", name: "Ghana", anchor: [-1.0, 7.9] },
  { code: "NG", name: "Nigeria", anchor: [8.0, 9.0] },
  { code: "EG", name: "Egypt", anchor: [30.0, 26.0] },
  { code: "JO", name: "Jordan", anchor: [36.0, 31.2] },
  { code: "LB", name: "Lebanon", anchor: [35.8, 33.8] },
  { code: "TR", name: "Türkiye", anchor: [35.0, 39.0] },
  { code: "MY", name: "Malaysia", anchor: [102.0, 4.0] },
  { code: "ID", name: "Indonesia", anchor: [118.0, -2.0] },
  { code: "GB", name: "United Kingdom", anchor: [-1.5, 52.5] },
  { code: "CA", name: "Canada", anchor: [-96.0, 56.0] },
  { code: "US", name: "United States", anchor: [-98.0, 39.0] },
  { code: "ZA", name: "South Africa", anchor: [25.0, -29.0] },
  { code: "KE", name: "Kenya", anchor: [37.9, 0.0] },
  { code: "SN", name: "Senegal", anchor: [-14.5, 14.5] },
  { code: "MA", name: "Morocco", anchor: [-7.0, 32.0] },
  { code: "TN", name: "Tunisia", anchor: [9.5, 34.0] },
  { code: "AE", name: "United Arab Emirates", anchor: [54.0, 24.0] },
  { code: "PK", name: "Pakistan", anchor: [69.0, 30.0] },
  { code: "BD", name: "Bangladesh", anchor: [90.3, 23.7] },
  { code: "IN", name: "India", anchor: [78.0, 22.0] },
  { code: "SG", name: "Singapore", anchor: [103.8, 1.35] },
  { code: "AU", name: "Australia", anchor: [134.0, -25.0] },
  { code: "DE", name: "Germany", anchor: [10.0, 51.0] },
  { code: "FR", name: "France", anchor: [2.5, 46.5] },
];

const ring = (points: [number, number][]): GeoJSON.Polygon => ({ type: "Polygon", coordinates: [[...points, points[0]]] });

/** Simplified outlines for a world-scale map: the West Bank and Gaza. */
export const PALESTINE_POLYGONS: GeoJSON.FeatureCollection = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { name: "Palestine", part: "West Bank" },
      geometry: ring([
        [35.3976, 31.4891], [34.9274, 31.3534], [34.9705, 31.6168], [35.2259, 31.7543], [34.9746, 31.8666],
        [35.1839, 32.5325], [35.5457, 32.394], [35.5453, 31.7825],
      ]),
    },
    {
      type: "Feature",
      properties: { name: "Palestine", part: "Gaza" },
      geometry: ring([[34.22, 31.32], [34.265, 31.22], [34.37, 31.3], [34.36, 31.37], [34.56, 31.54], [34.49, 31.595]]),
    },
  ],
};

export function assertPalestinePresent() {
  const label = COUNTRY_LABELS.find((c) => c.code === "PS" && c.name === "Palestine");
  if (!label) {
    throw new Error("Palestine label missing from COUNTRY_LABELS");
  }
  if (PALESTINE_POLYGONS.features.length < 2) {
    throw new Error("Palestine polygons incomplete");
  }
  return true;
}
