import { Input, Label, ListBox, ComboBox, FieldError } from '@heroui/react';
import React from 'react';

import { HABIT_FIELD_LIMITS } from '@const';
import { useTraits } from '@hooks';
import { resolveTrait } from '@utils';

type TraitFieldProps = {
  isDisabled?: boolean;
  value: string;
  onChange: (value: string) => void;
};

const TraitField = ({ isDisabled, onChange, value }: TraitFieldProps) => {
  const traits = useTraits();

  return (
    <ComboBox
      fullWidth
      name="trait"
      allowsCustomValue
      inputValue={value}
      variant="secondary"
      isDisabled={isDisabled}
      onInputChange={onChange}
      onBlur={() => {
        onChange(resolveTrait(value, traits));
      }}
    >
      <Label>Trait</Label>
      <ComboBox.InputGroup>
        <Input
          maxLength={HABIT_FIELD_LIMITS.trait}
          placeholder="Good, Bad or your own (optional)"
        />
        <ComboBox.Trigger />
      </ComboBox.InputGroup>
      <ComboBox.Popover>
        <ListBox>
          {traits.map((trait) => {
            return (
              <ListBox.Item id={trait} key={trait} textValue={trait}>
                {trait}
                <ListBox.ItemIndicator />
              </ListBox.Item>
            );
          })}
        </ListBox>
      </ComboBox.Popover>
      <FieldError />
    </ComboBox>
  );
};

export default TraitField;
