/**
 * Top-level collections for QR codes. qr_codes can be read by its owner; the
 * others have no Firestore rules, so only the server (Admin SDK) reaches them.
 * Records with `expireAt` are deleted by the TTL policies in
 * firestore.indexes.json.
 */
export const QR_CODES = 'qr_codes';
/** qr_tracking/{trackingToken}: { ownerUid, ticketId, expireAt } for /track pages. */
export const QR_TRACKING = 'qr_tracking';
/** qr_dedupe/{key}: idempotency keys and recent-submission markers. */
export const QR_DEDUPE = 'qr_dedupe';
/** rate_limits/{key}: counters for public forms, keyed by hashed IP or token. */
export const RATE_LIMITS = 'rate_limits';
/**
 * qr_slots/{uid}:{propertyId}:{type}: which code is live for a property and
 * type, and how many codes it has been given today. Every change to a code runs
 * in a transaction on this document, so a property never has two live codes of
 * one type.
 */
export const QR_SLOTS = 'qr_slots';
