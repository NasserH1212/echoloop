import { Graphics } from 'pixi.js';
import type { Container } from 'pixi.js';
import { ARENA_HEIGHT, ARENA_WIDTH } from '../app/greybox-session';
import type { SpatialGridView } from '../app/greybox-session';

export class SpatialGridOverlay {
  private readonly occupied = new Graphics();
  private readonly lines = new Graphics();
  private grid: SpatialGridView | undefined;
  private revision = -1;

  constructor(stage: Container) {
    stage.addChild(this.occupied, this.lines);
  }

  draw(grid: SpatialGridView | undefined): void {
    this.lines.visible = this.occupied.visible = grid !== undefined;
    if (!grid) return;
    const { cellSize, columns, rows } = grid;
    if (grid !== this.grid) {
      this.grid = grid;
      this.revision = -1;
      this.lines.clear();
      for (let col = 1; col < columns; col++) {
        const x = col * cellSize;
        this.lines.moveTo(x, 0).lineTo(x, ARENA_HEIGHT);
      }
      for (let row = 1; row < rows; row++) {
        const y = row * cellSize;
        this.lines.moveTo(0, y).lineTo(ARENA_WIDTH, y);
      }
      this.lines.stroke({ color: 0x3fe0ff, width: 1, alpha: 0.3 });
    }

    if (grid.revision === this.revision) return;
    this.revision = grid.revision;
    this.occupied.clear();
    for (let index = 0; index < grid.occupiedCount; index++) {
      const cell = grid.occupiedCellAt(index);
      const x = (cell % columns) * cellSize;
      const y = Math.floor(cell / columns) * cellSize;
      this.occupied.rect(
        x,
        y,
        Math.min(cellSize, ARENA_WIDTH - x),
        Math.min(cellSize, ARENA_HEIGHT - y),
      );
    }
    if (grid.occupiedCount > 0)
      this.occupied.fill({ color: 0x3fe0ff, alpha: 0.16 });
  }
}
