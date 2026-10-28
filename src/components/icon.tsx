import type { Icon as PhosphorIcon, IconWeight } from 'phosphor-react-native';
// Per-icon imports: the package index would pull all ~1,500 icons into the bundle
import { ArrowCircleDownIcon } from 'phosphor-react-native/src/icons/ArrowCircleDown';
import { ArrowClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowClockwise';
import { ArrowCounterClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowCounterClockwise';
import { ArrowLeftIcon } from 'phosphor-react-native/src/icons/ArrowLeft';
import { ArrowsOutSimpleIcon } from 'phosphor-react-native/src/icons/ArrowsOutSimple';
import { BookmarkSimpleIcon } from 'phosphor-react-native/src/icons/BookmarkSimple';
import { BookmarksSimpleIcon } from 'phosphor-react-native/src/icons/BookmarksSimple';
import { CaretDownIcon } from 'phosphor-react-native/src/icons/CaretDown';
import { CaretRightIcon } from 'phosphor-react-native/src/icons/CaretRight';
import { CaretUpIcon } from 'phosphor-react-native/src/icons/CaretUp';
import { FolderOpenIcon } from 'phosphor-react-native/src/icons/FolderOpen';
import { FolderSimpleIcon } from 'phosphor-react-native/src/icons/FolderSimple';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { CheckCircleIcon } from 'phosphor-react-native/src/icons/CheckCircle';
import { CircleIcon } from 'phosphor-react-native/src/icons/Circle';
import { ListChecksIcon } from 'phosphor-react-native/src/icons/ListChecks';
import { MinusCircleIcon } from 'phosphor-react-native/src/icons/MinusCircle';
import { ClockIcon } from 'phosphor-react-native/src/icons/Clock';
import { ClosedCaptioningIcon } from 'phosphor-react-native/src/icons/ClosedCaptioning';
import { CloudArrowDownIcon } from 'phosphor-react-native/src/icons/CloudArrowDown';
import { CloudSlashIcon } from 'phosphor-react-native/src/icons/CloudSlash';
import { CornersInIcon } from 'phosphor-react-native/src/icons/CornersIn';
import { CornersOutIcon } from 'phosphor-react-native/src/icons/CornersOut';
import { DiscordLogoIcon } from 'phosphor-react-native/src/icons/DiscordLogo';
import { DownloadSimpleIcon } from 'phosphor-react-native/src/icons/DownloadSimple';
import { EnvelopeIcon } from 'phosphor-react-native/src/icons/Envelope';
import { FastForwardIcon } from 'phosphor-react-native/src/icons/FastForward';
import { GearSixIcon } from 'phosphor-react-native/src/icons/GearSix';
import { GithubLogoIcon } from 'phosphor-react-native/src/icons/GithubLogo';
import { GlobeIcon } from 'phosphor-react-native/src/icons/Globe';
import { HourglassIcon } from 'phosphor-react-native/src/icons/Hourglass';
import { HouseIcon } from 'phosphor-react-native/src/icons/House';
import { InfoIcon } from 'phosphor-react-native/src/icons/Info';
import { LightningIcon } from 'phosphor-react-native/src/icons/Lightning';
import { LockSimpleIcon } from 'phosphor-react-native/src/icons/LockSimple';
import { LockSimpleOpenIcon } from 'phosphor-react-native/src/icons/LockSimpleOpen';
import { MagnifyingGlassIcon } from 'phosphor-react-native/src/icons/MagnifyingGlass';
import { PauseIcon } from 'phosphor-react-native/src/icons/Pause';
import { PauseCircleIcon } from 'phosphor-react-native/src/icons/PauseCircle';
import { PictureInPictureIcon } from 'phosphor-react-native/src/icons/PictureInPicture';
import { PlayIcon } from 'phosphor-react-native/src/icons/Play';
import { PlayCircleIcon } from 'phosphor-react-native/src/icons/PlayCircle';
import { PlaylistIcon } from 'phosphor-react-native/src/icons/Playlist';
import { ResizeIcon } from 'phosphor-react-native/src/icons/Resize';
import { RewindIcon } from 'phosphor-react-native/src/icons/Rewind';
import { SkipBackIcon } from 'phosphor-react-native/src/icons/SkipBack';
import { SkipForwardIcon } from 'phosphor-react-native/src/icons/SkipForward';
import { SmileySadIcon } from 'phosphor-react-native/src/icons/SmileySad';
import { SparkleIcon } from 'phosphor-react-native/src/icons/Sparkle';
import { StarIcon } from 'phosphor-react-native/src/icons/Star';
import { CalendarBlankIcon } from 'phosphor-react-native/src/icons/CalendarBlank';
import { SquaresFourIcon } from 'phosphor-react-native/src/icons/SquaresFour';
import { TelegramLogoIcon } from 'phosphor-react-native/src/icons/TelegramLogo';
import { TrashIcon } from 'phosphor-react-native/src/icons/Trash';
import { WarningCircleIcon } from 'phosphor-react-native/src/icons/WarningCircle';
import { WifiHighIcon } from 'phosphor-react-native/src/icons/WifiHigh';
import { XIcon } from 'phosphor-react-native/src/icons/X';
import { XCircleIcon } from 'phosphor-react-native/src/icons/XCircle';
import { XLogoIcon } from 'phosphor-react-native/src/icons/XLogo';
import { BroomIcon } from 'phosphor-react-native/src/icons/Broom';
import { ClockCounterClockwiseIcon } from 'phosphor-react-native/src/icons/ClockCounterClockwise';
import { DatabaseIcon } from 'phosphor-react-native/src/icons/Database';
import { HardDrivesIcon } from 'phosphor-react-native/src/icons/HardDrives';
import { HeadphonesIcon } from 'phosphor-react-native/src/icons/Headphones';
import { HighDefinitionIcon } from 'phosphor-react-native/src/icons/HighDefinition';
import { PlugsIcon } from 'phosphor-react-native/src/icons/Plugs';
import { SubtitlesIcon } from 'phosphor-react-native/src/icons/Subtitles';
import { ArrowSquareOutIcon } from 'phosphor-react-native/src/icons/ArrowSquareOut';
import { ColorValue, Text, View } from 'react-native';

// One icon vocabulary for the whole app (Phosphor). Outline names render "bold", their
// filled counterparts render "fill", so active/selected states read clearly.
const ICONS = {
  home: [HouseIcon, 'fill'],
  'home-outline': [HouseIcon, 'bold'],
  search: [MagnifyingGlassIcon, 'bold'],
  'search-outline': [MagnifyingGlassIcon, 'regular'],
  download: [DownloadSimpleIcon, 'bold'],
  'download-outline': [DownloadSimpleIcon, 'regular'],
  bookmarks: [BookmarksSimpleIcon, 'fill'],
  'bookmarks-outline': [BookmarksSimpleIcon, 'bold'],
  bookmark: [BookmarkSimpleIcon, 'fill'],
  'bookmark-outline': [BookmarkSimpleIcon, 'bold'],
  settings: [GearSixIcon, 'fill'],
  'settings-outline': [GearSixIcon, 'bold'],
  'cog-outline': [GearSixIcon, 'bold'],
  play: [PlayIcon, 'fill'],
  pause: [PauseIcon, 'fill'],
  'play-circle': [PlayCircleIcon, 'fill'],
  'pause-circle-outline': [PauseCircleIcon, 'bold'],
  'skip-next': [SkipForwardIcon, 'fill'],
  'skip-forward': [SkipForwardIcon, 'fill'],
  'skip-previous': [SkipBackIcon, 'fill'],
  rewind: [RewindIcon, 'fill'],
  'fast-forward': [FastForwardIcon, 'fill'],
  close: [XIcon, 'bold'],
  'close-circle': [XCircleIcon, 'fill'],
  'arrow-back': [ArrowLeftIcon, 'bold'],
  'chevron-down': [CaretDownIcon, 'bold'],
  'chevron-forward': [CaretRightIcon, 'bold'],
  'chevron-up': [CaretUpIcon, 'bold'],
  folder: [FolderSimpleIcon, 'fill'],
  'folder-open': [FolderOpenIcon, 'fill'],
  check: [CheckIcon, 'bold'],
  'checkmark-circle': [CheckCircleIcon, 'fill'],
  circle: [CircleIcon, 'regular'],
  'minus-circle': [MinusCircleIcon, 'fill'],
  select: [ListChecksIcon, 'bold'],
  'alert-circle-outline': [WarningCircleIcon, 'duotone'],
  refresh: [ArrowClockwiseIcon, 'bold'],
  'trash-outline': [TrashIcon, 'bold'],
  'time-outline': [ClockIcon, 'bold'],
  'hourglass-outline': [HourglassIcon, 'bold'],
  'flash-outline': [LightningIcon, 'fill'],
  'sad-outline': [SmileySadIcon, 'duotone'],
  'wifi-outline': [WifiHighIcon, 'bold'],
  'cloud-offline-outline': [CloudSlashIcon, 'duotone'],
  'cloud-download-outline': [CloudArrowDownIcon, 'bold'],
  'arrow-down-circle-outline': [ArrowCircleDownIcon, 'bold'],
  'lock-outline': [LockSimpleIcon, 'bold'],
  'lock-open-variant': [LockSimpleOpenIcon, 'bold'],
  'fit-to-screen-outline': [CornersOutIcon, 'bold'],
  'fit-to-screen': [CornersInIcon, 'bold'],
  'picture-in-picture-bottom-right': [PictureInPictureIcon, 'bold'],
  'closed-caption': [ClosedCaptioningIcon, 'fill'],
  'closed-caption-outline': [ClosedCaptioningIcon, 'bold'],
  'playlist-play': [PlaylistIcon, 'bold'],
  'arrow-expand': [ArrowsOutSimpleIcon, 'bold'],
  resize: [ResizeIcon, 'bold'],
  info: [InfoIcon, 'bold'],
  star: [StarIcon, 'fill'],
  sparkle: [SparkleIcon, 'fill'],
  calendar: [CalendarBlankIcon, 'bold'],
  grid: [SquaresFourIcon, 'bold'],
  github: [GithubLogoIcon, 'fill'],
  discord: [DiscordLogoIcon, 'fill'],
  telegram: [TelegramLogoIcon, 'fill'],
  x: [XLogoIcon, 'fill'],
  email: [EnvelopeIcon, 'bold'],
  website: [GlobeIcon, 'bold'],
  broom: [BroomIcon, 'bold'],
  history: [ClockCounterClockwiseIcon, 'bold'],
  database: [DatabaseIcon, 'bold'],
  server: [HardDrivesIcon, 'bold'],
  headphones: [HeadphonesIcon, 'bold'],
  hd: [HighDefinitionIcon, 'bold'],
  plugs: [PlugsIcon, 'bold'],
  subtitles: [SubtitlesIcon, 'bold'],
  external: [ArrowSquareOutIcon, 'bold'],
} satisfies Record<string, [PhosphorIcon, IconWeight]>;

export type IconName = keyof typeof ICONS | 'rewind-10' | 'fast-forward-10';

export function Icon({
  name,
  size = 24,
  color = '#fff',
  weight,
}: {
  name: IconName;
  size?: number;
  color?: ColorValue;
  /** Override the default weight for this name */
  weight?: IconWeight;
}) {
  // Phosphor has no numbered replay icons: draw the arrow with "10" inside
  if (name === 'rewind-10' || name === 'fast-forward-10') {
    const Arrow = name === 'rewind-10' ? ArrowCounterClockwiseIcon : ArrowClockwiseIcon;
    return (
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Arrow size={size} color={color as string} weight={weight ?? 'bold'} />
        <Text
          style={{
            position: 'absolute',
            color: color as string,
            fontSize: size * 0.3,
            fontWeight: '900',
            fontVariant: ['tabular-nums'],
            marginTop: size * 0.04,
          }}>
          10
        </Text>
      </View>
    );
  }
  const [Component, defaultWeight] = ICONS[name];
  return <Component size={size} color={color as string} weight={weight ?? defaultWeight} />;
}
