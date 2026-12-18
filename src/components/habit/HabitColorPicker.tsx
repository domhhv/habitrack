import {
  hexToHsl,
  BlossomColorPicker,
  lightnessToSliderValue,
  type BlossomColorPickerValue,
} from '@dayflow/blossom-color-picker-react';
import { Button, Popover } from '@heroui/react';
import React from 'react';

import { HABIT_PICKER_COLORS } from '@const';

type HabitColorPickerProps = {
  isDisabled?: boolean;
  value: string;
  onChange: (value: string) => void;
};

/**
 * Ten colors fit in the picker's single inner ring, so a hex maps to its petal by index.
 */
const toPickerValue = (color: string): BlossomColorPickerValue => {
  const { h, l, s } = hexToHsl(color);
  const colorIndex = (HABIT_PICKER_COLORS as readonly string[]).indexOf(color);

  return {
    alpha: 100,
    colorIndex: colorIndex === -1 ? undefined : colorIndex,
    hue: h,
    layer: 'inner',
    lightness: l,
    originalSaturation: s,
    saturation: lightnessToSliderValue(l),
  };
};

const HabitColorPicker = ({
  isDisabled,
  onChange,
  value,
}: HabitColorPickerProps) => {
  const [isOpen, setIsOpen] = React.useState(false);
  const pickerValue = React.useMemo(() => {
    return toPickerValue(value);
  }, [value]);

  return (
    <Popover isOpen={isOpen} onOpenChange={setIsOpen}>
      <Button
        isIconOnly
        variant="ghost"
        isDisabled={isDisabled}
        aria-label="Habit color"
        className="border-border size-10 shrink-0 rounded-lg border p-1.5"
      >
        <span
          data-testid="habit-color-swatch"
          className="size-full rounded-md"
          style={{ backgroundColor: value }}
        />
      </Button>
      <Popover.Content
        offset={4}
        placement="bottom"
        className="overflow-visible bg-transparent p-0 shadow-none"
      >
        <Popover.Dialog
          aria-label="Pick a habit color"
          className="flex size-36 items-center justify-center p-0"
        >
          <BlossomColorPicker
            collapsible={false}
            value={pickerValue}
            showShadeSlider={false}
            adaptivePositioning={false}
            colors={[...HABIT_PICKER_COLORS]}
            onChangeComplete={() => {
              setIsOpen(false);
            }}
            onChange={(color) => {
              onChange(color.hex.toLowerCase());
            }}
          />
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
};

export default HabitColorPicker;
