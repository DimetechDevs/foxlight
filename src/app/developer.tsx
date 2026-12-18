import { Linking, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Section, SettingRow } from '@/components/settings-list';
import { showToast } from '@/components/toast';
import { DEVELOPER } from '@/lib/developer';
import { colors, font, radius, space } from '@/lib/theme';

export default function DeveloperScreen() {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView contentContainerStyle={{ padding: space.lg, paddingBottom: insets.bottom + space.xl }}>
      <View style={styles.profile}>
        <View style={styles.avatar}>
          <Text style={styles.initial}>{DEVELOPER.name.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{DEVELOPER.name}</Text>
          <Text style={styles.subtitle}>{DEVELOPER.tagline ?? 'Foxlight developer'}</Text>
        </View>
      </View>
      <Section title="Contact and links">
        {DEVELOPER.links.map((link) => (
          <SettingRow key={link.url} icon={link.icon} tint={colors.accent} title={link.label} external
            onPress={() => Linking.openURL(link.url).catch(() => showToast('Could not open that link'))} />
        ))}
      </Section>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: space.lg, padding: space.lg, borderRadius: radius.xl, backgroundColor: colors.surface },
  avatar: { width: 54, height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
  initial: { color: colors.accent, ...font.title2 },
  name: { color: colors.text, ...font.title2 },
  subtitle: { color: colors.muted, ...font.subhead },
});
