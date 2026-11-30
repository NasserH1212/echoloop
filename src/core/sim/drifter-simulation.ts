import { ENTITY_CAPACITY } from '../ecs/entity-pool';
import { World } from '../ecs/world';
import { clamp, DIR_X, DIR_Y, dot, lengthSq } from '../math/vector';
import { createRng } from '../rng/sfc32';
import { SpatialHash } from '../spatial/spatial-hash';
import { ROUND_TICKS } from '../time';
import { ENTITY_KIND, EVENT, INPUT_BIT, NULL_ENTITY } from '../types';
import type {
  ActorSlot,
  EnemyKind,
  EventWriter,
  InputSource,
  Simulation,
  Tick,
  WaveConfig,
  WaveOutcome,
} from '../types';
import { ARENA_HEIGHT, ARENA_WIDTH } from './arena';
import { sweptCircleHits } from './collision';
import { facePlayer, movePattern } from './enemy-motion';

export interface EnemyTuning {
  readonly largestRadius: number;
  readonly shieldTurnBlend: number;
  readonly splitOffset: number;
  readonly splitChildRadius: number;
  readonly splitChildSpeed: number;
  readonly splitGraceTicks: number;
  readonly syncWindowTicks: number;
}

export interface DrifterTuning {
  readonly actorRadius: number;
  readonly movePerTick: number;
  readonly dashPerTick: number;
  readonly dashTicks: Tick;
  readonly cooldownTicks: Tick;
  readonly hitInvulnTicks: Tick;
  readonly pips: number;
  readonly enemies?: EnemyTuning;
}

const SLOTS = [0, 1, 2, 3, 4, 5] as const;
const ENEMY_ENTITY_KIND = {
  drifter: ENTITY_KIND.Drifter,
  shield: ENTITY_KIND.Shield,
  splitter: ENTITY_KIND.Splitter,
  sync: ENTITY_KIND.Sync,
} as const satisfies Record<EnemyKind, number>;
const SPLIT_FIELDS = 4;

export const SIM_SYSTEM_ORDER = [
  'copyTransforms',
  'readInputs',
  'detectRisingEdges',
  'updateTimers',
  'moveActors',
  'moveEnemies',
  'rebuildSpatialHash',
  'resolveSlices',
  'resolveContact',
  'applyDestructionAndSpawns',
  'evaluateWave',
  'advanceTick',
  'evaluateRound',
] as const;
Object.freeze(SIM_SYSTEM_ORDER);

function reflectAxis(
  positions: Float64Array,
  velocities: Float64Array,
  index: number,
  radius: number,
  size: number,
): void {
  const speed = velocities[index]!;
  const next = positions[index]! + speed;
  const span = size - 2 * radius;
  if (next > radius && next < size - radius) {
    positions[index] = next;
    return;
  }
  const period = 2 * span;
  const remainder = (next - radius) % period;
  const phase = remainder < 0 ? remainder + period : remainder;
  positions[index] = radius + (phase <= span ? phase : period - phase);
  if (phase === 0) velocities[index] = Math.abs(speed);
  else if (phase === span) velocities[index] = -Math.abs(speed);
  else if (phase > span) velocities[index] = -speed;
}

export class DrifterSimulation implements Simulation {
  private readonly world = new World();
  readonly view = this.world.view;
  private readonly tuning: DrifterTuning;
  private rng = createRng(0);
  private readonly inputs = new Uint8Array(6);
  private readonly risingDash = new Uint8Array(6);
  private readonly hits = new Uint8Array(ENTITY_CAPACITY);
  private readonly sliced = new Uint8Array(ENTITY_CAPACITY);
  private readonly killedBy = new Uint8Array(ENTITY_CAPACITY);
  private readonly splits = new Float64Array(ENTITY_CAPACITY * SPLIT_FIELDS);
  private spatialHash: SpatialHash | undefined;
  private currentTick = 0;
  private currentOutcome: WaveOutcome = 'running';
  private wave: WaveConfig | undefined;
  private actorCount = 0;
  private enemiesRemaining = 0;

  constructor(tuning: DrifterTuning) {
    this.tuning = { ...tuning };
  }

