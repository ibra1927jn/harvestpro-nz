import React, { useState } from 'react';
import { Virtuoso } from 'react-virtuoso';

interface VirtualListProps<T> {
    items: T[];
    estimateSize: number;
    renderItem: (item: T, index: number) => React.ReactNode;
    className?: string;
    overscan?: number;
    getKey?: (item: T, index: number) => string | number;
}

/**
 * Generic virtual scroll wrapper powered by react-virtuoso.
 *
 * Usage:
 * ```tsx
 * <VirtualList
 *   items={pickers}
 *   estimateSize={72}
 *   className="max-h-[500px]"
 *   renderItem={(picker) => <PickerCard picker={picker} />}
 * />
 * ```
 */
function VirtualList<T>({
    items,
    estimateSize,
    renderItem,
    className = '',
    overscan = 5,
    getKey,
}: VirtualListProps<T>) {
    // Virtuoso ocupa el 100 % de su caja: sin un alto suyo medía 0 y no pintaba ninguna fila.
    // Con `max-h-…` en className, el tope y su propio desplazamiento
    const [height, setHeight] = useState<number>();
    if (items.length === 0) return null;

    return (
        <Virtuoso
            className={className}
            style={{ height: height ?? items.length * estimateSize }}
            totalListHeightChanged={setHeight}
            data={items}
            overscan={overscan}
            defaultItemHeight={estimateSize}
            computeItemKey={getKey ? (index, item) => getKey(item, index) : undefined}
            itemContent={(index, item) => renderItem(item, index)}
        />
    );
}

export default VirtualList;
