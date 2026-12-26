import type { ReactElement, SVGProps } from 'react';

type P = SVGProps<SVGSVGElement>;
const svg = (children: ReactElement | ReactElement[]) =>
  function Icon(props: P): ReactElement {
    return (
      <svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
        {children}
      </svg>
    );
  };

export const SeatIcon = svg([<path key="a" d="M5.5 3v7.5h9V3" />, <path key="b" d="M4 10.5h12M5.5 10.5V17M14.5 10.5V17" />]);
export const RoomIcon = svg([<path key="a" d="M3 3.5h14v13H3z" />, <path key="b" d="M3 8h2.5M3 12h2.5M17 12.5a4 4 0 0 0-4 4" />]);
export const NoiseIcon = svg(<path d="M2.5 10h2l1.6-5 2.6 10 2.6-12 2.4 9 1.3-2h2.5" />);
export const FixIcon = svg([<path key="a" d="M12.2 7.8 4 16" />, <path key="b" d="m9.5 5 2.2-2 5.3 5.3-2 2.2z" />]);
export const MeasureIcon = svg([<path key="a" d="M10 2.5a2.4 2.4 0 0 1 2.4 2.4v4.2a2.4 2.4 0 0 1-4.8 0V4.9A2.4 2.4 0 0 1 10 2.5Z" />, <path key="b" d="M4.8 9a5.2 5.2 0 0 0 10.4 0M10 14.3V17.5" />]);
export const PlayIcon = svg(<path d="M6 3.8v12.4L16 10z" fill="currentColor" />);
export const StopIcon = svg(<path d="M5.5 5.5h9v9h-9z" fill="currentColor" />);
export const CloseIcon = svg(<path d="m5 5 10 10M15 5 5 15" />);
export const SunIcon = svg([<circle key="a" cx="10" cy="10" r="3.2" />, <path key="b" d="M10 2.5v1.8M10 15.7v1.8M2.5 10h1.8M15.7 10h1.8M4.7 4.7 6 6M14 14l1.3 1.3M15.3 4.7 14 6M6 14l-1.3 1.3" />]);
export const MoonIcon = svg(<path d="M16 11.8A6.8 6.8 0 0 1 8.2 4a6.6 6.6 0 1 0 7.8 7.8Z" />);
export const UndoIcon = svg(<path d="M7 4 3.5 7.5 7 11M4 7.5h7.5a4.5 4.5 0 0 1 0 9H8" />);
export const EarIcon = svg([<path key="a" d="M6 8.2a4.3 4.3 0 0 1 8.6 0c0 2.8-2.7 3.4-2.9 5.7-.2 1.8-1.3 3-2.9 3-1.5 0-2.5-1-2.7-2.3" />, <path key="b" d="M8.4 8.4a1.9 1.9 0 0 1 3.8 0c0 1.4-1.5 1.5-1.7 2.8" />]);
export const ShareIcon = svg([<path key="a" d="M10 12.5V3M6.5 6 10 2.5 13.5 6" />, <path key="b" d="M5.5 9H4v8h12V9h-1.5" />]);
export const MenuIcon = svg(<path d="M3 6h14M3 10h14M3 14h14" />);
export const SearchIcon = svg([<circle key="a" cx="9" cy="9" r="5.2" />, <path key="b" d="m13 13 4 4" />]);
