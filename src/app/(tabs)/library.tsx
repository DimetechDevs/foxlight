import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/icon';
import { ContinueCard, useRecentHistory } from '@/components/continue-watching';
import { showToast } from '@/components/toast';
import { Chip, Empty } from '@/components/ui';
import { removeHistory, useLibrary } from '@/lib/library';
import { LEAN_LIST, useKeepAlive } from '@/lib/memory';
import { colors, radius, space } from '@/lib/theme';

export default function LibraryScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [tab, setTab] = useState<'history' | 'saved'>('history');
  const history = useRecentHistory();
  const bookmarksMap = useLibrary((s) => s.bookmarks);
  const bookmarks = useMemo(
    () => Object.values(bookmarksMap).sort((a, b) => b.addedAt - a.addedAt),
    [bookmarksMap],
  );

  const cols = 3;
  const cardW = (width - space.lg * 2 - space.md * (cols - 1)) / cols;
  const wideW = width - space.lg * 2;
  // Left behind for a while: drop the covers
  const alive = useKeepAlive();

  return (
    <View style={{ flex: 1, paddingTop: insets.top + space.md }}>
      <Text style={styles.h1}>Library</Text>
      <View style={styles.tabs}>
        <Chip label={`History (${history.length})`} active={tab === 'history'} onPress={() => setTab('history')} />
        <Chip label={`Saved (${bookmarks.length})`} active={tab === 'saved'} onPress={() => setTab('saved')} />
      </View>

      {!alive ? null : tab === 'history' ? (
        history.length === 0 ? (
          <Empty icon="time-outline" title="Nothing watched yet" hint="Episodes you watch show up here." />
        ) : (
          <FlatList
            // Separate keys: History (1 column) and Saved (3 columns) sit in the same spot, and a
            // FlatList can't change numColumns in place (it crashes), so each tab gets its own list
            key="history"
            data={history}
            keyExtractor={(e) => String(e.animeId)}
            {...LEAN_LIST}
            contentContainerStyle={{ padding: space.lg, gap: space.lg }}
            renderItem={({ item }) => (
              <View>
                <ContinueCard entry={item} width={wideW} />
                <Pressable
                  onPress={() => {
                    const undo = removeHistory(item.animeId);
                    showToast(`Removed ${item.title}`, { label: 'Undo', onPress: undo });
                  }}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={`Remove ${item.title} from history`}
                  style={styles.remove}>
                  <Icon name="close" size={16} color={colors.text} />
                </Pressable>
              </View>
            )}
          />
        )
      ) : bookmarks.length === 0 ? (
        <Empty icon="bookmark-outline" title="No saved anime" hint="Tap the bookmark on any anime to save it." />
      ) : (
        <FlatList
          key="saved"
          data={bookmarks}
          numColumns={cols}
          keyExtractor={(b) => String(b.animeId)}
          {...LEAN_LIST}
          columnWrapperStyle={{ gap: space.md }}
          contentContainerStyle={{ padding: space.lg, gap: space.lg }}
          renderItem={({ item }) => (
            <Pressable
              style={{ width: cardW }}
              onPress={() => router.push({ pathname: '/anime/[id]', params: { id: String(item.animeId) } })}>
              <Image source={item.cover} style={[styles.cover, { width: cardW, height: cardW * 1.45 }]} />
              <Text style={styles.title} numberOfLines={2}>
                {item.title}
              </Text>
            </Pressable>
          )}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  h1: { color: colors.text, fontSize: 28, fontWeight: '800', paddingHorizontal: space.lg },
  tabs: { flexDirection: 'row', gap: space.sm, paddingHorizontal: space.lg, marginTop: space.md },
  remove: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cover: { borderRadius: radius.md, backgroundColor: colors.surfaceAlt },
  title: { color: colors.text, fontSize: 13, fontWeight: '600', marginTop: space.sm },
});
