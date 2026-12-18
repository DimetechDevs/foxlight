import { HugeiconsIcon } from '@hugeicons/react-native';
import AlertCircleIcon from '@hugeicons/core-free-icons/AlertCircleIcon';
import ArrowDown01Icon from '@hugeicons/core-free-icons/ArrowDown01Icon';
import ArrowLeft02Icon from '@hugeicons/core-free-icons/ArrowLeft02Icon';
import ArrowRight01Icon from '@hugeicons/core-free-icons/ArrowRight01Icon';
import ArrowUp01Icon from '@hugeicons/core-free-icons/ArrowUp01Icon';
import Bookmark01Icon from '@hugeicons/core-free-icons/Bookmark01Icon';
import BookmarkCheck01Icon from '@hugeicons/core-free-icons/BookmarkCheck01Icon';
import Calendar03Icon from '@hugeicons/core-free-icons/Calendar03Icon';
import Cancel01Icon from '@hugeicons/core-free-icons/Cancel01Icon';
import CancelCircleIcon from '@hugeicons/core-free-icons/CancelCircleIcon';
import CaptionsIcon from '@hugeicons/core-free-icons/CaptionsIcon';
import CheckListIcon from '@hugeicons/core-free-icons/CheckListIcon';
import CheckmarkCircle02Icon from '@hugeicons/core-free-icons/CheckmarkCircle02Icon';
import CircleIcon from '@hugeicons/core-free-icons/CircleIcon';
import CircleArrowDown01Icon from '@hugeicons/core-free-icons/CircleArrowDown01Icon';
import CleanIcon from '@hugeicons/core-free-icons/CleanIcon';
import Clock01Icon from '@hugeicons/core-free-icons/Clock01Icon';
import CloudDownloadIcon from '@hugeicons/core-free-icons/CloudDownloadIcon';
import CloudOffIcon from '@hugeicons/core-free-icons/CloudOffIcon';
import DatabaseIcon from '@hugeicons/core-free-icons/DatabaseIcon';
import Delete02Icon from '@hugeicons/core-free-icons/Delete02Icon';
import DiscordIcon from '@hugeicons/core-free-icons/DiscordIcon';
import Download04Icon from '@hugeicons/core-free-icons/Download04Icon';
import ExpandIcon from '@hugeicons/core-free-icons/ExpandIcon';
import FastForwardIcon from '@hugeicons/core-free-icons/FastForwardIcon';
import FlashIcon from '@hugeicons/core-free-icons/FlashIcon';
import Folder01Icon from '@hugeicons/core-free-icons/Folder01Icon';
import FolderOpenIcon from '@hugeicons/core-free-icons/FolderOpenIcon';
import GithubIcon from '@hugeicons/core-free-icons/GithubIcon';
import Globe02Icon from '@hugeicons/core-free-icons/Globe02Icon';
import GridViewIcon from '@hugeicons/core-free-icons/GridViewIcon';
import HdIcon from '@hugeicons/core-free-icons/HdIcon';
import HeadphonesIcon from '@hugeicons/core-free-icons/HeadphonesIcon';
import HistoryIcon from '@hugeicons/core-free-icons/HistoryIcon';
import Home01Icon from '@hugeicons/core-free-icons/Home01Icon';
import HourglassIcon from '@hugeicons/core-free-icons/HourglassIcon';
import InformationCircleIcon from '@hugeicons/core-free-icons/InformationCircleIcon';
import LibraryIcon from '@hugeicons/core-free-icons/LibraryIcon';
import LinkSquare01Icon from '@hugeicons/core-free-icons/LinkSquare01Icon';
import LockIcon from '@hugeicons/core-free-icons/LockIcon';
import LockOpenIcon from '@hugeicons/core-free-icons/LockOpenIcon';
import Mail01Icon from '@hugeicons/core-free-icons/Mail01Icon';
import MaximizeScreenIcon from '@hugeicons/core-free-icons/MaximizeScreenIcon';
import MinimizeScreenIcon from '@hugeicons/core-free-icons/MinimizeScreenIcon';
import MinusSignCircleIcon from '@hugeicons/core-free-icons/MinusSignCircleIcon';
import NewTwitterIcon from '@hugeicons/core-free-icons/NewTwitterIcon';
import NextIcon from '@hugeicons/core-free-icons/NextIcon';
import PauseIcon from '@hugeicons/core-free-icons/PauseIcon';
import PauseCircleIcon from '@hugeicons/core-free-icons/PauseCircleIcon';
import PictureInPictureIcon from '@hugeicons/core-free-icons/PictureInPictureIcon';
import PlayIcon from '@hugeicons/core-free-icons/PlayIcon';
import PlayCircleIcon from '@hugeicons/core-free-icons/PlayCircleIcon';
import Playlist01Icon from '@hugeicons/core-free-icons/Playlist01Icon';
import PlugIcon from '@hugeicons/core-free-icons/PlugIcon';
import PreviousIcon from '@hugeicons/core-free-icons/PreviousIcon';
import Resize01Icon from '@hugeicons/core-free-icons/Resize01Icon';
import RewindIcon from '@hugeicons/core-free-icons/RewindIcon';
import RotateCcwIcon from '@hugeicons/core-free-icons/RotateCcwIcon';
import RotateCwIcon from '@hugeicons/core-free-icons/RotateCwIcon';
import Sad01Icon from '@hugeicons/core-free-icons/Sad01Icon';
import Search01Icon from '@hugeicons/core-free-icons/Search01Icon';
import ServerStack01Icon from '@hugeicons/core-free-icons/ServerStack01Icon';
import Settings02Icon from '@hugeicons/core-free-icons/Settings02Icon';
import SparklesIcon from '@hugeicons/core-free-icons/SparklesIcon';
import StarIcon from '@hugeicons/core-free-icons/StarIcon';
import SubtitleIcon from '@hugeicons/core-free-icons/SubtitleIcon';
import TelegramIcon from '@hugeicons/core-free-icons/TelegramIcon';
import Tick02Icon from '@hugeicons/core-free-icons/Tick02Icon';
import Wifi01Icon from '@hugeicons/core-free-icons/Wifi01Icon';
import { type ColorValue, Text, View } from 'react-native';

