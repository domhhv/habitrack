import {
  cn,
  Label,
  Modal,
  Tooltip,
  TextField,
  FieldError,
  InputGroup,
} from '@heroui/react';
import { CaretDownIcon } from '@phosphor-icons/react';
import React from 'react';
import { href } from 'react-router';

import {
  CustomKbd,
  ActionForm,
  TraitField,
  CustomButton,
  HabitUploadIcon,
  HabitColorPicker,
  VisuallyHiddenInput,
} from '@components';
import { HABIT_FIELD_LIMITS, HABIT_PICKER_COLORS } from '@const';
import {
  useUser,
  useHabits,
  useTextField,
  useFileField,
  useScreenWidth,
  useActionFetcher,
} from '@hooks';
import { StorageBuckets } from '@models';
import { getPublicUrl } from '@services';
import { useAddHabitDialogState, useAddHabitDialogActions } from '@stores';
import { getBuiltInTraitColor } from '@utils';

const SM_BREAKPOINT = 640;

const AddHabitDialog = () => {
  const user = useUser();
  const habits = useHabits();
  const { screenWidth } = useScreenWidth();
  const isOpen = useAddHabitDialogState();
  const { closeAddHabitDialog } = useAddHabitDialogActions();
  const nextColor =
    HABIT_PICKER_COLORS[
      Object.keys(habits).length % HABIT_PICKER_COLORS.length
    ];
  const [trait, setTrait] = React.useState('');
  const [color, setColor] = React.useState<string>(nextColor);
  const [isColorChosen, setIsColorChosen] = React.useState(false);
  const [isExpanded, setIsExpanded] = React.useState(false);
  const iconInputRef = React.useRef<HTMLInputElement | null>(null);
  const [icon, handleIconChange, clearIcon] = useFileField();
  const [name, handleNameChange, clearName] = useTextField();
  const [description, handleDescriptionChange, clearDescription] =
    useTextField();

  const clearFields = React.useCallback(() => {
    clearName();
    clearDescription();
    clearIcon();
    setTrait('');
    setColor(nextColor);
    setIsColorChosen(false);
    setIsExpanded(false);
  }, [clearName, clearDescription, clearIcon, nextColor]);

  const fetcher = useActionFetcher(() => {
    closeAddHabitDialog();
    clearFields();
  });
  const isAdding = fetcher.state !== 'idle';
  const fieldErrors =
    fetcher.data && 'fieldErrors' in fetcher.data
      ? fetcher.data.fieldErrors
      : undefined;
  const isDetailsShown =
    isExpanded || !!fieldErrors?.description || !!fieldErrors?.trait;

  React.useEffect(() => {
    if (!isOpen) {
      clearFields();
    }
  }, [isOpen, clearFields]);

  const iconUrl = React.useMemo(() => {
    return icon ? URL.createObjectURL(icon) : null;
  }, [icon]);

  React.useEffect(() => {
    return () => {
      if (iconUrl) {
        URL.revokeObjectURL(iconUrl);
      }
    };
  }, [iconUrl]);

  const changeTrait = (value: string) => {
    setTrait(value);

    if (!isColorChosen) {
      setColor(getBuiltInTraitColor(value) ?? nextColor);
    }
  };

  const submitOnEnter = (event: React.KeyboardEvent) => {
    const target = event.target as HTMLElement;
    const form = target.closest('form');

    if (
      !form ||
      event.key !== 'Enter' ||
      event.nativeEvent.isComposing ||
      target.tagName === 'TEXTAREA' ||
      target.getAttribute('aria-expanded') === 'true'
    ) {
      return;
    }

    event.preventDefault();
    event.stopPropagation();

    if (!isAdding && user?.id) {
      form.requestSubmit();
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onOpenChange={(nextIsOpen) => {
        if (!nextIsOpen) {
          closeAddHabitDialog();
        }
      }}
    >
      <Modal.Backdrop>
        <Modal.Container size={screenWidth < SM_BREAKPOINT ? 'full' : 'md'}>
          <Modal.Dialog>
            <Modal.CloseTrigger />
            <Modal.Header>
              <Modal.Heading>Add habit</Modal.Heading>
            </Modal.Header>
            <div className="contents" onKeyDownCapture={submitOnEnter}>
              <ActionForm
                fetcher={fetcher}
                className="contents"
                encType="multipart/form-data"
                action={href('/resources/habits')}
              >
                <input type="hidden" name="intent" value="create-habit" />
                <input name="color" type="hidden" value={color} />
                <Modal.Body className="space-y-3 pt-2">
                  <div className="flex items-end gap-2 has-[.field-error]:items-center has-[.field-error]:pt-1">
                    <TextField
                      autoFocus
                      fullWidth
                      isRequired
                      name="habit-name"
                      variant="secondary"
                      isDisabled={isAdding}
                      aria-label="Habit Name"
                      className="min-w-0 flex-1"
                    >
                      <Label className="no-asterisk">Name</Label>
                      <InputGroup className="h-10">
                        <InputGroup.Input
                          value={name}
                          onChange={handleNameChange}
                          placeholder="Enter habit name"
                          maxLength={HABIT_FIELD_LIMITS.name}
                        />
                        <InputGroup.Suffix className="max-sm:hidden">
                          <span className="text-muted text-xs whitespace-nowrap">
                            {name.length}/{HABIT_FIELD_LIMITS.name}
                          </span>
                        </InputGroup.Suffix>
                      </InputGroup>
                      <FieldError />
                    </TextField>
                    <Tooltip delay={200} closeDelay={0}>
                      <Tooltip.Trigger>
                        <CustomButton
                          isIconOnly
                          variant="ghost"
                          isDisabled={isAdding}
                          aria-label="Upload habit icon"
                          className="group/icon border-border size-10 shrink-0 border p-1.5"
                          onPress={() => {
                            iconInputRef.current?.click();
                          }}
                        >
                          <HabitUploadIcon
                            alt=""
                            className="size-full"
                            src={
                              iconUrl ??
                              getPublicUrl(StorageBuckets.HABIT_ICONS)
                            }
                          />
                        </CustomButton>
                      </Tooltip.Trigger>
                      <Tooltip.Content offset={8} placement="top">
                        Upload custom icon
                      </Tooltip.Content>
                    </Tooltip>
                    <VisuallyHiddenInput
                      name="icon"
                      ref={iconInputRef}
                      isDisabled={isAdding}
                      onChange={handleIconChange}
                    />
                    <HabitColorPicker
                      value={color}
                      isDisabled={isAdding}
                      onChange={(pickedColor) => {
                        setColor(pickedColor);
                        setIsColorChosen(true);
                      }}
                    />

                    <Tooltip delay={200} closeDelay={0}>
                      <Tooltip.Trigger>
                        <CustomButton
                          isIconOnly
                          variant="outline"
                          isDisabled={isAdding}
                          className="size-10 shrink-0"
                          aria-expanded={isDetailsShown}
                          aria-controls="add-habit-details"
                          onPress={() => {
                            setIsExpanded(!isDetailsShown);
                          }}
                          aria-label={
                            isDetailsShown
                              ? 'Hide more fields'
                              : 'Show more fields'
                          }
                        >
                          <CaretDownIcon
                            size={16}
                            className={cn(
                              'transition-transform duration-200 ease-out motion-reduce:transition-none',
                              isDetailsShown && 'rotate-180'
                            )}
                          />
                        </CustomButton>
                      </Tooltip.Trigger>
                      <Tooltip.Content offset={8} placement="top">
                        {isDetailsShown
                          ? 'Hide more fields'
                          : 'Show more fields'}
                      </Tooltip.Content>
                    </Tooltip>
                  </div>
                  <div
                    id="add-habit-details"
                    inert={!isDetailsShown}
                    className={cn(
                      'grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none',
                      isDetailsShown
                        ? 'grid-rows-[1fr] opacity-100'
                        : 'grid-rows-[0fr] opacity-0'
                    )}
                  >
                    <div className="min-h-0 space-y-3 overflow-hidden p-0.5">
                      <TextField
                        fullWidth
                        name="description"
                        variant="secondary"
                        isDisabled={isAdding}
                      >
                        <Label>Description</Label>
                        <InputGroup>
                          <InputGroup.Input
                            value={description}
                            onChange={handleDescriptionChange}
                            placeholder="Short description (optional)"
                            maxLength={HABIT_FIELD_LIMITS.description}
                          />
                          <InputGroup.Suffix>
                            <span className="text-muted text-xs whitespace-nowrap">
                              {description.length}/
                              {HABIT_FIELD_LIMITS.description}
                            </span>
                          </InputGroup.Suffix>
                        </InputGroup>
                        <FieldError />
                      </TextField>
                      <TraitField
                        value={trait}
                        isDisabled={isAdding}
                        onChange={changeTrait}
                      />
                    </div>
                  </div>
                </Modal.Body>
                <Modal.Footer>
                  <CustomButton
                    fullWidth
                    type="submit"
                    variant="primary"
                    isPending={isAdding}
                    isDisabled={isAdding || !user?.id}
                  >
                    Add habit
                    <CustomKbd size="sm" variant="default">
                      ↵
                    </CustomKbd>
                  </CustomButton>
                </Modal.Footer>
              </ActionForm>
            </div>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
};

export default AddHabitDialog;
