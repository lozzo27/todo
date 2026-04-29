import { useRef, useState, type KeyboardEvent } from 'react';
import type { FilterValue } from '@todo/shared';

const OPTIONS: ReadonlyArray<{ value: FilterValue; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'completed', label: 'Completed' },
];

export interface FilterBarProps {
  selected: FilterValue;
  onChange: (value: FilterValue) => void;
}

export function FilterBar({ selected, onChange }: FilterBarProps) {
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const selectedIndex = OPTIONS.findIndex((o) => o.value === selected);
  const [focusedIndex, setFocusedIndex] = useState<number>(
    selectedIndex >= 0 ? selectedIndex : 0,
  );

  const moveFocus = (next: number) => {
    setFocusedIndex(next);
    buttonRefs.current[next]?.focus();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = OPTIONS.length - 1;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      moveFocus(index === last ? 0 : index + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      moveFocus(index === 0 ? last : index - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      moveFocus(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      moveFocus(last);
    }
  };

  return (
    <div
      role="toolbar"
      aria-label="Filter todos"
      className="mt-4 flex gap-2"
    >
      {OPTIONS.map(({ value, label }, index) => {
        const isSelected = selected === value;
        const isFocusable = focusedIndex === index;
        return (
          <button
            key={value}
            ref={(el) => {
              buttonRefs.current[index] = el;
            }}
            type="button"
            aria-pressed={isSelected}
            tabIndex={isFocusable ? 0 : -1}
            onClick={() => {
              setFocusedIndex(index);
              onChange(value);
            }}
            onFocus={() => setFocusedIndex(index)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={`flex-1 rounded px-3 py-1.5 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-700 ${
              isSelected
                ? 'bg-neutral-700 text-white'
                : 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200'
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}
