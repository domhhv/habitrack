import { cn } from '@heroui/react';
import { UploadSimpleIcon } from '@phosphor-icons/react';
import type { ComponentProps } from 'react';

/**
 * A habit icon that fades into an upload icon while its button, marked with the `group/icon`
 * class, is hovered or focused with the keyboard.
 */
const HabitUploadIcon = ({ className, ...props }: ComponentProps<'img'>) => {
  return (
    <span
      className={cn('relative flex items-center justify-center', className)}
    >
      <img
        {...props}
        className="size-full object-contain transition-[opacity,scale] duration-200 ease-out group-hover/icon:scale-75 group-hover/icon:opacity-0 group-focus-visible/icon:scale-75 group-focus-visible/icon:opacity-0 motion-reduce:transition-none"
      />
      <UploadSimpleIcon
        size={18}
        className="absolute scale-75 opacity-0 transition-[opacity,scale] duration-200 ease-out group-hover/icon:scale-100 group-hover/icon:opacity-100 group-focus-visible/icon:scale-100 group-focus-visible/icon:opacity-100 motion-reduce:transition-none"
      />
    </span>
  );
};

export default HabitUploadIcon;
