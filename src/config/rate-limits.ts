export const RATE_RULES = {
  p2p_send: { limit: 10, windowSeconds: 60 },
  send_intent: { limit: 10, windowSeconds: 60 },
  p2p_send_ip: { limit: 30, windowSeconds: 60 },
  recipient_lookup: { limit: 30, windowSeconds: 60 },
  recipient_lookup_ip: { limit: 90, windowSeconds: 60 },
  contact_lookup: { limit: 10, windowSeconds: 60 },
  contact_lookup_ip: { limit: 30, windowSeconds: 60 },
  pin_verify: { limit: 10, windowSeconds: 60 },
  service_client: { limit: 600, windowSeconds: 60 },
  internal_admin: { limit: 120, windowSeconds: 60 },
  checkout_api: { limit: 300, windowSeconds: 60 },
  checkout_pay: { limit: 20, windowSeconds: 60 },
} as const;
