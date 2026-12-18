import { HugeiconsIcon } from '@hugeicons/react-native';
import AlertCircleIcon from '@hugeicons/core-free-icons/AlertCircleIcon';
import ArrowDown01Icon from '@hugeicons/core-free-icons/ArrowDown01Icon';
import Cancel01Icon from '@hugeicons/core-free-icons/Cancel01Icon';
import CaptionsIcon from '@hugeicons/core-free-icons/CaptionsIcon';
import CaptionsOffIcon from '@hugeicons/core-free-icons/CaptionsOffIcon';
import ExpandIcon from '@hugeicons/core-free-icons/ExpandIcon';
import FastForwardIcon from '@hugeicons/core-free-icons/FastForwardIcon';
import LockIcon from '@hugeicons/core-free-icons/LockIcon';
import LockOpenIcon from '@hugeicons/core-free-icons/LockOpenIcon';
import MaximizeScreenIcon from '@hugeicons/core-free-icons/MaximizeScreenIcon';
import MinimizeScreenIcon from '@hugeicons/core-free-icons/MinimizeScreenIcon';
import NextIcon from '@hugeicons/core-free-icons/NextIcon';
import PauseIcon from '@hugeicons/core-free-icons/PauseIcon';
import PictureInPictureIcon from '@hugeicons/core-free-icons/PictureInPictureIcon';
import PlayIcon from '@hugeicons/core-free-icons/PlayIcon';
import Playlist01Icon from '@hugeicons/core-free-icons/Playlist01Icon';
import PreviousIcon from '@hugeicons/core-free-icons/PreviousIcon';
import Resize01Icon from '@hugeicons/core-free-icons/Resize01Icon';
import RewindIcon from '@hugeicons/core-free-icons/RewindIcon';
import RotateCcwIcon from '@hugeicons/core-free-icons/RotateCcwIcon';
import RotateCwIcon from '@hugeicons/core-free-icons/RotateCwIcon';
import Settings02Icon from '@hugeicons/core-free-icons/Settings02Icon';
import Sun01Icon from '@hugeicons/core-free-icons/Sun01Icon';
import SunDimIcon from '@hugeicons/core-free-icons/SunDimIcon';
import SunMediumIcon from '@hugeicons/core-free-icons/SunMediumIcon';
import Tick02Icon from '@hugeicons/core-free-icons/Tick02Icon';
import VolumeHighIcon from '@hugeicons/core-free-icons/VolumeHighIcon';
import VolumeLowIcon from '@hugeicons/core-free-icons/VolumeLowIcon';
import VolumeOffIcon from '@hugeicons/core-free-icons/VolumeOffIcon';

const GLYPHS = {
  'play': PlayIcon,
  'pause': PauseIcon,
  'skip-next': NextIcon,
  'skip-previous': PreviousIcon,
  'rewind-10': RotateCcwIcon,
  'forward-10': RotateCwIcon,
  'rewind': RewindIcon,
  'fast-forward': FastForwardIcon,
  'minimize': ArrowDown01Icon,
  'pip': PictureInPictureIcon,
  'subtitles-on': CaptionsIcon,
  'subtitles-off': CaptionsOffIcon,
  'episodes': Playlist01Icon,
  'lock': LockIcon,
  'unlock': LockOpenIcon,
  'fill': MaximizeScreenIcon,
  'fit': MinimizeScreenIcon,
  'settings': Settings02Icon,
  'check': Tick02Icon,
  'error': AlertCircleIcon,
  'expand': ExpandIcon,
  'close': Cancel01Icon,
  'resize': Resize01Icon,
  'brightness-low': SunDimIcon,
  'brightness-medium': SunMediumIcon,
  'brightness-high': Sun01Icon,
  'volume-off': VolumeOffIcon,
  'volume-down': VolumeLowIcon,
  'volume-up': VolumeHighIcon,
};

export type PlayerIconName = keyof typeof GLYPHS;

export function PlayerIcon({ name, size = 24, color = '#fff' }: { name: PlayerIconName; size?: number; color?: string }) {
  return <HugeiconsIcon icon={GLYPHS[name]} size={size} color={color} strokeWidth={2} />;
}
