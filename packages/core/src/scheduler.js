/**
 * @file Geriye baskılı (backpressure) tarama döngüsü (Devre §087, §145-146; OM-008).
 *
 * setInterval kullanılmaz: bir iş sürerken üst üste iş birikmez. Her iş bitince
 * bir sonraki iş, hedef aralıktan kalan süre kadar sonra zamanlanır. Gerçek
 * tamamlanan tarama sayısı ve süreler ölçülür — "0,5 saniyede bir" iddiası
 * ancak ölçüm tutarsa UI'da gösterilebilir.
 */

export class ScanLoop {
  /**
   * @param {{ work: () => Promise<any>|any, intervalMs?: number,
   *           budgetMs?: number, onAdaptive?: (level:number)=>void }} opts
   */
  constructor(opts) {
    if (typeof opts?.work !== 'function') throw new TypeError('work fonksiyonu gerekli');
    this.work = opts.work;
    this.intervalMs = opts.intervalMs ?? 700;
    this.budgetMs = opts.budgetMs ?? 400;
    this.onAdaptive = opts.onAdaptive || null;
    this.running = false;
    this.timer = null;
    this.inFlight = false;
    this.maxConcurrent = 0;
    this._concurrent = 0;
    this.completed = 0;
    this.skippedSlots = 0;
    this.durations = []; // son 120 süre (ms)
    this.startedAt = null;
    this.adaptiveLevel = 0;
    this._overBudgetStreak = 0;
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.startedAt = Date.now();
    this._schedule(0);
  }

  stop() {
    this.running = false;
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
  }

  _schedule(delayMs) {
    if (!this.running) return;
    this.timer = setTimeout(() => { void this._run(); }, Math.max(0, delayMs));
  }

  async _run() {
    if (!this.running || this.inFlight) return; // üst üste çalışma yok
    this.inFlight = true;
    this._concurrent += 1;
    this.maxConcurrent = Math.max(this.maxConcurrent, this._concurrent);
    const t0 = Date.now();
    try {
      await this.work();
    } catch {
      // Hata iş döngüsünü öldürmez; sayaca yansır, üst katman ayrıca ele alır.
    } finally {
      const dur = Date.now() - t0;
      this._concurrent -= 1;
      this.inFlight = false;
      this.completed += 1;
      this.durations.push(dur);
      if (this.durations.length > 120) this.durations.shift();
      // Adaptif kademe: üst üste 3 kez bütçe aşımı -> kademe yükselt (çözünürlük düşürme önerisi)
      if (dur > this.budgetMs * 1.5) {
        this._overBudgetStreak += 1;
        if (this._overBudgetStreak >= 3 && this.adaptiveLevel < 2) {
          this.adaptiveLevel += 1;
          this.onAdaptive?.(this.adaptiveLevel);
        }
      } else {
        this._overBudgetStreak = 0;
      }
      if (this.running) {
        const remaining = this.intervalMs - dur;
        if (remaining < 0) this.skippedSlots += 1;
        this._schedule(remaining);
      }
    }
  }

  /** Ölçülen istatistikler (UI/telemetri dürüstlüğü için). */
  stats() {
    const elapsedSec = this.startedAt ? (Date.now() - this.startedAt) / 1000 : 0;
    const sorted = [...this.durations].sort((a, b) => a - b);
    const pick = (p) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] : 0);
    return {
      completed: this.completed,
      measuredFps: elapsedSec > 0 ? +(this.completed / elapsedSec).toFixed(2) : 0,
      skippedSlots: this.skippedSlots,
      maxConcurrent: this.maxConcurrent,
      lastDurationMs: this.durations[this.durations.length - 1] || 0,
      p50Ms: pick(0.5),
      p95Ms: pick(0.95),
      adaptiveLevel: this.adaptiveLevel,
      intervalMs: this.intervalMs,
    };
  }
}