const ICONS = {
  home: Home01Icon,
  'home-outline': Home01Icon,
  search: Search01Icon,
  'search-outline': Search01Icon,
  download: Download04Icon,
  'download-outline': Download04Icon,
  bookmarks: LibraryIcon,
  'bookmarks-outline': LibraryIcon,
  bookmark: BookmarkCheck01Icon,
  'bookmark-outline': Bookmark01Icon,
  settings: Settings02Icon,
  'settings-outline': Settings02Icon,
  'cog-outline': Settings02Icon,
  play: PlayIcon,
  pause: PauseIcon,
  'play-circle': PlayCircleIcon,
  'pause-circle-outline': PauseCircleIcon,
  'skip-next': NextIcon,
  'skip-forward': NextIcon,
  'skip-previous': PreviousIcon,
  rewind: RewindIcon,
  'fast-forward': FastForwardIcon,
  close: Cancel01Icon,
  'close-circle': CancelCircleIcon,
  'arrow-back': ArrowLeft02Icon,
  'chevron-down': ArrowDown01Icon,
  'chevron-forward': ArrowRight01Icon,
  'chevron-up': ArrowUp01Icon,
  folder: Folder01Icon,
  'folder-open': FolderOpenIcon,
  check: Tick02Icon,
  'checkmark-circle': CheckmarkCircle02Icon,
  circle: CircleIcon,
  'minus-circle': MinusSignCircleIcon,
  select: CheckListIcon,
  'alert-circle-outline': AlertCircleIcon,
  refresh: RotateCwIcon,
  'trash-outline': Delete02Icon,
  'time-outline': Clock01Icon,
  'hourglass-outline': HourglassIcon,
  'flash-outline': FlashIcon,
  'sad-outline': Sad01Icon,
  'wifi-outline': Wifi01Icon,
  'cloud-offline-outline': CloudOffIcon,
  'cloud-download-outline': CloudDownloadIcon,
  'arrow-down-circle-outline': CircleArrowDown01Icon,
  'lock-outline': LockIcon,
  'lock-open-variant': LockOpenIcon,
  'fit-to-screen-outline': MaximizeScreenIcon,
  'fit-to-screen': MinimizeScreenIcon,
  'picture-in-picture-bottom-right': PictureInPictureIcon,
  'closed-caption': CaptionsIcon,
  'closed-caption-outline': CaptionsIcon,
  'playlist-play': Playlist01Icon,
  'arrow-expand': ExpandIcon,
  resize: Resize01Icon,
  info: InformationCircleIcon,
  star: StarIcon,
  sparkle: SparklesIcon,
  calendar: Calendar03Icon,
  grid: GridViewIcon,
  github: GithubIcon,
  discord: DiscordIcon,
  telegram: TelegramIcon,
  x: NewTwitterIcon,
  email: Mail01Icon,
  website: Globe02Icon,
  broom: CleanIcon,
  history: HistoryIcon,
  database: DatabaseIcon,
  server: ServerStack01Icon,
  headphones: HeadphonesIcon,
  hd: HdIcon,
  plugs: PlugIcon,
  subtitles: SubtitleIcon,
  external: LinkSquare01Icon,
  'rewind-10': RotateCcwIcon,
  'fast-forward-10': RotateCwIcon,
};

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  size = 24,
  color = '#fff',
  weight = 'regular',
}: {
  name: IconName;
  size?: number;
  color?: ColorValue;
  weight?: 'regular' | 'bold';
}) {
  const glyph = (
    <HugeiconsIcon
      icon={ICONS[name]}
      size={size}
      color={color as string}
      strokeWidth={weight === 'bold' ? 2.3 : 1.8}
    />
  );
  if (name !== 'rewind-10' && name !== 'fast-forward-10') return glyph;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {glyph}
      <Text style={{ position: 'absolute', color, fontSize: size * 0.3, fontWeight: '900' }}>10</Text>
    </View>
  );
}
