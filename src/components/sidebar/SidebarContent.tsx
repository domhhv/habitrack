import { cn, Spinner } from '@heroui/react';
import { today, getLocalTimeZone } from '@internationalized/date';
import {
  NoteIcon,
  PlusIcon,
  RepeatIcon,
  SignInIcon,
  UserPlusIcon,
  GithubLogoIcon,
  NotePencilIcon,
  RoadHorizonIcon,
  CalendarDotsIcon,
  ArrowUpRightIcon,
  CalendarCheckIcon,
} from '@phosphor-icons/react';
import { href, NavLink, useLocation } from 'react-router';

import { CustomKbd, ThemeToggle, CustomButton } from '@components';
import { useUser } from '@hooks';
import {
  useNoteDrawerActions,
  useAddHabitDialogActions,
  useOccurrenceDrawerActions,
} from '@stores';
import { getCalendarHref } from '@utils';

import SidebarModeSelect from './SidebarModeSelect';
import SidebarTooltip from './SidebarTooltip';
import ThemeMenu from './ThemeMenu';
import UserMenu from './UserMenu';

const ROADMAP_URL = 'https://habitrack.featurebase.app/roadmap';
const GITHUB_URL = 'https://github.com/domhhv/habitrack';

const EXTERNAL_LINKS = [
  {
    href: ROADMAP_URL,
    icon: RoadHorizonIcon,
    id: 'roadmap',
    label: 'Roadmap',
  },
  {
    href: GITHUB_URL,
    icon: GithubLogoIcon,
    id: 'source-code',
    label: 'Source Code on GitHub',
  },
] as const;

type SidebarContentProps = {
  hasTooltips?: boolean;
  isExpanded: boolean;
  isExpandedContentVisible?: boolean;
  isOverlay?: boolean;
  onClose?: () => void;
  onDropdownOpenChange?: (
    dropdown: 'sidebar' | 'user',
    isOpen: boolean
  ) => void;
};

