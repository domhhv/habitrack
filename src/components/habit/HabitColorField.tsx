import {
  Input,
  Label,
  TextField,
  FieldError,
  ColorSwatchPicker,
} from '@heroui/react';
import React from 'react';

import { HABIT_COLORS } from '@const';
import { isHabitColor, normalizeHabitColor } from '@utils';

type HabitColorFieldProps = {
  isDisabled?: boolean;
  value: string;
  onChange: (value: string) => void;
};

const HabitColorField = ({
  isDisabled,
  onChange,
  value,
}: HabitColorFieldProps) => {
  const isPaletteColor = (HABIT_COLORS as readonly string[]).includes(value);

  return (
    <div className="flex flex-col gap-2">
      <Label>Color</Label>
      <ColorSwatchPicker
        size="sm"
        aria-label="Color"
        value={isPaletteColor ? value : undefined}
        onChange={(color) => {
          onChange(color.toString('hex').toLowerCase());
        }}
      >
        {HABIT_COLORS.map((color) => {
          return (
            <ColorSwatchPicker.Item
              key={color}
              color={color}
              isDisabled={isDisabled}
            >
              <ColorSwatchPicker.Swatch />
              <ColorSwatchPicker.Indicator />
            </ColorSwatchPicker.Item>
          );
        })}
      </ColorSwatchPicker>
      <TextField
        name="color"
        variant="secondary"
        isDisabled={isDisabled}
        aria-label="Custom color"
        value={value.replace(/^#/, '')}
        onChange={(hex) => {
          onChange(normalizeHabitColor(hex));
        }}
      >
        <div className="relative flex w-32 items-center">
          <span
            style={{ backgroundColor: isHabitColor(value) ? value : undefined }}
            className="pointer-events-none absolute left-2 size-3 rounded-full border"
          />
          <span className="pointer-events-none absolute left-6 text-sm">#</span>
          <Input
            maxLength={7}
            className="pl-9"
            variant="secondary"
            aria-label="Custom color"
          />
        </div>
        <FieldError />
      </TextField>
    </div>
  );
};

export default HabitColorField;