  get tick(): Tick {
    return this.currentTick;
  }

  get outcome(): WaveOutcome {
    return this.currentOutcome;
  }

  get pips(): number {
    return this.world.stores.pips[0]!;
  }

  get dashReadyIn(): number {
    const { dashTicks, dashCooldownTicks } = this.world.stores;
    return (
      dashTicks[0]! +
      (dashTicks[0] ? this.tuning.cooldownTicks : dashCooldownTicks[0]!)
    );
  }

  get remainingEnemies(): number {
    return this.enemiesRemaining;
  }

  get skippedSpawns(): number {
    return this.world.skippedSpawns;
  }

  get spatialGrid() {
    return this.spatialHash?.view;
  }

  reset(wave: WaveConfig, actorCount: number): void {
    if (
      !Number.isInteger(actorCount) ||
      actorCount < 1 ||
      actorCount > SLOTS.length
    )
      throw new RangeError('Expected one to six actor slots.');
    let largestRadius = 0;
    for (const enemy of wave.enemies) {
      if (enemy.kind !== 'drifter' && !this.tuning.enemies)
        throw new RangeError('Special enemies require campaign enemy tuning.');
      if (!(enemy.radius >= 1 && enemy.radius < ARENA_HEIGHT / 2))
        throw new RangeError('Invalid enemy radius.');
      largestRadius = Math.max(largestRadius, enemy.radius);
    }
    largestRadius = Math.max(
      largestRadius,
      this.tuning.enemies?.largestRadius ?? 0,
    );
    const rng = createRng(wave.seed);
    if (largestRadius === 0) this.spatialHash = undefined;
    else if (this.spatialHash?.largestEnemyRadius !== largestRadius)
      this.spatialHash = new SpatialHash(
        ARENA_WIDTH,
        ARENA_HEIGHT,
        largestRadius,
        ENTITY_CAPACITY,
      );
    this.rng = rng;
    this.world.reset();
    this.inputs.fill(0);
    this.risingDash.fill(0);
    this.currentTick = 0;
    this.currentOutcome = 'running';
    this.wave = wave;
    this.actorCount = actorCount;
    this.enemiesRemaining = 0;

    const stores = this.world.stores;
    for (let slot = 0; slot < actorCount; slot++) {
      const index = this.world.indexOf(this.world.create());
      const r = this.tuning.actorRadius;
      stores.kind[index] = ENTITY_KIND.Actor;
      stores.actorSlot[index] = slot;
      stores.radius[index] = r;
      stores.x[index] = stores.previousX[index] = clamp(
        wave.actorSpawn.x,
        r,
        ARENA_WIDTH - r,
      );
      stores.y[index] = stores.previousY[index] = clamp(
        wave.actorSpawn.y,
        r,
        ARENA_HEIGHT - r,
      );
      stores.facingX[index] = 1;
      if (slot === 0) stores.pips[index] = this.tuning.pips;
    }
    for (let spawnIndex = 0; spawnIndex < wave.enemies.length; spawnIndex++) {
      const enemy = wave.enemies[spawnIndex]!;
      const index = this.world.indexOf(this.world.create());
      if (index < 0) continue;
      stores.kind[index] = ENEMY_ENTITY_KIND[enemy.kind];
      stores.radius[index] = enemy.radius;
      stores.x[index] = stores.previousX[index] = enemy.position.x;
      stores.y[index] = stores.previousY[index] = enemy.position.y;
      if (enemy.pattern.kind === 'drift') {
        stores.velocityX[index] = enemy.pattern.velocity.x;
        stores.velocityY[index] = enemy.pattern.velocity.y;
      }
      stores.spawnIndex[index] = spawnIndex;
      if (enemy.kind === 'shield') {
        stores.facingX[index] = 1;
        facePlayer(stores, index, 1);
      }
      this.enemiesRemaining++;
    }
    this.rebuildSpatialHash();
  }

  step(sources: readonly InputSource[], events: EventWriter): void {
    if (this.currentOutcome !== 'running') return;
    if (this.actorCount === 0 || sources.length !== this.actorCount)
      throw new RangeError('Supply one input source per active actor slot.');
    for (let i = 0; i < SIM_SYSTEM_ORDER.length; i++)
      this[SIM_SYSTEM_ORDER[i]!](events, sources);
  }

