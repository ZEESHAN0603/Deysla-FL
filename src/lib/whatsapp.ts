import { COMPANY_DATA } from "../data/company";

/**
 * Returns a normalized WhatsApp wa.me URL using digits-only international format
 * (per WhatsApp documentation: no leading "+", spaces, dashes, or brackets).
 */
export function buildWhatsAppUrl(message?: string, phone: string = COMPANY_DATA.contact.phone): string {
  const digitsOnly = phone.replace(/\D/g, "");
  const baseUrl = `https://wa.me/${digitsOnly}`;
  if (message && message.trim().length > 0) {
    return `${baseUrl}?text=${encodeURIComponent(message)}`;
  }
  return baseUrl;
}
