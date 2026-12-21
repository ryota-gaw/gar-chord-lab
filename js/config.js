// GAR CHORD LAB runtime config.
// Fill in the two launch values below. Empty values keep the feature off.

// Cloudflare Web Analytics site token (from the beacon snippet in the
// Cloudflare dashboard: Analytics & Logs > Web Analytics > Manage site).
// Empty = no analytics script is loaded, nothing is tracked.
// If automatic setup (edge injection) is enabled for the proxied domain,
// leave this empty so page views are not counted twice.
window.GAR_CF_BEACON_TOKEN = "";

// Web3Forms access key (issued by email at web3forms.com, no account).
// It is public by design: it only routes submissions to the owner's inbox.
// Empty = feedback is stored in the visitor's browser only; nothing is sent.
window.GAR_WEB3FORMS_ACCESS_KEY = "43b4838c-224a-4129-a1bb-0a684e239790";
window.GAR_FEEDBACK_ENDPOINT = "https://api.web3forms.com/submit";

// GAR STUDIO homepage URL. Until the homepage exists, this points to
// the lit.link profile. Empty = placeholder link.
window.GAR_STUDIO_HP_URL = "https://lit.link/nakano_ryota_";

// Anonymous analytics endpoint (Cloudflare Worker + D1, see
// analytics/README.md). Empty = nothing is sent and no visitor ID is
// created. When set, allowlisted events only are counted; chord names,
// progressions and feedback text are dropped before sending. Visitors
// can opt out in the footer. If this is set, leave GAR_CF_BEACON_TOKEN
// empty so page views are not counted in two systems.
window.GAR_ANALYTICS_ENDPOINT = "https://analytics.garchordlab.com/events";