  hash(): string {
    return this.hashRound(1, this.outcome);
  }

  hashRound(round: number, outcome: WaveOutcome): string {
    return this.world.hash(
      {
        tick: this.tick,
        round,
        waveId: this.wave?.id ?? 0,
        actorCount: this.actorCount,
        enemiesRemaining: this.enemiesRemaining,
        outcome,
      },
      this.rng,
    );
  }

  private copyTransforms(): void {
    const { x, y, previousX, previousY } = this.world.stores;
    for (let index = 0; index < this.view.highWater; index++) {
      previousX[index] = x[index]!;
      previousY[index] = y[index]!;
    }
  }

  private readInputs(_: EventWriter, sources: readonly InputSource[]): void {
    for (let slot = 0; slot < this.actorCount; slot++)
      this.inputs[slot] = sources[slot]!.frameAt(this.tick);
  }

  private detectRisingEdges(): void {
    const { previousInput } = this.world.stores;
    for (let slot = 0; slot < this.actorCount; slot++) {
      const frame = this.inputs[slot]!;
      this.risingDash[slot] = frame & ~previousInput[slot]! & INPUT_BIT.Dash;
      previousInput[slot] = frame;
    }
  }

  private updateTimers(): void {
    const stores = this.world.stores;
    const { dashTicks, dashCooldownTicks, invulnerableTicks } = stores;
    for (let slot = 0; slot < this.actorCount; slot++) {
      const active = dashTicks[slot]!;
      if (active > 0) {
        dashTicks[slot] = active - 1;
        if (active === 1) dashCooldownTicks[slot] = this.tuning.cooldownTicks;
      } else if (dashCooldownTicks[slot]! > 0) {
        dashCooldownTicks[slot] = dashCooldownTicks[slot]! - 1;
      }
      if (invulnerableTicks[slot]! > 0)
        invulnerableTicks[slot] = invulnerableTicks[slot]! - 1;
    }
    const enemyTuning = this.tuning.enemies;
    if (!enemyTuning) return;
    const { splitGraceTicks, primedSlotPlusOne, primedTick } = stores;
    for (let index = this.actorCount; index < this.view.highWater; index++) {
      if (splitGraceTicks[index]! > 0)
        splitGraceTicks[index] = splitGraceTicks[index]! - 1;
      if (
        primedSlotPlusOne[index] !== 0 &&
        this.tick - primedTick[index]! > enemyTuning.syncWindowTicks
      ) {
        primedSlotPlusOne[index] = 0;
        primedTick[index] = 0;
      }
    }
  }

  private moveActors(events: EventWriter): void {
    const stores = this.world.stores;
    for (let i = 0; i < this.actorCount; i++) {
      const slot = SLOTS[i]!;
      const direction = this.inputs[slot]! & 15;
      const dx = DIR_X[direction]!;
      const dy = DIR_Y[direction]!;
      if (stores.dashTicks[slot] === 0 && (dx !== 0 || dy !== 0)) {
        stores.facingX[slot] = dx;
        stores.facingY[slot] = dy;
      }
      if (
        this.risingDash[slot] &&
        stores.dashTicks[slot] === 0 &&
        stores.dashCooldownTicks[slot] === 0
      )
        this.startDash(slot, events);
      const dashing = stores.dashTicks[slot]! > 0;
      const speed = dashing ? this.tuning.dashPerTick : this.tuning.movePerTick;
      const vx = (dashing ? stores.dashX[slot]! : dx) * speed;
      const vy = (dashing ? stores.dashY[slot]! : dy) * speed;
      const radius = stores.radius[slot]!;
      stores.x[slot] = clamp(
        stores.x[slot]! + vx,
        radius,
        ARENA_WIDTH - radius,
      );
      stores.y[slot] = clamp(
        stores.y[slot]! + vy,
        radius,
        ARENA_HEIGHT - radius,
      );
    }
  }

