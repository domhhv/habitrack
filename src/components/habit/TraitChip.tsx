import type { ChipVariants } from '@heroui/react';
import { cn, Chip } from '@heroui/react';
import React from 'react';

type TraitChipProps = {
  className?: string;
  color?: string;
  size?: ChipVariants['size'];
  trait: string | null;
  variant?: ChipVariants['variant'];
};

const TraitChip = ({
  className,
  color,
  size = 'sm',
  trait,
  variant = 'secondary',
}: TraitChipProps) => {
  return (
    <Chip
      size={size}
      color="default"
      variant={variant}
      className={cn('h-5 border', className)}
    >
      <div className="flex items-center gap-1 font-semibold">
        {color && (
          <span
            style={{ backgroundColor: color }}
            role="habit-trait-chip-color-indicator"
            className="mr-0.5 inline-block h-1 w-1 rounded-full"
          />
        )}
        <p role="habit-trait-chip-name">{trait || 'No trait'}</p>
      </div>
    </Chip>
  );
};

export default TraitChip;
