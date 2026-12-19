import {
  hexToHsl,
  BlossomColorPicker,
  lightnessToSliderValue,
  type BlossomColorPickerColor,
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
    layer: 'outer',
    lightness: l,
    originalSaturation: s,
    saturation: lightnessToSliderValue(l),
  };
};

/**
 * The picker rounds its colors through HSL, so its hex can differ slightly from the palette's.
 */
const getPetalColor = ({ colorIndex, hex }: BlossomColorPickerColor) => {
  return colorIndex === undefined
    ? hex.toLowerCase()
    : HABIT_PICKER_COLORS[colorIndex];
};

const HabitColorPicker = ({
  isDisabled,
  onChange,
  value,
}: HabitColorPickerProps) => {
  const [isOpen, setIsOpen] = React.useState(false);
  const [hoveredColor, setHoveredColor] = React.useState<string | null>(null);
  const pickerValue = React.useMemo(() => {
    return toPickerValue(value);
  }, [value]);

  const changeIsOpen = (nextIsOpen: boolean) => {
    setIsOpen(nextIsOpen);
    setHoveredColor(null);
  };

  return (
    <Popover isOpen={isOpen} onOpenChange={changeIsOpen}>
      <Button
        isIconOnly
        variant="ghost"
        isDisabled={isDisabled}
        aria-label="Habit color"
        className="border-border size-10 shrink-0 border p-1.5"
      >
        <span
          data-testid="habit-color-swatch"
          style={{ backgroundColor: (isOpen && hoveredColor) || value }}
          className="size-full rounded-xl transition-colors duration-200 ease-out motion-reduce:transition-none"
        />
      </Button>
      <Popover.Content
        offset={4}
        placement="bottom"
        className="overflow-visible bg-transparent p-0 shadow-none"
      >
        <Popover.Dialog
          aria-label="Pick a habit color"
          className="flex size-36 items-center justify-center p-0 [--bcp-surface:var(--overlay)]"
        >
          <BlossomColorPicker
            hoverPreview
            showCoreColor
            collapsible={false}
            value={pickerValue}
            showShadeSlider={false}
            adaptivePositioning={false}
            colors={[...HABIT_PICKER_COLORS]}
            onChangeComplete={() => {
              changeIsOpen(false);
            }}
            onChange={(color) => {
              onChange(getPetalColor(color));
            }}
            onHover={(color) => {
              setHoveredColor(color && getPetalColor(color));
            }}
          />
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
};

export default HabitColorPicker;
