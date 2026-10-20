// Copy of frontend/src/data/dnsHosts.ts (Metro bundles only mobile/): keep the two in step.
/**
 * Where to click to publish a record, per DNS host (detected server-side from the zone's nameservers,
 * email_checker/dns_host.py). Steps are written for adding one TXT record; the record card supplies
 * the exact Name and Value. Unknown hosts get the generic guide.
 */

export interface HostGuide {
  /** what this host calls the name field, and how the zone's root is written there */
  nameField: string;
  root: string;
  steps: string[];
}

const GENERIC: HostGuide = {
  nameField: "Name (or Host)",
  root: "@",
  steps: [
    "Sign in where you bought the domain or manage its DNS, and open the domain's DNS settings (often called DNS, DNS records, Zone editor or Advanced DNS).",
    "Add a new record, or edit the existing one of the same type and name: a domain must have only one SPF and one DMARC record.",
    "Choose the type shown on the card (TXT), put the Name in the name field and paste the Value. Leave TTL at its default.",
    "Save, wait a few minutes, then press \"Check if it's live\" on the card.",
  ],
};

export const HOST_GUIDES: Record<string, HostGuide> = {
  cloudflare: {
    nameField: "Name",
    root: "@",
    steps: [
      "Open Cloudflare, click your domain, then DNS → Records in the left menu.",
      "If a record of the same type and name exists, click Edit on it; otherwise click Add record.",
      "Type: TXT. Name: as shown on the card (Cloudflare adds the domain itself). Content: paste the Value. TTL: Auto.",
      "Click Save. Cloudflare publishes within a minute; then press \"Check if it's live\" on the card.",
    ],
  },
  godaddy: {
    nameField: "Name",
    root: "@",
    steps: [
      "Open GoDaddy, go to My Products, and next to your domain choose DNS (or Manage DNS).",
      "In DNS Records, click Add New Record, or the pencil next to the existing record of the same type and name.",
      "Type: TXT. Name: as shown on the card (GoDaddy adds the domain itself). Value: paste it. TTL: Default.",
      "Click Save. GoDaddy can take up to an hour; then press \"Check if it's live\" on the card.",
    ],
  },
  namecheap: {
    nameField: "Host",
    root: "@",
    steps: [
      "Open Namecheap, go to Domain List and click Manage next to your domain, then the Advanced DNS tab.",
      "Under Host Records, click Add New Record, or the pencil on the existing record of the same type and host.",
      "Type: TXT Record. Host: as shown on the card (Namecheap adds the domain itself). Value: paste it. TTL: Automatic.",
      "Click the green check mark to save, then press \"Check if it's live\" on the card after a few minutes.",
    ],
  },
  route53: {
    nameField: "Record name",
    root: "(leave empty)",
    steps: [
      "Open the AWS console, go to Route 53 → Hosted zones, and click your domain's zone.",
      "Click Create record, or select the existing record of the same name and type and click Edit record.",
      "Record name: as shown on the card (the zone name is added for you). Record type: TXT. Value: paste it inside double quotes, e.g. \"v=DMARC1; p=none\".",
      "Click Create records (or Save). Route 53 publishes within about a minute; then press \"Check if it's live\".",
    ],
  },
  google: {
    nameField: "Host name",
    root: "@",
    steps: [
      "If your domain was with Google Domains, open Squarespace → Domains, click the domain, then DNS → DNS Settings. (On Google Cloud DNS, open Cloud DNS and the zone instead.)",
      "Under Custom records, click Add record, or edit the existing record of the same type and host.",
      "Type: TXT. Host: as shown on the card. Data: paste the Value. TTL: default.",
      "Save, then press \"Check if it's live\" on the card after a few minutes.",
    ],
  },
};

export function guideFor(hostId: string | undefined): HostGuide {
  return (hostId && HOST_GUIDES[hostId]) || GENERIC;
}

/**
 * What to type in the host's name field: the record's host relative to the zone ("_dmarc", or the root
 * marker). "@" on a card means the scanned domain, which for mail.example.com is "mail", not the root.
 */
export function nameFieldValue(host: string, domain: string, zone: string, guide: HostGuide): string {
  const h = (host === "@" ? domain : host).replace(/\.$/, "").toLowerCase();
  const z = zone.toLowerCase();
  if (h === "@" || h === z) return guide.root;
  return h.endsWith(`.${z}`) ? h.slice(0, -(z.length + 1)) : h;
}
