import type { IconName } from '@/components/icon';

// Shown in Settings → About. The About card stays hidden until a name is set.
export const DEVELOPER: {
  name: string;
  tagline?: string;
  links: { label: string; url: string; icon: IconName }[];
} = {
  name: 'Denard Dimetech',
  links: [
    { label: 'dimetechpart@gmail.com', url: 'mailto:dimetechpart@gmail.com', icon: 'email' },
    { label: 'dimetechsolutions.tech', url: 'https://dimetechsolutions.tech', icon: 'website' },
    { label: 'github.com/dimetechdevs', url: 'https://github.com/dimetechdevs', icon: 'github' },
  ],
};
