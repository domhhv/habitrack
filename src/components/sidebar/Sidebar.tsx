import { cn, Drawer } from '@heroui/react';
import { today, getLocalTimeZone } from '@internationalized/date';
import React from 'react';
import { href, useNavigate } from 'react-router';

import { useUser, useSidebarMode, useKeyboardShortcut } from '@hooks';
import {
  useNoteDrawerActions,
  useMobileSidebarState,
  useMobileSidebarActions,
  useAddHabitDialogActions,
  useOccurrenceDrawerActions,
} from '@stores';

import SidebarContent from './SidebarContent';

const Sidebar = () => {
  const user = useUser();
  const navigate = useNavigate();
  const { sidebarMode } = useSidebarMode();
  const sidebarRef = React.useRef<HTMLElement>(null);
  const [isHovered, setIsHovered] = React.useState(false);
  const [openDropdowns, setOpenDropdowns] = React.useState({
    sidebar: false,
    user: false,
  });
  const isMobileSidebarOpen = useMobileSidebarState();
  const { closeMobileSidebar } = useMobileSidebarActions();
  const { openNoteDrawer } = useNoteDrawerActions();
  const { openOccurrenceDrawer } = useOccurrenceDrawerActions();
  const { openAddHabitDialog } = useAddHabitDialogActions();

  const dispatchNoteDrawerOpen = () => {
    openNoteDrawer(today(getLocalTimeZone()), 'day');
  };

  const dispatchOccurrenceDrawerOpen = () => {
    openOccurrenceDrawer({
      dayToLog: today(getLocalTimeZone()),
    });
  };

  useKeyboardShortcut('l', dispatchOccurrenceDrawerOpen, { enabled: !!user });
  useKeyboardShortcut('n', dispatchNoteDrawerOpen, { enabled: !!user });
  useKeyboardShortcut('a', openAddHabitDialog, { enabled: !!user });
  useKeyboardShortcut(
    'i',
    () => {
      navigate(href('/login'));
    },
    { enabled: !user }
  );
  useKeyboardShortcut(
    'j',
    () => {
      navigate(href('/register'));
    },
    { enabled: !user }
  );

  const hasOpenDropdown = openDropdowns.sidebar || openDropdowns.user;
  const isExpanded =
    sidebarMode === 'expanded' ||
    (sidebarMode === 'hover' && (isHovered || hasOpenDropdown));
  const [isContentExpanded, setIsContentExpanded] = React.useState(isExpanded);

  React.useEffect(() => {
    if (isExpanded) {
      setIsContentExpanded(true);

      return;
    }

    const timeoutId = window.setTimeout(
      () => {
        setIsContentExpanded(false);
      },
      sidebarMode === 'hover' ? 180 : 220
    );

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [isExpanded, sidebarMode]);

  const shouldRenderExpandedContent = isExpanded || isContentExpanded;

  return (
    <>
      <div
        className={cn(
          'shrink-0 transition-[width] duration-[220ms] ease-[cubic-bezier(0.77,0,0.175,1)] motion-reduce:transition-none max-lg:hidden',
          sidebarMode === 'expanded' ? 'w-64' : 'w-16'
        )}
      >
        <aside
          ref={sidebarRef}
          onMouseLeave={() => {
            setIsHovered(false);
          }}
          onMouseEnter={() => {
            if (sidebarMode === 'hover') {
              setIsHovered(true);
            }
          }}
          className={cn(
            'bg-background-secondary border-border sticky top-0 z-40 flex h-dvh flex-col border-r px-0.5 transition-[width] ease-[cubic-bezier(0.77,0,0.175,1)] motion-reduce:transition-none',
            sidebarMode === 'hover' ? 'duration-[180ms]' : 'duration-[220ms]',
            isExpanded ? 'w-64' : 'w-16',
            sidebarMode === 'hover' && isExpanded && 'shadow-xl'
          )}
        >
          <SidebarContent
            isExpandedContentVisible={isExpanded}
            isExpanded={shouldRenderExpandedContent}
            hasTooltips={sidebarMode === 'collapsed'}
            onDropdownOpenChange={(dropdown, isOpen) => {
              if (!isOpen && sidebarMode === 'hover') {
                setIsHovered(sidebarRef.current?.matches(':hover') ?? false);
              }

              setTimeout(() => {
                setOpenDropdowns((current) => {
                  return {
                    ...current,
                    [dropdown]: isOpen,
                  };
                });
              }, 0);
            }}
          />
        </aside>
      </div>
      <Drawer
        isOpen={isMobileSidebarOpen}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            closeMobileSidebar();
          }
        }}
      >
        <Drawer.Backdrop className="lg:hidden">
          <Drawer.Content placement="left" className="w-72 max-w-[85vw] p-0">
            <Drawer.Dialog className="h-full p-0">
              <Drawer.CloseTrigger />
              <SidebarContent
                isOverlay
                isExpanded
                onClose={closeMobileSidebar}
              />
            </Drawer.Dialog>
          </Drawer.Content>
        </Drawer.Backdrop>
      </Drawer>
    </>
  );
};

export default Sidebar;
