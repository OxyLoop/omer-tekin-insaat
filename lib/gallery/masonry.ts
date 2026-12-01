/**
 * Masonry yerleşimi — tamamen CSS Grid + sunucuda (build sırasında)
 * hesaplanan konumlarla. JavaScript ölçümüne gerek yoktur, bu yüzden:
 *  - statik HTML ilk yüklemede doğru düzende gelir (layout shift yok),
 *  - DOM sırası = panel sırası = klavye (Tab) sırası = lightbox sırası olur.
 *
 * Yöntem: Her sütun genişliği UNITS_PER_COLUMN birime bölünür. Bir fotoğrafın
 * yüksekliği "birim" cinsinden en-boy oranından hesaplanır (sütun genişliği
 * ekran boyutuna göre değişse de oran sabittir). Fotoğraflar sırayla en kısa
 * sütuna yerleştirilir. CSS tarafında satır yüksekliği container query
 * birimiyle (cqw) tam olarak bir birime eşitlenir (bkz. app/globals.css
 * ".masonry"). Bu iki sabit globals.css ile AYNI olmalıdır.
 */
export const UNITS_PER_COLUMN = 50;
export const GAP_UNITS = 3;

/** Aşırı panoramik/dikey görseller hafifçe kırpılır ki düzen bozulmasın. */
const MIN_RATIO = 0.4; // yükseklik / genişlik
const MAX_RATIO = 2.2;

export interface MasonryPlacement {
  /** 1 tabanlı sütun numarası. */
  column: number;
  /** 1 tabanlı başlangıç satırı. */
  row: number;
  /** Kaplanan satır (birim) sayısı. */
  span: number;
}

export function aspectRatio(width: number, height: number): number {
  if (!(width > 0) || !(height > 0)) return 1;
  return Math.min(MAX_RATIO, Math.max(MIN_RATIO, height / width));
}

export function spanFor(width: number, height: number): number {
  return Math.max(1, Math.round(UNITS_PER_COLUMN * aspectRatio(width, height)));
}

export function computeMasonry(
  items: ReadonlyArray<{ width: number; height: number }>,
  columns: number,
): { placements: MasonryPlacement[]; rows: number } {
  const count = Math.max(1, Math.floor(columns));
  const heights = new Array<number>(count).fill(0);
  const placements = items.map((item) => {
    let column = 0;
    for (let index = 1; index < count; index += 1) {
      if (heights[index] < heights[column]) column = index;
    }
    const span = spanFor(item.width, item.height);
    const row = heights[column] + 1;
    heights[column] += span + GAP_UNITS;
    return { column: column + 1, row, span };
  });
  return { placements, rows: Math.max(0, ...heights) };
}