  private startDash(slot: ActorSlot, events: EventWriter): void {
    const stores = this.world.stores;
    this.world.clearDashHits(slot);
    stores.dashTicks[slot] = this.tuning.dashTicks;
    stores.dashX[slot] = stores.facingX[slot]!;
    stores.dashY[slot] = stores.facingY[slot]!;
    events.emit(
      EVENT.DashStarted,
      slot,
      this.view.entityAt(slot),
      ENTITY_KIND.Actor,
      stores.x[slot]!,
      stores.y[slot]!,
      this.tuning.dashTicks,
    );
  }

  private moveEnemies(): void {
    const stores = this.world.stores;
    const { kind, x, y, radius, velocityX, velocityY, spawnIndex } = stores;
    const enemies = this.wave!.enemies;
    for (let index = this.actorCount; index < this.view.highWater; index++) {
      if (kind[index] === 0) continue;
      const spawn = enemies[spawnIndex[index]!];
      if (spawn && spawn.pattern.kind !== 'drift') {
        movePattern(stores, index, spawn, this.tick);
      } else {
        const r = radius[index]!;
        reflectAxis(x, velocityX, index, r, ARENA_WIDTH);
        reflectAxis(y, velocityY, index, r, ARENA_HEIGHT);
      }
      if (kind[index] === ENTITY_KIND.Shield)
        facePlayer(stores, index, this.tuning.enemies!.shieldTurnBlend);
    }
  }

  private rebuildSpatialHash(): void {
    const grid = this.spatialHash;
    if (!grid) return;
    grid.clear();
    const { kind, x, y, radius } = this.world.stores;
    for (let index = this.actorCount; index < this.view.highWater; index++) {
      if (kind[index] !== 0)
        grid.insert(index, x[index]!, y[index]!, radius[index]!);
    }
  }

  private resolveSlices(events: EventWriter): void {
    const grid = this.spatialHash;
    if (!grid) return;
    const stores = this.world.stores;
    this.hits.fill(0, this.actorCount, this.view.highWater);
    this.sliced.fill(0, this.actorCount, this.view.highWater);
    this.killedBy.fill(0, this.actorCount, this.view.highWater);
    for (let i = 0; i < this.actorCount; i++) {
      const slot = SLOTS[i]!;
      if (stores.dashTicks[slot] === 0) continue;
      const startX = stores.previousX[slot]!;
      const startY = stores.previousY[slot]!;
      const endX = stores.x[slot]!;
      const endY = stores.y[slot]!;
      const radius = stores.radius[slot]!;
      const count = grid.querySweep(startX, startY, endX, endY, radius);
      for (let candidate = 0; candidate < count; candidate++) {
        const index = grid.candidateAt(candidate);
        const entity = this.view.entityAt(index);
        if (
          this.world.hasDashHit(slot, entity) ||
          !sweptCircleHits(
            startX,
            startY,
            endX,
            endY,
            radius,
            stores.x[index]!,
            stores.y[index]!,
            stores.radius[index]!,
          )
        )
          continue;
        this.hits[index] = this.hits[index]! | (1 << slot);
      }
    }
    for (let index = this.actorCount; index < this.view.highWater; index++) {
      const hits = this.hits[index]!;
      if (hits === 0 || stores.splitGraceTicks[index]! > 0) continue;
      const entity = this.view.entityAt(index);
      const kind = stores.kind[index]!;
      for (let i = 0; i < this.actorCount; i++) {
        const slot = SLOTS[i]!;
        if ((hits & (1 << slot)) === 0) continue;
        if (
          kind === ENTITY_KIND.Shield &&
          dot(
            stores.previousX[slot]! - stores.x[index]!,
            stores.previousY[slot]! - stores.y[index]!,
            stores.facingX[index]!,
            stores.facingY[index]!,
          ) >= 0
        )
          continue;
        const primedBy = stores.primedSlotPlusOne[index]!;
        if (kind === ENTITY_KIND.Sync && primedBy === slot + 1) continue;
        this.world.markDashHit(slot, entity);
        this.sliced[index] = 1;
        if (kind === ENTITY_KIND.Sync && primedBy === 0) {
          stores.primedSlotPlusOne[index] = slot + 1;
          stores.primedTick[index] = this.tick;
          events.emit(
            EVENT.SyncPrimed,
            slot,
            entity,
            kind,
            stores.x[index]!,
            stores.y[index]!,
            this.tuning.enemies!.syncWindowTicks,
          );
          continue;
        }
        this.killedBy[index] = slot + 1;
        events.emit(
          EVENT.EnemySliced,
          slot,
          entity,
          kind,
          stores.x[index]!,
          stores.y[index]!,
          0,
        );
        break;
      }
    }
  }

