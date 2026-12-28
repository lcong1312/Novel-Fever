import React, {memo} from 'react';
import Svg, {Path} from 'react-native-svg';

const paths = {
  more: 'M12 5h.01 M12 12h.01 M12 19h.01',
  library: 'M4 4h4v16H4z M10 4h4v16h-4z M16 5l3-1 4 15-3 1z',
  explore: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M16 8l-3 5-5 3 3-5z',
  ranking:
    'M8 3h8v6a4 4 0 0 1-8 0z M8 5H4v3a4 4 0 0 0 4 4 M16 5h4v3a4 4 0 0 1-4 4 M12 13v6 M8 21h8 M9 19h6',
  profile:
    'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2',
  device:
    'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Z M10 18h4',
  search: 'M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z M17 17l4 4',
  menu: 'M4 6h16 M4 12h16 M4 18h16',
  filter: 'M4 6h16 M7 12h10 M10 18h4',
  settings:
    'M9 2h6v3l2 1 3-1 2 4-2 2v2l2 2-2 4-3-1-2 1v3H9v-3l-2-1-3 1-2-4 2-2v-2l-2-2 2-4 3 1 2-1z M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z',
  close: 'M6 6l12 12 M6 18 18 6',
  copy: 'M10 8h9a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2Z M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2',
  globe:
    'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M2 12h20 M12 2a20 20 0 0 1 0 20 20 20 0 0 1 0-20',
  back: 'M19 12H5 M12 5l-7 7 7 7',
  plus: 'M12 5v14 M5 12h14',
  minus: 'M5 12h14',
  chapters: 'M8 6h13 M8 12h13 M8 18h13 M3 6h.01 M3 12h.01 M3 18h.01',
  auto: 'M5 4h14v12H5z M8 20h8 M12 16v4 M8 8h8 M8 12h5',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  listen: 'M3 14v-3a9 9 0 0 1 18 0v3 M3 12h4v8H3z M17 12h4v8h-4z',
  reload:
    'M20 7v5h-5 M4 17v-5h5 M6 7a7 7 0 0 1 12-2l2 2 M18 17a7 7 0 0 1-12 2l-2-2',
  comment: 'M21 14a4 4 0 0 1-4 4H8l-5 3V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3z',
  info: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M12 11v6 M12 7h.01',
  download: 'M12 3v12 M7 10l5 5 5-5 M4 16v5h16v-5',
  upload: 'M12 16V3 M7 8l5-5 5 5 M4 15v5h16v-5',
  trash: 'M3 6h18 M9 6V3h6v3 M5 6l1 14a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1l1-14 M10 10v7 M14 10v7',
  report: 'M4 22V3 M4 4c6-4 10 4 16 0v11c-6 4-10-4-16 0',
  mail: 'M3 4h18v16H3z M3 5l9 7 9-7',
  lock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 8 0v4 M12 15v2',
  unlock: 'M5 11h14v10H5z M8 11V7a4 4 0 0 1 7.5-2 M12 15v2',
  prev: 'M5 5v14 M19 5l-10 7 10 7z',
  next: 'M19 5v14 M5 5l10 7-10 7z',
  book: 'M12 5v16 M12 5C9 3 5 3 2 4v16c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1Z',
  play: 'M7 3l14 9-14 9z',
  pause: 'M6 4h4v16H6z M14 4h4v16h-4z',
  timer:
    'M9 2h6 M12 2v3 M19 5l2 2 M21 14a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z M12 9v5l3 2',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Z M9 8a3 3 0 1 1 4 3c-1 .5-1 1-1 3 M12 18h.01',
  sort: 'M8 3v18 M4 7l4-4 4 4 M16 21V3 M12 17l4 4 4-4',
  check: 'M5 12l4 4L19 6',
  chevron: 'M9 5l7 7-7 7',
  chevronDown: 'M6 9l6 6 6-6',
  star: 'M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
} as const;

export type IconName = keyof typeof paths;

export const AppIcon = memo(function AppIcon({
  name,
  active = false,
  size = 24,
  color,
}: {
  name: IconName;
  active?: boolean;
  size?: number;
  color?: string;
}) {
  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke={color || (active ? '#1b6f96' : '#64748b')}
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      accessible={false}>
      <Path d={paths[name] || paths.info} />
    </Svg>
  );
});
