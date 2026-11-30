export interface SpatialGridView {
  readonly cellSize: number;
  readonly columns: number;
  readonly rows: number;
  readonly revision: number;
  readonly occupiedCount: number;
  occupiedCellAt(index: number): number;
}

export class SpatialHash {
  readonly largestEnemyRadius: number;
  readonly view: SpatialGridView;
  private readonly width: number;
  private readonly height: number;
  private readonly heads: Uint32Array;
  private readonly occupied: Uint32Array;
  private readonly entities: Uint16Array;
  private readonly next: Uint32Array;
  private readonly seen: Uint8Array;
  private readonly words: Uint32Array;
  private readonly candidates: Uint16Array;
  private readonly debug = { revision: 0, occupiedCount: 0 };
  private links = 0;
  private stamp = 0;
  private readonly padding: number;

  constructor(
    width: number,
    height: number,
    largestEnemyRadius: number,
    capacity: number,
  ) {
    if (
      !Number.isFinite(width) ||
      width <= 0 ||
      !Number.isFinite(height) ||
      height <= 0 ||
      !Number.isFinite(2 * largestEnemyRadius) ||
      largestEnemyRadius <= 0 ||
      !Number.isInteger(capacity) ||
      capacity < 1 ||
      capacity > 65536
    )
      throw new RangeError(
        'Invalid spatial grid dimensions, radius or capacity.',
      );
    this.width = width;
    this.height = height;
    this.largestEnemyRadius = largestEnemyRadius;
    // Conservatively cover bounds that round to opposite sides of a cell line.
    this.padding =
      4 * Number.EPSILON * (Math.max(width, height) + largestEnemyRadius);
    const cellSize = 2 * largestEnemyRadius;
    const columns = Math.ceil(width / cellSize);
    const rows = Math.ceil(height / cellSize);
    this.heads = new Uint32Array(columns * rows);
    // A diameter spans one cell width. Allow a third cell per axis when
    // rounding places the two endpoints on different sides of a cell line.
    this.occupied = new Uint32Array(capacity * 9);
    this.entities = new Uint16Array(this.occupied.length);
    this.next = new Uint32Array(this.occupied.length);
    this.seen = new Uint8Array(capacity);
    this.words = new Uint32Array(Math.ceil(capacity / 32));
    this.candidates = new Uint16Array(capacity);
    const debug = this.debug;
    this.view = Object.freeze({
      cellSize,
      columns,
      rows,
      get revision() {
        return debug.revision;
      },
      get occupiedCount() {
        return debug.occupiedCount;
      },
      occupiedCellAt: (index: number) => this.occupied[index]!,
    });
  }

  clear(): void {
    for (let i = 0; i < this.debug.occupiedCount; i++)
      this.heads[this.occupied[i]!] = 0;
    this.debug.occupiedCount = 0;
    this.links = 0;
    this.debug.revision = (this.debug.revision + 1) >>> 0;
  }

  insert(index: number, x: number, y: number, radius: number): void {
    if (
      !Number.isInteger(index) ||
      index < 0 ||
      index >= this.seen.length ||
      !(x >= 0 && x <= this.width && y >= 0 && y <= this.height) ||
      !(radius > 0 && radius <= this.largestEnemyRadius)
    )
      throw new RangeError('Invalid enemy bounds or index.');

    const x0 = this.column(x - radius);
    const y0 = this.row(y - radius);
    const x1 = this.column(x + radius);
    const y1 = this.row(y + radius);
    if (this.links + (x1 - x0 + 1) * (y1 - y0 + 1) > this.entities.length)
      throw new RangeError('Spatial grid link capacity exceeded.');
    const stride = this.view.columns;
    for (let row = y0; row <= y1; row++) {
      for (let col = x0; col <= x1; col++) {
        const cell = row * stride + col;
        const head = this.heads[cell]!;
        if (head === 0) this.occupied[this.debug.occupiedCount++] = cell;
        this.entities[this.links] = index;
        this.next[this.links] = head;
        this.heads[cell] = ++this.links;
      }
    }
  }

  querySweep(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
  ): number {
    const margin = radius + this.padding;
    const minX = Math.min(x0, x1) - margin;
    const minY = Math.min(y0, y1) - margin;
    const maxX = Math.max(x0, x1) + margin;
    const maxY = Math.max(y0, y1) + margin;
    if (maxX < 0 || maxY < 0 || minX > this.width || minY > this.height)
      return 0;
    const firstCol = this.column(minX);
    const lastCol = this.column(maxX);
    const firstRow = this.row(minY);
    const lastRow = this.row(maxY);

    this.stamp = (this.stamp + 1) & 0xff;
    if (this.stamp === 0) {
      this.seen.fill(0);
      this.stamp = 1;
    }

    let firstWord = this.words.length;
    let lastWord = -1;
    const stride = this.view.columns;
    for (let row = firstRow; row <= lastRow; row++) {
      for (let col = firstCol; col <= lastCol; col++) {
        let link = this.heads[row * stride + col]!;
        while (link !== 0) {
          const index = this.entities[link - 1]!;
          link = this.next[link - 1]!;
          if (this.seen[index] === this.stamp) continue;
          this.seen[index] = this.stamp;
          const word = index >>> 5;
          this.words[word] = this.words[word]! | (1 << (index & 31));
          firstWord = Math.min(firstWord, word);
          lastWord = Math.max(lastWord, word);
        }
      }
    }

    // Visit set bits in entity-index order regardless of cell or link order.
    let count = 0;
    for (let word = firstWord; word <= lastWord; word++) {
      let bits = this.words[word]!;
      this.words[word] = 0;
      for (let index = word * 32; bits !== 0; index++, bits >>>= 1) {
        if (bits & 1) this.candidates[count++] = index;
      }
    }
    return count;
  }

  /** Read the returned prefix before issuing another query. */
  candidateAt(index: number): number {
    return this.candidates[index]!;
  }

  private column(x: number): number {
    return Math.max(
      0,
      Math.min(this.view.columns - 1, Math.floor(x / this.view.cellSize)),
    );
  }

  private row(y: number): number {
    return Math.max(
      0,
      Math.min(this.view.rows - 1, Math.floor(y / this.view.cellSize)),
    );
  }
}
