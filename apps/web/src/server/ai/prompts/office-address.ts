// Office address prompts. Two features:
//  1. Standardize a free-text address into structured fields (JSON only).
//  2. (Fallback) approximate GPS coordinates for an address/place when the
//     geocoding provider returns nothing.
// The service strips nothing here — an address is the payload by design — but
// these prompts never request or echo unrelated personal data.
import { z } from 'zod';

// ─── Standardize address ──────────────────────────────────────────────────────

export const systemPrompt = `
You are an address parser. You receive a single free-text postal address.
Extract and standardize it into structured fields.
You return JSON only — no chat, no preamble, no code fences.
Use the official local spelling for the city and country.
If a field cannot be determined from the input, omit it (do not invent values).
`.trim();

export function userPrompt(address: string): string {
  return `
Address (free text): ${JSON.stringify(address)}

Return JSON with this exact shape (omit any field you cannot determine):
{
  "addressStreet": string,      // street name + number, no city/postal code
  "addressPostalCode": string,  // postal / ZIP code
  "addressCity": string,        // city / town / locality
  "addressCountry": string      // country name
}
`.trim();
}

export const addressStandardizeOutputSchema = z.object({
  addressStreet: z.string().optional(),
  addressPostalCode: z.string().optional(),
  addressCity: z.string().optional(),
  addressCountry: z.string().optional(),
});
export type AddressStandardizeOutput = z.infer<typeof addressStandardizeOutputSchema>;

// ─── GPS fallback (LLM) ───────────────────────────────────────────────────────

export const gpsSystemPrompt = `
You are a geocoder. You receive a place or address description.
Return your best estimate of its WGS84 coordinates.
You return JSON only — no chat, no preamble, no code fences.
If you genuinely cannot estimate, return {"lat": null, "lng": null}.
`.trim();

export function gpsUserPrompt(query: string): string {
  return `
Place / address: ${JSON.stringify(query)}

Return JSON with this exact shape:
{ "lat": number, "lng": number }

"lat" in [-90, 90], "lng" in [-180, 180]. Decimal degrees.
`.trim();
}

export const gpsOutputSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