  private resolveContact(events: EventWriter): void {
    const stores = this.world.stores;
    if (stores.dashTicks[0]! > 0 || stores.invulnerableTicks[0]! > 0) return;
    for (let index = this.actorCount; index < this.view.highWater; index++) {
      if (stores.kind[index] === 0 || this.sliced[index]) continue;
      const reach = stores.radius[0]! + stores.radius[index]!;
      if (
        lengthSq(
          stores.x[0]! - stores.x[index]!,
          stores.y[0]! - stores.y[index]!,
        ) >
        reach * reach
      )
        continue;
      stores.pips[0] = stores.pips[0]! - 1;
      stores.invulnerableTicks[0] = this.tuning.hitInvulnTicks;
      events.emit(
        EVENT.PlayerHit,
        0,
        this.view.entityAt(0),
        ENTITY_KIND.Actor,
        stores.x[0]!,
        stores.y[0]!,
        this.pips,
      );
      return;
    }
  }

  private applyDestructionAndSpawns(): void {
    const stores = this.world.stores;
    let count = 0;
    for (let index = this.actorCount; index < this.view.highWater; index++) {
      const winner = this.killedBy[index]!;
      if (winner === 0) continue;
      if (stores.kind[index] === ENTITY_KIND.Splitter) {
        this.splits[count++] = stores.x[index]!;
        this.splits[count++] = stores.y[index]!;
        this.splits[count++] = -stores.dashY[winner - 1]!;
        this.splits[count++] = stores.dashX[winner - 1]!;
      }
      this.world.destroy(this.view.entityAt(index));
      this.enemiesRemaining--;
    }
    for (let offset = 0; offset < count; offset += SPLIT_FIELDS) {
      const x = this.splits[offset]!;
      const y = this.splits[offset + 1]!;
      const px = this.splits[offset + 2]!;
      const py = this.splits[offset + 3]!;
      this.spawnChild(x, y, px, py);
      this.spawnChild(x, y, -px, -py);
    }
  }

  private spawnChild(x: number, y: number, dx: number, dy: number): void {
    const index = this.world.indexOf(this.world.create());
    if (index < 0) return;
    const tuning = this.tuning.enemies!;
    const radius = tuning.splitChildRadius;
    const stores = this.world.stores;
    stores.kind[index] = ENTITY_KIND.Drifter;
    stores.radius[index] = radius;
    stores.x[index] = stores.previousX[index] = x + dx * tuning.splitOffset;
    stores.y[index] = stores.previousY[index] = y + dy * tuning.splitOffset;
    stores.velocityX[index] = dx * tuning.splitChildSpeed;
    stores.velocityY[index] = dy * tuning.splitChildSpeed;
    stores.spawnIndex[index] = this.wave!.enemies.length;
    // Spawns occur after slicing. Count the next N ticks after the spawn.
    stores.splitGraceTicks[index] = tuning.splitGraceTicks + 1;
    this.enemiesRemaining++;
  }

  private evaluateWave(events: EventWriter): void {
    if (this.enemiesRemaining === 0) {
      this.currentOutcome = 'cleared';
      events.emit(EVENT.WaveCleared, 0, NULL_ENTITY, 0, 0, 0, this.pips);
    } else if (this.pips === 0) {
      this.currentOutcome = 'failed';
      events.emit(
        EVENT.WaveFailed,
        0,
        NULL_ENTITY,
        0,
        0,
        0,
        this.enemiesRemaining,
      );
    }
  }

  private advanceTick(): void {
    this.currentTick++;
  }

  private evaluateRound(): void {
    if (this.outcome === 'running' && this.tick === ROUND_TICKS)
      this.currentOutcome = 'round-ended';
  }
}
