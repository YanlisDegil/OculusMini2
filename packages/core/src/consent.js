/**
 * @file Açık rıza kayıtları (Devre §105; OM-004).
 * Her izin: kimin için, hangi amaçla, hangi tarihte verildiğini taşır.
 * İzin iptali profilin silinmesini tetikler (uygulama katmanı bunu zorunludur).
 */

export class ConsentRegistry {
  constructor() {
    /** @type {Map<string, object>} personId -> kayıt */
    this.records = new Map();
  }

  grant({ personId, purpose, grantedBy = 'kullanıcı' }) {
    if (!personId?.trim()) throw new TypeError('personId gerekli');
    if (!purpose?.trim()) throw new TypeError('izin amacı (purpose) gerekli');
    const rec = {
      personId: personId.trim(),
      purpose: purpose.trim(),
      grantedBy,
      grantedAt: Date.now(),
      revokedAt: null,
    };
    this.records.set(rec.personId, rec);
    return { ...rec };
  }

  revoke(personId) {
    const rec = this.records.get(personId);
    if (!rec) return null;
    rec.revokedAt = Date.now();
    return { ...rec };
  }

  isGranted(personId) {
    const rec = this.records.get(personId);
    return Boolean(rec && rec.revokedAt === null);
  }

  get(personId) {
    const rec = this.records.get(personId);
    return rec ? { ...rec } : null;
  }

  list() {
    return [...this.records.values()].map((r) => ({ ...r }));
  }

  exportJSON() {
    return JSON.stringify({ schema: 1, consents: this.list() }, null, 2);
  }
}

/** Profil oluşturma öncesi izin şartı. */
export function assertConsent(registry, personId) {
  if (!registry.isGranted(personId)) {
    throw new Error(`consent_required: ${personId} için geçerli izin yok`);
  }
}