const SidebarContent = ({
  hasTooltips = false,
  isExpanded,
  isExpandedContentVisible,
  isOverlay = false,
  onClose,
  onDropdownOpenChange,
}: SidebarContentProps) => {
  const user = useUser();
  const { pathname } = useLocation();
  const { openNoteDrawer } = useNoteDrawerActions();
  const { openOccurrenceDrawer } = useOccurrenceDrawerActions();
  const { openAddHabitDialog } = useAddHabitDialogActions();
  const isContentVisible = isExpandedContentVisible ?? isExpanded;

  const dispatchNoteDrawerOpen = () => {
    onClose?.();
    openNoteDrawer(today(getLocalTimeZone()), 'day');
  };

  const dispatchOccurrenceDrawerOpen = () => {
    onClose?.();
    openOccurrenceDrawer({
      dayToLog: today(getLocalTimeZone()),
    });
  };

  const dispatchAddHabitDialogOpen = () => {
    onClose?.();
    openAddHabitDialog();
  };

  const navItems = [
    {
      href: getCalendarHref('month'),
      icon: CalendarDotsIcon,
      id: 'calendar',
      isActive: pathname.startsWith('/calendar'),
      label: 'Calendar',
    },
    ...(user
      ? ([
          {
            href: href('/habits'),
            icon: RepeatIcon,
            id: 'habits',
            isActive: pathname.startsWith('/habits'),
            label: 'Habits',
          },
          {
            href: href('/notes'),
            icon: NoteIcon,
            id: 'notes',
            isActive: pathname === '/notes',
            label: 'Notes',
          },
        ] as const)
      : []),
  ] as const;

  const actionItems = [
    {
      icon: CalendarCheckIcon,
      id: 'occurrence',
      keyboardShortcut: 'L',
      label: 'Log',
      onPress: dispatchOccurrenceDrawerOpen,
      variant: 'primary',
    },
    {
      icon: NotePencilIcon,
      id: 'note',
      keyboardShortcut: 'N',
      label: 'Note',
      onPress: dispatchNoteDrawerOpen,
      variant: 'secondary',
    },
    {
      icon: PlusIcon,
      id: 'habit',
      keyboardShortcut: 'A',
      label: 'Habit',
      onPress: dispatchAddHabitDialogOpen,
      variant: 'secondary',
    },
  ];

  const getLinkClassName = (isActive: boolean, isInternal: boolean) => {
    return cn(
      'text-foreground flex h-9 w-full items-center justify-between gap-2.5 px-2 text-sm font-medium no-underline',
      !isExpanded && 'justify-center px-0',
      isActive && 'bg-accent-soft text-accent',
      isInternal && !isActive && 'hover:bg-accent-soft-hover'
    );
  };

  const getActionClassName = () => {
    return cn(
      'text-foreground w-full justify-start gap-2.5 pl-2 text-sm font-medium has-[kbd]:gap-2.5 has-[kbd]:pr-2.5',
      !isExpanded && 'justify-center'
    );
  };

  return (
    <div
      className={cn(
        'flex h-full w-full flex-col gap-4 overflow-x-hidden overflow-y-auto p-3',
        !isExpanded && 'items-center',
        isOverlay && 'pt-12'
      )}
    >
      <div className="flex items-center justify-between gap-2 px-2">
        {isExpanded && (
          <h1
            className={cn(
              'transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none',
              isContentVisible
                ? 'translate-x-0 opacity-100'
                : '-translate-x-1 opacity-0'
            )}
          >
            <a href="/">Habitrack</a>
          </h1>
        )}
        <SidebarModeSelect
          onOpenChange={(isOpen) => {
            onDropdownOpenChange?.('sidebar', isOpen);
          }}
        />
      </div>
      {!!user && !isOverlay && (
        <div className="border-border flex w-full flex-col gap-1 border-b pb-3">
          {actionItems.map(
            ({
              icon: ItemIcon,
              id,
              keyboardShortcut,
              label,
              onPress,
              variant,
            }) => {
              return (
                <SidebarTooltip
                  key={id}
                  isEnabled={hasTooltips}
                  content={`${label} (${keyboardShortcut})`}
                >
                  <CustomButton
                    variant="outline"
                    onPress={onPress}
                    aria-label={label}
                    className={getActionClassName()}
                  >
                    {isExpanded ? (
                      <div className="flex w-full items-center justify-between">
                        <div className="flex items-center gap-2.5">
                          <span
                            className={cn(
                              'flex size-6 shrink-0 items-center justify-center rounded-full',
                              variant === 'primary'
                                ? 'bg-accent text-accent-foreground'
                                : 'bg-surface-tertiary text-accent border-border border'
                            )}
                          >
                            <ItemIcon className="size-3.5" />
                          </span>
                          <span
                            className={cn(
                              'truncate transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none',
                              isContentVisible
                                ? 'translate-x-0 opacity-100'
                                : '-translate-x-1 opacity-0'
                            )}
                          >
                            {label}
                          </span>
                        </div>
                        <CustomKbd
                          size="sm"
                          variant="default"
                          className={cn(
                            'border-border box-content! w-3 border transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none',
                            isContentVisible
                              ? 'translate-x-0 opacity-100'
                              : '-translate-x-1 opacity-0'
                          )}
                        >
                          {keyboardShortcut}
                        </CustomKbd>
                      </div>
                    ) : (
                      <span
                        className={cn(
                          'flex size-7 shrink-0 items-center justify-center rounded-full',
                          variant === 'primary'
                            ? 'bg-accent text-accent-foreground'
                            : 'bg-surface-tertiary text-accent border-border border'
                        )}
                      >
                        <ItemIcon className="size-3.5" />
                      </span>
                    )}
                  </CustomButton>
                </SidebarTooltip>
              );
            }
          )}
        </div>
      )}
      <nav aria-label="Main navigation" className="flex w-full flex-col gap-1">
        {navItems.map(({ href, icon: ItemIcon, id, isActive, label }) => {
          return (
            <SidebarTooltip key={id} content={label} isEnabled={hasTooltips}>
              <NavLink
                to={href}
                prefetch="intent"
                onClick={onClose}
                aria-current={isActive ? 'page' : undefined}
              >
                {({ isPending }) => {
                  return (
                    <div className={getLinkClassName(isActive, true)}>
                      <div className="flex items-center gap-2.5">
                        <ItemIcon size={18} className="shrink-0" />
                        {isExpanded && (
                          <span
                            className={cn(
                              'truncate transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none',
                              isContentVisible
                                ? 'translate-x-0 opacity-100'
                                : '-translate-x-1 opacity-0'
                            )}
                          >
                            {label}
                          </span>
                        )}
                      </div>
                      {isExpanded && isPending && <Spinner size="sm" />}
                    </div>
                  );
                }}
              </NavLink>
            </SidebarTooltip>
          );
        })}
      </nav>
      <div
        className={cn(
          'border-border mt-auto flex w-full flex-col gap-2 border-t',
          isExpanded ? 'pt-3' : 'gap-4 pt-2',
          !isExpanded && 'items-center'
        )}
      >
        <div
          className={cn(
            'flex w-full items-center justify-between gap-2',
            !isExpanded && 'flex-col'
          )}
        >
          {!isOverlay && (
            <div
              className={cn(
                'flex items-center',
                isExpanded ? 'justify-between' : 'flex-col justify-center gap-1'
              )}
            >
              {isExpanded ? (
                <ThemeToggle />
              ) : (
                <SidebarTooltip isEnabled content="Theme mode">
                  <ThemeMenu />
                </SidebarTooltip>
              )}
            </div>
          )}
          <div
            className={cn(
              'flex gap-2 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none',
              !isExpanded && 'hidden',
              isContentVisible
                ? 'translate-x-0 opacity-100'
                : '-translate-x-1 opacity-0'
            )}
          >
            {EXTERNAL_LINKS.map(({ href, icon: ItemIcon, id, label }) => {
              return (
                <SidebarTooltip
                  key={id}
                  isEnabled
                  className="h-5"
                  placement={isExpanded ? 'top' : 'right'}
                  content={
                    <div className="flex items-center gap-2">
                      {label}
                      <ArrowUpRightIcon />
                    </div>
                  }
                >
                  <CustomButton
                    size="sm"
                    href={href}
                    variant="ghost"
                    target="_blank"
                    aria-label={label}
                    rel="noopener noreferrer"
                    className="text-muted h-6 w-7 rounded-md"
                  >
                    <ItemIcon size={20} className="shrink-0" />
                  </CustomButton>
                </SidebarTooltip>
              );
            })}
          </div>
        </div>
        {user ? (
          <UserMenu
            isExpanded={isExpanded}
            isExpandedContentVisible={isContentVisible}
            onOpenChange={(isOpen) => {
              onDropdownOpenChange?.('user', isOpen);
            }}
          />
        ) : isExpanded ? (
          <div
            className={cn(
              'flex w-full gap-2 transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none',
              isContentVisible
                ? 'translate-x-0 opacity-100'
                : '-translate-x-1 opacity-0'
            )}
          >
            <CustomButton
              size="sm"
              onPress={onClose}
              variant="bordered"
              className="flex-1"
              href={href('/login')}
              data-testid="login-button"
            >
              Log In
              <CustomKbd size="sm" variant="default">
                I
              </CustomKbd>
            </CustomButton>
            <CustomButton
              size="sm"
              variant="primary"
              onPress={onClose}
              className="flex-1"
              href={href('/register')}
              data-testid="register-button"
            >
              Join
              <CustomKbd size="sm" variant="default">
                J
              </CustomKbd>
            </CustomButton>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-2">
            <SidebarTooltip content="Log In (I)" isEnabled={hasTooltips}>
              <CustomButton
                size="sm"
                isIconOnly
                variant="bordered"
                aria-label="Log In"
                href={href('/login')}
              >
                <SignInIcon size={16} />
              </CustomButton>
            </SidebarTooltip>
            <SidebarTooltip content="Join (J)" isEnabled={hasTooltips}>
              <CustomButton
                size="sm"
                isIconOnly
                variant="primary"
                aria-label="Join"
                href={href('/register')}
              >
                <UserPlusIcon size={16} />
              </CustomButton>
            </SidebarTooltip>
          </div>
        )}
      </div>
    </div>
  );
};

export default SidebarContent;
